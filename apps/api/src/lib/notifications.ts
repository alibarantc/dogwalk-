import type { FastifyBaseLogger } from "fastify";
import type { Db, Tx } from "../db.ts";

export interface PushMessage {
  token: string;
  title: string;
  body: string;
  data: Record<string, string>;
}

export interface PushResult {
  ok: boolean;
  error?: string;
  /** Anahtar artık geçerli değil, kayıttan silinmeli. */
  invalidToken?: boolean;
}

export interface PushProvider {
  readonly name: string;
  send(messages: PushMessage[]): Promise<PushResult[]>;
}

/** Bildirimi yalnız günlüğe yazar. Geliştirme ortamının varsayılanı. */
export class LogPushProvider implements PushProvider {
  readonly name = "log";
  constructor(private readonly log?: FastifyBaseLogger) {}
  async send(messages: PushMessage[]) {
    for (const m of messages) this.log?.info({ title: m.title, data: m.data }, "Bildirim (günlük)");
    return messages.map(() => ({ ok: true }));
  }
}

/** Testler için gönderilenleri bellekte tutar. */
export class MemoryPushProvider implements PushProvider {
  readonly name = "memory";
  sent: PushMessage[] = [];
  failNext = 0;
  async send(messages: PushMessage[]) {
    return messages.map((m) => {
      if (this.failNext > 0) {
        this.failNext -= 1;
        return { ok: false, error: "simulated" };
      }
      this.sent.push(m);
      return { ok: true };
    });
  }
}

/** Expo Push servisi. Belge: https://docs.expo.dev/push-notifications/sending-notifications/ */
export class ExpoPushProvider implements PushProvider {
  readonly name = "expo";
  constructor(private readonly accessToken?: string) {}
  async send(messages: PushMessage[]): Promise<PushResult[]> {
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
      },
      body: JSON.stringify(
        messages.map((m) => ({ to: m.token, title: m.title, body: m.body, data: m.data, sound: "default" })),
      ),
    });
    if (!res.ok) return messages.map(() => ({ ok: false, error: `HTTP ${res.status}` }));
    const json = (await res.json()) as {
      data?: Array<{ status: "ok" | "error"; message?: string; details?: { error?: string } }>;
    };
    return messages.map((_, i) => {
      const t = json.data?.[i];
      if (t?.status === "ok") return { ok: true };
      return {
        ok: false,
        error: t?.details?.error ?? t?.message ?? "unknown",
        invalidToken: t?.details?.error === "DeviceNotRegistered",
      };
    });
  }
}

export interface NotificationInput {
  userIds: string[];
  bookingId: string | null;
  type: string;
  title: string;
  body: string;
}

/**
 * Bildirimi durum değişikliğiyle aynı veritabanı işleminde kuyruğa yazar (outbox).
 * Başlık ve metin adres, sağlık notu veya belge içeriği taşımamalıdır.
 */
export async function enqueueNotification(tx: Tx | Db, n: NotificationInput) {
  if (!n.userIds.length) return;
  await tx.query(
    `INSERT INTO notifications (user_id, booking_id, type, title, body)
     SELECT unnest($1::uuid[]), $2, $3, $4, $5`,
    [n.userIds, n.bookingId, n.type, n.title, n.body],
  );
}

/** Etkin tüm yöneticilere bildirim yazar (SOS, olay kaydı). */
export async function enqueueAdminNotification(tx: Tx | Db, n: Omit<NotificationInput, "userIds">) {
  await tx.query(
    `INSERT INTO notifications (user_id, booking_id, type, title, body)
     SELECT r.user_id, $1, $2, $3, $4 FROM user_roles r JOIN users u ON u.id = r.user_id
      WHERE r.role = 'admin' AND u.is_active`,
    [n.bookingId, n.type, n.title, n.body],
  );
}

const MAX_ATTEMPTS = 5;

/**
 * Bekleyen bildirimleri gönderir. Kayıtlar önce kısa süreliğine sahiplenilir, böylece
 * birden fazla çalışan aynı bildirimi göndermez. Hata alan bildirim artan aralıkla yeniden denenir.
 */
export async function dispatchNotifications(db: Db, provider: PushProvider, log?: FastifyBaseLogger) {
  const { rows } = await db.query<{
    id: string;
    user_id: string;
    booking_id: string | null;
    type: string;
    title: string;
    body: string;
    attempts: number;
  }>(
    `UPDATE notifications SET attempts = attempts + 1, next_attempt_at = now() + interval '2 minutes'
      WHERE id IN (SELECT id FROM notifications
                    WHERE status = 'pending' AND next_attempt_at <= now()
                    ORDER BY next_attempt_at LIMIT 100 FOR UPDATE SKIP LOCKED)
      RETURNING id, user_id, booking_id, type, title, body, attempts`,
  );
  let sent = 0;
  for (const n of rows) {
    const tokens = await db.query<{ token: string }>("SELECT token FROM push_tokens WHERE user_id = $1", [
      n.user_id,
    ]);
    if (!tokens.rowCount) {
      await db.query("UPDATE notifications SET status = 'skipped' WHERE id = $1", [n.id]);
      continue;
    }
    const data: Record<string, string> = { type: n.type, notificationId: n.id };
    if (n.booking_id) data.bookingId = n.booking_id;
    let results: PushResult[];
    try {
      results = await provider.send(
        tokens.rows.map((t) => ({ token: t.token, title: n.title, body: n.body, data })),
      );
    } catch (err) {
      results = tokens.rows.map(() => ({ ok: false, error: (err as Error).message }));
    }
    for (const [i, r] of results.entries()) {
      if (r.invalidToken) await db.query("DELETE FROM push_tokens WHERE token = $1", [tokens.rows[i]!.token]);
    }
    if (results.some((r) => r.ok)) {
      sent += 1;
      await db.query(
        "UPDATE notifications SET status = 'sent', sent_at = now(), last_error = NULL WHERE id = $1",
        [n.id],
      );
    } else {
      const error = results.find((r) => r.error)?.error ?? "unknown";
      const final = n.attempts >= MAX_ATTEMPTS;
      await db.query(
        `UPDATE notifications SET status = $2, last_error = $3,
                next_attempt_at = now() + make_interval(secs => $4) WHERE id = $1`,
        [n.id, final ? "failed" : "pending", error, 15 * 2 ** n.attempts],
      );
      log?.warn({ notificationId: n.id, error }, "Bildirim gönderilemedi");
    }
  }
  return { claimed: rows.length, sent };
}
