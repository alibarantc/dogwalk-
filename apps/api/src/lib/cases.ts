import type { AdminCase, Case } from "@patiyol/contracts";

export interface CaseRow {
  id: string;
  number: string;
  booking_id: string;
  kind: Case["kind"];
  status: Case["status"];
  reporter_name: string | null;
  reporter_role: Case["reporter"]["role"];
  description: string | null;
  lat: number | null;
  lng: number | null;
  location_recorded_at: Date | null;
  assignee_name: string | null;
  resolution: string | null;
  created_at: Date;
  acknowledged_at: Date | null;
  resolved_at: Date | null;
}

export const CASE_SELECT = `
  SELECT c.id, c.number, c.booking_id, c.kind, c.status, ru.display_name AS reporter_name,
         CASE WHEN c.reporter_id IS NULL THEN 'system'
              WHEN c.reporter_id = b.owner_id THEN 'owner'
              WHEN c.reporter_id = bw.user_id THEN 'walker'
              ELSE 'admin' END AS reporter_role,
         c.description, ST_Y(c.location::geometry) AS lat, ST_X(c.location::geometry) AS lng,
         c.location_recorded_at, au.display_name AS assignee_name, c.resolution,
         c.created_at, c.acknowledged_at, c.resolved_at
    FROM cases c
    JOIN bookings b ON b.id = c.booking_id
    LEFT JOIN walkers bw ON bw.id = b.walker_id
    LEFT JOIN users ru ON ru.id = c.reporter_id
    LEFT JOIN users au ON au.id = c.assignee_id`;

const iso = (d: Date | null) => d?.toISOString() ?? null;

export function toCase(r: CaseRow): Case {
  return {
    id: r.id,
    number: Number(r.number),
    bookingId: r.booking_id,
    kind: r.kind,
    status: r.status,
    reporter: { displayName: r.reporter_name ?? "Sistem", role: r.reporter_role },
    description: r.description,
    location: r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : null,
    locationRecordedAt: iso(r.location_recorded_at),
    assignee: r.assignee_name ? { displayName: r.assignee_name } : null,
    resolution: r.resolution,
    createdAt: r.created_at.toISOString(),
    acknowledgedAt: iso(r.acknowledged_at),
    resolvedAt: iso(r.resolved_at),
  };
}

export interface AdminCaseRow extends CaseRow {
  booking_status: AdminCase["booking"]["status"];
  booking_mode: AdminCase["booking"]["mode"];
  start_at: Date;
  end_at: Date;
  dog_name: string;
  owner_name: string;
  walker_name: string | null;
  last_lat: number | null;
  last_lng: number | null;
  last_at: Date | null;
}

/** Yönetim paneli için olay kaydı, rezervasyon özeti ve son bilinen konum. */
export const ADMIN_CASE_SELECT = CASE_SELECT.replace(
  "FROM cases c",
  `, b.status AS booking_status, b.mode AS booking_mode, b.start_at, b.end_at, d.name AS dog_name,
     ou.display_name AS owner_name, wu.display_name AS walker_name,
     ll.lat AS last_lat, ll.lng AS last_lng, ll.recorded_at AS last_at
   FROM cases c`,
).replace(
  "LEFT JOIN users au ON au.id = c.assignee_id",
  `LEFT JOIN users au ON au.id = c.assignee_id
    JOIN dogs d ON d.id = b.dog_id
    JOIN users ou ON ou.id = b.owner_id
    LEFT JOIN users wu ON wu.id = bw.user_id
    LEFT JOIN LATERAL (
      SELECT ST_Y(e.location::geometry) AS lat, ST_X(e.location::geometry) AS lng, e.recorded_at
        FROM booking_events e WHERE e.booking_id = b.id AND e.location IS NOT NULL
       ORDER BY e.recorded_at DESC, e.seq DESC LIMIT 1) ll ON true`,
);

export function toAdminCase(r: AdminCaseRow): AdminCase {
  return {
    ...toCase(r),
    booking: {
      status: r.booking_status,
      mode: r.booking_mode,
      start: r.start_at.toISOString(),
      end: r.end_at.toISOString(),
      dogName: r.dog_name,
      ownerName: r.owner_name,
      walkerName: r.walker_name,
      lastLocation: r.last_lat !== null && r.last_lng !== null ? { lat: r.last_lat, lng: r.last_lng } : null,
      lastLocationAt: iso(r.last_at),
    },
  };
}
