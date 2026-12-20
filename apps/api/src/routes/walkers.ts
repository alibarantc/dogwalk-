import {
  NearbyQuerySchema,
  type NearbyResponse,
  PresenceRequestSchema,
  type PresenceResponse,
  PutAvailabilityRequestSchema,
  WalkerApplicationRequestSchema,
} from "@patiyol/contracts";
import type { FastifyInstance } from "fastify";
import { withTransaction } from "../db.ts";
import { AVAILABILITY_SQL, BUSY_SQL } from "../lib/eligibility.ts";
import { badRequest, conflict, notFound, parse } from "../lib/errors.ts";
import { findWalkerByUser, toWalkerProfile } from "../lib/walkers.ts";

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Adaylara gezdiricinin tam konumu yerine 0,5 km'ye yuvarlanmış mesafe gösterilir. */
const approxKm = (meters: number) => Math.max(0.5, Math.round(meters / 500) / 2);

export async function walkerRoutes(app: FastifyInstance) {
  // Gezdirici başvurusu. Reddedilen başvuru düzeltilip yeniden gönderilebilir,
  // bekleyen başvuru güncellenebilir. Onaylı veya askıdaki profil bu yolla değişmez.
  app.post("/applications", async (req, reply) => {
    const user = await app.requireRole(req, "owner");
    const b = parse(WalkerApplicationRequestSchema, req.body);
    const result = await withTransaction(app.db, async (tx) => {
      const { rows } = await tx.query<{ id: string; status: string }>(
        "SELECT id, status FROM walkers WHERE user_id = $1 FOR UPDATE",
        [user.id],
      );
      const existing = rows[0];
      const params = [
        b.bio,
        b.experience ?? null,
        b.hourlyRateMinor,
        b.serviceCenter.lng,
        b.serviceCenter.lat,
        b.serviceRadiusKm,
        b.timezone,
      ];
      let walkerId: string;
      let created = false;
      if (!existing) {
        const ins = await tx.query<{ id: string }>(
          `INSERT INTO walkers (bio, experience, hourly_rate_minor, service_center,
                                service_radius_km, timezone, user_id)
           VALUES ($1, $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography, $6, $7, $8)
           RETURNING id`,
          [...params, user.id],
        );
        walkerId = (ins.rows[0] as { id: string }).id;
        created = true;
      } else if (existing.status === "pending" || existing.status === "rejected") {
        await tx.query(
          `UPDATE walkers SET bio = $1, experience = $2, hourly_rate_minor = $3,
                  service_center = ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography,
                  service_radius_km = $6, timezone = $7, status = 'pending',
                  submitted_at = CASE WHEN status = 'rejected' THEN now() ELSE submitted_at END,
                  updated_at = now()
            WHERE id = $8`,
          [...params, existing.id],
        );
        walkerId = existing.id;
      } else {
        throw conflict("Profiliniz onaylı veya askıda. Başvuru yeniden gönderilemez");
      }
      if (!existing || existing.status === "rejected") {
        await tx.query(
          `INSERT INTO walker_decisions (walker_id, from_status, to_status, reason, decided_by)
           VALUES ($1, $2, 'pending', $3, $4)`,
          [
            walkerId,
            existing?.status ?? null,
            created ? "Başvuru gönderildi" : "Başvuru yeniden gönderildi",
            user.id,
          ],
        );
      }
      const walker = await findWalkerByUser(tx, user.id);
      return { created, profile: toWalkerProfile(walker!) };
    });
    return reply.status(result.created ? 201 : 200).send(result.profile);
  });

  app.get("/me", async (req) => {
    const user = await app.authenticate(req);
    const walker = await findWalkerByUser(app.db, user.id);
    if (!walker) throw notFound("Gezdirici başvurunuz bulunmuyor");
    return toWalkerProfile(walker);
  });

  // Haftalık takvimi tümüyle değiştirir.
  app.put("/me/availability", async (req) => {
    const user = await app.authenticate(req);
    const { slots } = parse(PutAvailabilityRequestSchema, req.body);
    const fields: Record<string, string> = {};
    slots.forEach((s, i) => {
      if (toMinutes(s.start) >= toMinutes(s.end)) fields[`slots.${i}`] = "Başlangıç bitişten önce olmalı";
    });
    const sorted = slots
      .map((s, i) => ({ ...s, i }))
      .sort((a, b) => a.weekday - b.weekday || toMinutes(a.start) - toMinutes(b.start));
    for (let k = 1; k < sorted.length; k++) {
      const prev = sorted[k - 1]!;
      const cur = sorted[k]!;
      if (prev.weekday === cur.weekday && toMinutes(cur.start) < toMinutes(prev.end)) {
        fields[`slots.${cur.i}`] = "Aynı gündeki başka bir aralıkla çakışıyor";
      }
    }
    if (Object.keys(fields).length) throw badRequest("Takvim geçersiz", fields);

    return withTransaction(app.db, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        "SELECT id FROM walkers WHERE user_id = $1 FOR UPDATE",
        [user.id],
      );
      const walkerId = rows[0]?.id;
      if (!walkerId) throw notFound("Önce gezdirici başvurusu yapın");
      await tx.query("DELETE FROM availabilities WHERE walker_id = $1", [walkerId]);
      for (const s of slots) {
        await tx.query(
          "INSERT INTO availabilities (walker_id, weekday, start_time, end_time) VALUES ($1, $2, $3, $4)",
          [walkerId, s.weekday, s.start, s.end],
        );
      }
      const walker = await findWalkerByUser(tx, user.id);
      return toWalkerProfile(walker!);
    });
  });

  // Hemen Gezdir için çevrimiçi ol veya çık. Çevrimiçi durum süreli tutulur, istemci açık kaldıkça yeniler.
  app.put("/me/presence", async (req): Promise<PresenceResponse> => {
    const user = await app.authenticate(req);
    const { online } = parse(PresenceRequestSchema, req.body);
    const { rows } = await app.db.query<{ status: string }>("SELECT status FROM walkers WHERE user_id = $1", [
      user.id,
    ]);
    const status = rows[0]?.status;
    if (!status) throw notFound("Önce gezdirici başvurusu yapın");
    if (online && status !== "approved") throw conflict("Yalnız onaylı gezdiriciler çevrimiçi olabilir");
    const updated = await app.db.query<{ online_until: Date | null }>(
      `UPDATE walkers
          SET online_until = CASE WHEN $2 THEN now() + make_interval(mins => $3) ELSE NULL END
        WHERE user_id = $1
        RETURNING online_until`,
      [user.id, online, app.config.booking.presenceTtlMinutes],
    );
    const until = updated.rows[0]?.online_until ?? null;
    return { online: until !== null, onlineUntil: until?.toISOString() ?? null };
  });

  // Uygunluk: onaylı ve aktif profil, buluşma noktası gezdiricinin kendi yarıçapında,
  // talebin tamamı gezdiricinin yerel saatindeki tek bir müsaitlik aralığına sığıyor.
  // Aynı aralıkta kabul edilmiş veya süren işi olan gezdirici listelenmez.
  app.get("/nearby", async (req): Promise<NearbyResponse> => {
    const user = await app.requireRole(req, "owner");
    const q = parse(NearbyQuerySchema, req.query);
    const start = new Date(q.start);
    const end = new Date(start.getTime() + q.durationMinutes * 60_000);
    const { rows } = await app.db.query<{
      id: string;
      display_name: string;
      bio: string;
      hourly_rate_minor: number;
      distance_m: number;
    }>(
      `WITH p AS (SELECT ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography AS pt)
       SELECT w.id, u.display_name, w.bio, w.hourly_rate_minor,
              ST_Distance(w.service_center, p.pt) AS distance_m
         FROM walkers w
         JOIN users u ON u.id = w.user_id
         CROSS JOIN p
        WHERE w.status = 'approved'
          AND u.is_active
          AND w.user_id <> $5
          AND ST_DWithin(w.service_center, p.pt, w.service_radius_km * 1000)
          AND ${AVAILABILITY_SQL("w", "$3", "$4")}
          AND NOT ${BUSY_SQL("w", "$3", "$4")}
        ORDER BY distance_m, w.id
        LIMIT 50`,
      [q.lng, q.lat, start.toISOString(), end.toISOString(), user.id],
    );
    return {
      walkers: rows.map((r) => ({
        id: r.id,
        displayName: r.display_name,
        bio: r.bio,
        hourlyRateMinor: r.hourly_rate_minor,
        currency: "TRY",
        approxDistanceKm: approxKm(r.distance_m),
      })),
    };
  });
}
