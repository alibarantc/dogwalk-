import type { Db, Tx } from "../db.ts";

export type IneligibleReason = "not_approved" | "out_of_area" | "unavailable" | "walker_busy";

const MESSAGES: Record<IneligibleReason, string> = {
  not_approved: "Gezdirici şu anda iş kabul etmiyor",
  out_of_area: "Buluşma noktası gezdiricinin hizmet alanı dışında",
  unavailable: "Seçilen saat gezdiricinin müsaitlik aralığına sığmıyor",
  walker_busy: "Gezdiricinin bu saatte başka bir işi var",
};
export const ineligibleMessage = (r: IneligibleReason) => MESSAGES[r];

/**
 * Bir gezdiricinin belirli bir buluşma noktası ve zaman aralığı için uygun olup olmadığını denetler.
 * Arama, teklif ve kabul aynı kuralları kullanır. Sonuç null ise uygundur.
 * Haftalık takvim yalnız planlı taleplerde aranır. Hemen Gezdir'de gezdirici çevrimiçi olarak müsaitliğini bildirir.
 */
export async function checkWalkerEligibility(
  db: Db | Tx,
  input: {
    walkerId: string;
    lng: number;
    lat: number;
    start: Date;
    end: Date;
    ignoreBookingId?: string;
    requireAvailability?: boolean;
  },
): Promise<IneligibleReason | null> {
  const { rows } = await db.query<{
    approved: boolean;
    in_area: boolean;
    available: boolean;
    busy: boolean;
  }>(
    `WITH p AS (SELECT ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography AS pt)
     SELECT (w.status = 'approved' AND u.is_active) AS approved,
            ST_DWithin(w.service_center, p.pt, w.service_radius_km * 1000) AS in_area,
            ${AVAILABILITY_SQL("w", "$4", "$5")} AS available,
            ${BUSY_SQL("w", "$4", "$5", "$6")} AS busy
       FROM walkers w JOIN users u ON u.id = w.user_id CROSS JOIN p
      WHERE w.id = $1`,
    [
      input.walkerId,
      input.lng,
      input.lat,
      input.start.toISOString(),
      input.end.toISOString(),
      input.ignoreBookingId ?? null,
    ],
  );
  const r = rows[0];
  if (!r?.approved) return "not_approved";
  if (!r.in_area) return "out_of_area";
  if ((input.requireAvailability ?? true) && !r.available) return "unavailable";
  if (r.busy) return "walker_busy";
  return null;
}

export interface InstantCandidate {
  id: string;
  hourly_rate_minor: number;
  distance_m: number;
}

/**
 * Hemen Gezdir adayları: onaylı, çevrimiçi, buluşma noktası kendi yarıçapında ve aralıkta boşta.
 * En yakından başlayarak en fazla `limit` aday döner.
 */
export async function findInstantCandidates(
  db: Db | Tx,
  input: {
    lng: number;
    lat: number;
    start: Date;
    end: Date;
    excludeUserId: string;
    limit: number;
    maxRateMinor?: number;
  },
): Promise<InstantCandidate[]> {
  const { rows } = await db.query<InstantCandidate>(
    `WITH p AS (SELECT ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography AS pt)
     SELECT w.id, w.hourly_rate_minor, ST_Distance(w.service_center, p.pt) AS distance_m
       FROM walkers w JOIN users u ON u.id = w.user_id CROSS JOIN p
      WHERE w.status = 'approved' AND u.is_active
        AND w.online_until > now()
        AND w.user_id <> $5
        AND ($7::int IS NULL OR w.hourly_rate_minor <= $7)
        AND ST_DWithin(w.service_center, p.pt, w.service_radius_km * 1000)
        AND NOT ${BUSY_SQL("w", "$3", "$4")}
      ORDER BY distance_m, w.id
      LIMIT $6`,
    [
      input.lng,
      input.lat,
      input.start.toISOString(),
      input.end.toISOString(),
      input.excludeUserId,
      input.limit,
      input.maxRateMinor ?? null,
    ],
  );
  return rows;
}

/** Talebin tamamı gezdiricinin yerel saatindeki tek bir müsaitlik aralığına sığıyor mu? */
export const AVAILABILITY_SQL = (w: string, start: string, end: string) => `EXISTS (
  SELECT 1 FROM availabilities a,
         LATERAL (SELECT ${start}::timestamptz AT TIME ZONE ${w}.timezone AS ls,
                         ${end}::timestamptz AT TIME ZONE ${w}.timezone AS le) t
   WHERE a.walker_id = ${w}.id
     AND a.weekday = extract(isodow FROM t.ls)
     AND t.ls >= t.ls::date + a.start_time
     AND t.le <= t.ls::date + a.end_time)`;

/** Gezdiricinin aynı aralıkta kabul edilmiş veya süren işi var mı? */
export const BUSY_SQL = (w: string, start: string, end: string, ignore = "NULL") => `EXISTS (
  SELECT 1 FROM bookings b
   WHERE b.walker_id = ${w}.id
     AND b.status IN ('Accepted', 'InProgress')
     AND (${ignore}::uuid IS NULL OR b.id <> ${ignore}::uuid)
     AND tstzrange(b.start_at, b.end_at, '[)') && tstzrange(${start}::timestamptz, ${end}::timestamptz, '[)'))`;
