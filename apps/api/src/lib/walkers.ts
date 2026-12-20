import type { AvailabilitySlot, WalkerProfile, WalkerStatus } from "@patiyol/contracts";
import type { Db, Tx } from "../db.ts";

export interface WalkerRow {
  id: string;
  user_id: string;
  status: WalkerStatus;
  bio: string;
  experience: string | null;
  hourly_rate_minor: number;
  service_lat: number;
  service_lng: number;
  service_radius_km: string;
  timezone: string;
  submitted_at: Date;
  availability: AvailabilitySlot[] | null;
  last_reason: string | null;
  online_until: Date | null;
}

export const WALKER_SELECT = `
  SELECT w.id, w.user_id, w.status, w.bio, w.experience, w.hourly_rate_minor,
         ST_Y(w.service_center::geometry) AS service_lat,
         ST_X(w.service_center::geometry) AS service_lng,
         w.service_radius_km, w.timezone, w.submitted_at, w.online_until,
         (SELECT json_agg(json_build_object(
                   'weekday', a.weekday,
                   'start', to_char(a.start_time, 'HH24:MI'),
                   'end', CASE WHEN a.end_time = '24:00' THEN '24:00' ELSE to_char(a.end_time, 'HH24:MI') END)
                 ORDER BY a.weekday, a.start_time)
            FROM availabilities a WHERE a.walker_id = w.id) AS availability,
         (SELECT d.reason FROM walker_decisions d
           WHERE d.walker_id = w.id ORDER BY d.decided_at DESC, d.id LIMIT 1) AS last_reason
    FROM walkers w`;

export function toWalkerProfile(r: WalkerRow): WalkerProfile {
  return {
    id: r.id,
    status: r.status,
    bio: r.bio,
    experience: r.experience,
    hourlyRateMinor: r.hourly_rate_minor,
    currency: "TRY",
    serviceCenter: { lat: r.service_lat, lng: r.service_lng },
    serviceRadiusKm: Number(r.service_radius_km),
    timezone: r.timezone,
    availability: r.availability ?? [],
    lastDecisionReason: r.last_reason,
    submittedAt: r.submitted_at.toISOString(),
    onlineUntil: r.online_until && r.online_until > new Date() ? r.online_until.toISOString() : null,
  };
}

export async function findWalkerByUser(db: Db | Tx, userId: string): Promise<WalkerRow | undefined> {
  const { rows } = await db.query<WalkerRow>(`${WALKER_SELECT} WHERE w.user_id = $1`, [userId]);
  return rows[0];
}
