import type { Booking, BookingStatus } from "@patiyol/contracts";
import type { FastifyBaseLogger } from "fastify";
import type { Db, Tx } from "../db.ts";
import type { RealtimeHub } from "./hub.ts";
import type { PaymentProvider } from "./payments.ts";

export interface BookingRow {
  id: string;
  mode: "scheduled" | "instant";
  status: BookingStatus;
  owner_id: string;
  owner_name: string;
  walker_id: string | null;
  invited_walker_id: string | null;
  walker_user_id: string | null;
  is_invited: boolean;
  my_invitation_expires_at: Date | null;
  walker_name: string | null;
  start_at: Date;
  end_at: Date;
  lat: number;
  lng: number;
  meeting_address: string;
  amount_minor: number;
  walker_amount_minor: number;
  cancel_reason: string | null;
  started_at: Date | null;
  completed_at: Date | null;
  ended_reason: string | null;
  created_at: Date;
  dog_id: string;
  dog_name: string;
  dog_breed: string | null;
  dog_energy: "low" | "medium" | "high" | null;
  dog_walking_notes: string | null;
  invitation_expires_at: Date | null;
  payment_status: string | null;
}

/**
 * Görüntüleyen için gereken alanlarla rezervasyon sorgusu. $1 her zaman görüntüleyen kullanıcıdır.
 * Gezdirici, atanmışsa rezervasyondaki, planlı talep atanmadan önce tekliftekidir. Anlık talepte atamaya kadar boştur.
 */
export const BOOKING_SELECT = `
  SELECT b.id, b.mode, b.status, b.owner_id, ou.display_name AS owner_name,
         b.walker_id, q.walker_id AS invited_walker_id,
         w.user_id AS walker_user_id, wu.display_name AS walker_name,
         b.start_at, b.end_at,
         ST_Y(b.meeting_point::geometry) AS lat, ST_X(b.meeting_point::geometry) AS lng,
         b.meeting_address, b.amount_minor, b.walker_amount_minor, b.cancel_reason, b.created_at,
         b.started_at, b.completed_at, b.ended_reason,
         d.id AS dog_id, d.name AS dog_name, d.breed AS dog_breed, d.energy_level AS dog_energy,
         d.walking_notes AS dog_walking_notes,
         (SELECT min(i.expires_at) FROM invitations i
           WHERE i.booking_id = b.id AND i.status = 'open') AS invitation_expires_at,
         EXISTS (SELECT 1 FROM invitations i JOIN walkers vw ON vw.id = i.walker_id
                  WHERE i.booking_id = b.id AND vw.user_id = $1) AS is_invited,
         (SELECT i.expires_at FROM invitations i JOIN walkers vw ON vw.id = i.walker_id
           WHERE i.booking_id = b.id AND vw.user_id = $1 AND i.status = 'open') AS my_invitation_expires_at,
         (SELECT p.status FROM payments p WHERE p.booking_id = b.id
           ORDER BY p.created_at DESC LIMIT 1) AS payment_status
    FROM bookings b
    JOIN quotes q ON q.id = b.quote_id
    JOIN users ou ON ou.id = b.owner_id
    JOIN dogs d ON d.id = b.dog_id
    LEFT JOIN walkers w ON w.id = COALESCE(b.walker_id, q.walker_id)
    LEFT JOIN users wu ON wu.id = w.user_id`;

/** Kesin adresin atanan gezdiriciye açık olduğu durumlar. */
const ADDRESS_VISIBLE_TO_WALKER: BookingStatus[] = ["Accepted", "InProgress"];

/** Yaklaşık bölge: koordinatlar iki ondalığa (yaklaşık 1 km) yuvarlanır. */
const approx = (v: number) => Math.round(v * 100) / 100;

export function viewerRole(r: BookingRow, userId: string): Booking["viewerRole"] | null {
  if (r.owner_id === userId) return "owner";
  if (r.walker_id) {
    // Atama yapıldıktan sonra yalnız atanan gezdirici görür. Kaybeden adayın ekranından talep kalkar.
    return r.walker_user_id === userId ? "walker" : null;
  }
  return r.is_invited ? "candidate" : null;
}

export function toBooking(r: BookingRow, role: Booking["viewerRole"]): Booking {
  const exact = role === "owner" || (role === "walker" && ADDRESS_VISIBLE_TO_WALKER.includes(r.status));
  return {
    id: r.id,
    mode: r.mode,
    status: r.status,
    viewerRole: role,
    start: r.start_at.toISOString(),
    end: r.end_at.toISOString(),
    durationMinutes: Math.round((r.end_at.getTime() - r.start_at.getTime()) / 60_000),
    dog: {
      id: r.dog_id,
      name: r.dog_name,
      breed: r.dog_breed,
      energyLevel: r.dog_energy,
      walkingNotes: r.dog_walking_notes,
    },
    owner: { displayName: r.owner_name },
    walker:
      r.walker_user_id && (r.walker_id ?? r.invited_walker_id)
        ? { id: (r.walker_id ?? r.invited_walker_id)!, displayName: r.walker_name ?? "" }
        : null,
    approxArea: { lat: approx(r.lat), lng: approx(r.lng) },
    meetingPoint: exact ? { lat: r.lat, lng: r.lng } : null,
    meetingAddress: exact ? r.meeting_address : null,
    price: { amountMinor: r.amount_minor, currency: "TRY" },
    walkerAmountMinor: r.walker_amount_minor,
    invitationExpiresAt:
      (role === "candidate" ? r.my_invitation_expires_at : r.invitation_expires_at)?.toISOString() ?? null,
    payment: role === "owner" && r.payment_status ? { status: r.payment_status } : null,
    cancelReason: r.cancel_reason,
    startedAt: r.started_at?.toISOString() ?? null,
    completedAt: r.completed_at?.toISOString() ?? null,
    endedReason: r.ended_reason,
    createdAt: r.created_at.toISOString(),
  };
}

export async function recordTransition(
  tx: Tx,
  bookingId: string,
  from: BookingStatus | null,
  to: BookingStatus,
  actorId: string | null,
  reason: string | null,
) {
  await tx.query(
    `INSERT INTO booking_transitions (booking_id, from_status, to_status, actor_id, reason)
     VALUES ($1, $2, $3, $4, $5)`,
    [bookingId, from, to, actorId, reason],
  );
}

/**
 * Rezervasyonun geçerli provizyonunu kaldırır. Veritabanı işlemi bittikten sonra çağrılır.
 * Sağlayıcı hata verirse ödeme `void_failed` olarak kalır (Aşama 5'te operasyon kaydı açılacak).
 */
export async function voidAuthorizations(
  db: Db,
  provider: PaymentProvider,
  bookingIds: string[],
  log?: FastifyBaseLogger,
) {
  if (!bookingIds.length) return;
  const { rows } = await db.query<{ id: string; provider_ref: string }>(
    `SELECT id, provider_ref FROM payments
      WHERE booking_id = ANY($1::uuid[]) AND kind = 'authorization' AND status = 'authorized'`,
    [bookingIds],
  );
  for (const p of rows) {
    let status = "voided";
    try {
      await provider.void(p.provider_ref);
    } catch (err) {
      status = "void_failed";
      log?.error({ err, paymentId: p.id }, "Provizyon kaldırılamadı");
    }
    await db.query("UPDATE payments SET status = $2, updated_at = now() WHERE id = $1", [p.id, status]);
  }
}

/**
 * Süresi dolan davetleri kapatır. Açık daveti kalmayan bekleyen talepler `Expired` olur
 * ve provizyonları kaldırılır. Arka plan işi olarak düzenli çalışır.
 */
export async function expireInvitations(
  db: Db,
  provider: PaymentProvider,
  log?: FastifyBaseLogger,
  hub?: RealtimeHub,
) {
  const client = await db.connect();
  let expired: string[] = [];
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string }>(
      `SELECT b.id FROM bookings b
        WHERE b.status = 'Pending'
          AND NOT EXISTS (SELECT 1 FROM invitations i
                           WHERE i.booking_id = b.id AND i.status = 'open' AND i.expires_at > now())
        ORDER BY b.created_at
        LIMIT 200
        FOR UPDATE SKIP LOCKED`,
    );
    expired = rows.map((r) => r.id);
    if (expired.length) {
      await client.query(
        "UPDATE invitations SET status = 'expired' WHERE booking_id = ANY($1::uuid[]) AND status = 'open'",
        [expired],
      );
      await client.query(
        "UPDATE bookings SET status = 'Expired', updated_at = now() WHERE id = ANY($1::uuid[])",
        [expired],
      );
      for (const id of expired)
        await recordTransition(client, id, "Pending", "Expired", null, "Yanıt süresi doldu");
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  await voidAuthorizations(db, provider, expired, log);
  for (const id of expired) hub?.bookingUpdated(id, "Expired");
  return expired;
}
