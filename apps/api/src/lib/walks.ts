import type { BookingStatus, ChatMessage, Point, WalkEvent } from "@patiyol/contracts";
import type { FastifyBaseLogger } from "fastify";
import type { BookingConfig } from "../config.ts";
import type { Db, Tx } from "../db.ts";
import { recordTransition, voidAuthorizations } from "./bookings.ts";
import { badRequest, conflict, forbidden, notFound } from "./errors.ts";
import type { RealtimeHub } from "./hub.ts";
import { enqueueNotification } from "./notifications.ts";
import type { PaymentProvider } from "./payments.ts";
import type { FileUrlSigner } from "./storage.ts";

export type Participant = "owner" | "walker";

export interface WalkAccess {
  bookingId: string;
  status: BookingStatus;
  ownerId: string;
  walkerUserId: string | null;
  dogName: string;
  startAt: Date;
  startedAt: Date | null;
  role: Participant | null;
}

const ACCESS_SQL = `
  SELECT b.id, b.status, b.owner_id, w.user_id AS walker_user_id, d.name AS dog_name,
         b.start_at, b.started_at
    FROM bookings b
    JOIN dogs d ON d.id = b.dog_id
    LEFT JOIN walkers w ON w.id = b.walker_id
   WHERE b.id = $1`;

interface AccessRow {
  id: string;
  status: BookingStatus;
  owner_id: string;
  walker_user_id: string | null;
  dog_name: string;
  start_at: Date;
  started_at: Date | null;
}

/**
 * Rezervasyonda kullanıcının rolünü bulur. Yalnız sahip ve atanan gezdirici katılımcıdır.
 * `lock` verilirse rezervasyon satırı kilitlenir (FOR SHARE: olay ekleme, FOR UPDATE: durum değişikliği).
 */
export async function walkAccess(
  db: Db | Tx,
  bookingId: string,
  userId: string,
  lock?: "share" | "update",
): Promise<WalkAccess> {
  const suffix = lock === "update" ? " FOR UPDATE OF b" : lock === "share" ? " FOR SHARE OF b" : "";
  const { rows } = await db.query<AccessRow>(ACCESS_SQL + suffix, [bookingId]);
  const r = rows[0];
  if (!r) throw notFound();
  const role: Participant | null =
    r.owner_id === userId ? "owner" : r.walker_user_id === userId ? "walker" : null;
  return {
    bookingId: r.id,
    status: r.status,
    ownerId: r.owner_id,
    walkerUserId: r.walker_user_id,
    dogName: r.dog_name,
    startAt: r.start_at,
    startedAt: r.started_at,
    role,
  };
}

export function requireParticipant(a: WalkAccess, isAdmin = false): Participant | "admin" {
  if (a.role) return a.role;
  if (isAdmin) return "admin";
  throw forbidden();
}

// ---------- Olaylar ----------

export interface EventRow {
  seq: string;
  client_event_id: string;
  type: WalkEvent["type"];
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  note: string | null;
  file_id: string | null;
  recorded_at: Date;
}

export const EVENT_SELECT = `
  SELECT seq, client_event_id, type, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng,
         accuracy_m, note, file_id, recorded_at
    FROM booking_events`;

export function toWalkEvent(r: EventRow, signer: FileUrlSigner): WalkEvent {
  return {
    seq: Number(r.seq),
    clientEventId: r.client_event_id,
    type: r.type,
    recordedAt: r.recorded_at.toISOString(),
    location: r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : null,
    accuracyM: r.accuracy_m,
    note: r.note,
    photo: r.file_id ? signer.sign(r.file_id) : null,
  };
}

export async function listEvents(
  db: Db,
  bookingId: string,
  after: number,
  limit: number,
  signer: FileUrlSigner,
) {
  const { rows } = await db.query<EventRow>(
    `${EVENT_SELECT} WHERE booking_id = $1 AND seq > $2 ORDER BY seq LIMIT $3`,
    [bookingId, after, limit],
  );
  const events = rows.map((r) => toWalkEvent(r, signer));
  return { events, lastSeq: events.at(-1)?.seq ?? after };
}

/** Ölçüm zamanı için izin verilen saat kayması. */
const CLOCK_SKEW_MS = 2 * 60_000;

export interface NewEvent {
  clientEventId: string;
  type: WalkEvent["type"];
  recordedAt: string;
  location?: Point | undefined;
  accuracyM?: number | undefined;
  note?: string | undefined;
  fileId?: string | undefined;
}

/**
 * Gezdiricinin yürüyüş olaylarını kaydeder. Yalnız atanan gezdirici ve yalnız `InProgress` durumunda.
 * Rezervasyon satırı paylaşımlı kilitlenir: teslim veya sonlandırma bu işlemi bekler, sonrasında
 * gelen konum reddedilir. Aynı olay kimliği ikinci kez yazılmaz, önceki kayıt döndürülür.
 */
export async function insertEvents(
  tx: Tx,
  bookingId: string,
  userId: string,
  events: NewEvent[],
): Promise<{ rows: EventRow[]; created: Set<string> }> {
  const a = await walkAccess(tx, bookingId, userId, "share");
  if (a.role !== "walker") throw forbidden();
  if (a.status !== "InProgress") throw conflict("Yürüyüş devam etmiyor, yeni olay kabul edilmez");
  const earliest = a.startedAt!.getTime() - CLOCK_SKEW_MS;
  const latest = Date.now() + CLOCK_SKEW_MS;
  for (const [i, e] of events.entries()) {
    const t = new Date(e.recordedAt).getTime();
    if (t < earliest || t > latest) {
      throw badRequest("Ölçüm zamanı yürüyüş aralığında değil", {
        [`events.${i}.recordedAt`]: "Geçersiz zaman",
      });
    }
  }
  const created = new Set<string>();
  for (const e of events) {
    const ins = await tx.query<{ client_event_id: string }>(
      `INSERT INTO booking_events (booking_id, client_event_id, author_id, type, location, accuracy_m, note,
                                   file_id, recorded_at)
       VALUES ($1, $2, $3, $4,
               CASE WHEN $5::float8 IS NULL THEN NULL
                    ELSE ST_SetSRID(ST_MakePoint($6::float8, $5::float8), 4326)::geography END,
               $7, $8, $9, $10)
       ON CONFLICT (booking_id, client_event_id) DO NOTHING
       RETURNING client_event_id`,
      [
        bookingId,
        e.clientEventId,
        userId,
        e.type,
        e.location?.lat ?? null,
        e.location?.lng ?? null,
        e.accuracyM ?? null,
        e.note ?? null,
        e.fileId ?? null,
        e.recordedAt,
      ],
    );
    if (ins.rowCount) created.add(e.clientEventId);
  }
  const { rows } = await tx.query<EventRow>(
    `${EVENT_SELECT} WHERE booking_id = $1 AND client_event_id = ANY($2::text[]) ORDER BY seq`,
    [bookingId, events.map((e) => e.clientEventId)],
  );
  return { rows, created };
}

/** Yeni kaydedilen olayları rezervasyon kanalına yayınlar. */
export function publishEvents(
  hub: RealtimeHub,
  bookingId: string,
  rows: EventRow[],
  created: Set<string>,
  signer: FileUrlSigner,
) {
  for (const r of rows) {
    if (!created.has(r.client_event_id)) continue;
    hub.publish(bookingId, {
      type: r.type === "location" ? "walk.location" : "walk.activity",
      bookingId,
      event: toWalkEvent(r, signer),
    });
  }
}

export async function lastLocation(db: Db | Tx, bookingId: string) {
  const { rows } = await db.query<{ lat: number; lng: number; recorded_at: Date }>(
    `SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng, recorded_at
       FROM booking_events WHERE booking_id = $1 AND location IS NOT NULL
      ORDER BY recorded_at DESC, seq DESC LIMIT 1`,
    [bookingId],
  );
  return rows[0] ?? null;
}

// ---------- Sohbet ----------

interface MessageRow {
  seq: string;
  client_message_id: string;
  sender_id: string;
  sender_name: string;
  owner_id: string;
  body: string;
  created_at: Date;
}

export const MESSAGE_SELECT = `
  SELECT m.seq, m.client_message_id, m.sender_id, u.display_name AS sender_name, b.owner_id, m.body, m.created_at
    FROM messages m JOIN users u ON u.id = m.sender_id JOIN bookings b ON b.id = m.booking_id`;

export function toChatMessage(r: MessageRow, viewerId: string): ChatMessage {
  return {
    seq: Number(r.seq),
    clientMessageId: r.client_message_id,
    senderRole: r.sender_id === r.owner_id ? "owner" : "walker",
    senderName: r.sender_name,
    mine: r.sender_id === viewerId,
    body: r.body,
    createdAt: r.created_at.toISOString(),
  };
}

/** Telefon numarası veya IBAN'a benzeyen içerik. Mesaj engellenmez, kullanıcı uyarılır. */
export function looksLikeContactInfo(body: string) {
  const compact = body.replace(/[\s\-().]/g, "");
  return /(\+?90)?0?5\d{9}/.test(compact) || /TR\d{24}/i.test(compact);
}

/** Sohbet yalnız kabul edilmiş ve süren yürüyüşte açıktır. Geçmiş mesajlar okunabilir kalır. */
const CHAT_OPEN: BookingStatus[] = ["Accepted", "InProgress"];

export async function insertMessage(
  tx: Tx,
  bookingId: string,
  userId: string,
  input: { clientMessageId: string; body: string },
) {
  const a = await walkAccess(tx, bookingId, userId, "share");
  if (!a.role) throw forbidden();
  if (!CHAT_OPEN.includes(a.status)) throw conflict("Bu rezervasyonda sohbet kapalı");
  const ins = await tx.query(
    `INSERT INTO messages (booking_id, sender_id, client_message_id, body) VALUES ($1, $2, $3, $4)
     ON CONFLICT (booking_id, sender_id, client_message_id) DO NOTHING RETURNING seq`,
    [bookingId, userId, input.clientMessageId, input.body],
  );
  const { rows } = await tx.query<MessageRow>(
    `${MESSAGE_SELECT} WHERE m.booking_id = $1 AND m.sender_id = $2 AND m.client_message_id = $3`,
    [bookingId, userId, input.clientMessageId],
  );
  const row = rows[0]!;
  const created = Boolean(ins.rowCount);
  if (created) {
    const recipient = a.role === "owner" ? a.walkerUserId : a.ownerId;
    // Bildirimde mesaj içeriği gösterilmez: adres veya sağlık bilgisi içerebilir.
    await enqueueNotification(tx, {
      userIds: recipient ? [recipient] : [],
      bookingId,
      type: "chat.message",
      title: `${row.sender_name} mesaj gönderdi`,
      body: `${a.dogName} için yürüyüş sohbetinde yeni mesaj var`,
    });
  }
  return { row, created };
}

export function publishMessage(hub: RealtimeHub, bookingId: string, row: MessageRow) {
  const { mine: _mine, ...message } = toChatMessage(row, "");
  hub.publish(bookingId, {
    type: "chat.message",
    bookingId,
    message: { ...message, senderId: row.sender_id },
  });
}

// ---------- Gelmeme ----------

/**
 * Başlangıçtan `autoNoShowAfterMinutes` sonra hâlâ teslim alınmamış işleri `NoShow` yapar,
 * provizyonu kaldırır ve taraflara bildirir. Arka plan işi olarak düzenli çalışır.
 */
export async function markNoShows(
  db: Db,
  provider: PaymentProvider,
  config: BookingConfig,
  hub?: RealtimeHub,
  log?: FastifyBaseLogger,
) {
  const client = await db.connect();
  let ids: string[] = [];
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      owner_id: string;
      walker_user_id: string;
      dog_name: string;
    }>(
      `SELECT b.id, b.owner_id, w.user_id AS walker_user_id, d.name AS dog_name
         FROM bookings b JOIN walkers w ON w.id = b.walker_id JOIN dogs d ON d.id = b.dog_id
        WHERE b.status = 'Accepted' AND b.start_at + make_interval(mins => $1) <= now()
        ORDER BY b.start_at LIMIT 200
        FOR UPDATE OF b SKIP LOCKED`,
      [config.autoNoShowAfterMinutes],
    );
    ids = rows.map((r) => r.id);
    const reason = "Gezdirici bekleme süresi içinde gelmedi";
    for (const r of rows) {
      await client.query(
        "UPDATE bookings SET status = 'NoShow', ended_reason = $2, updated_at = now() WHERE id = $1",
        [r.id, reason],
      );
      await recordTransition(client, r.id, "Accepted", "NoShow", null, reason);
      await enqueueNotification(client, {
        userIds: [r.owner_id],
        bookingId: r.id,
        type: "booking.no_show",
        title: "Gezdirici gelmedi",
        body: `${r.dog_name} için ödeme provizyonu kaldırıldı. Yeni gezdirici arayabilirsiniz`,
      });
      await enqueueNotification(client, {
        userIds: [r.walker_user_id],
        bookingId: r.id,
        type: "booking.no_show",
        title: "Yürüyüş gelmedi olarak kapandı",
        body: "Teslim alma süresi doldu. Kayıt hesabınıza işlendi",
      });
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  await voidAuthorizations(db, provider, ids, log);
  for (const id of ids) hub?.bookingUpdated(id, "NoShow");
  return ids;
}
