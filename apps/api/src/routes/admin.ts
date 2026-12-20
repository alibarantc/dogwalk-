import {
  type AdminApplication,
  ApplicationDecisionRequestSchema,
  type WalkerStatus,
  WalkerStatusSchema,
} from "@patiyol/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTransaction } from "../db.ts";
import { conflict, notFound, parse } from "../lib/errors.ts";
import { toWalkerProfile, WALKER_SELECT, type WalkerRow } from "../lib/walkers.ts";

/** Hangi karar hangi durumdan hangi duruma geçirir. */
const TRANSITIONS: Record<string, { from: WalkerStatus[]; to: WalkerStatus }> = {
  approve: { from: ["pending", "suspended"], to: "approved" },
  reject: { from: ["pending"], to: "rejected" },
  suspend: { from: ["approved"], to: "suspended" },
};

const ListQuery = z.object({ status: WalkerStatusSchema.optional() });
const IdParams = z.object({ id: z.uuid() });

type AdminRow = WalkerRow & {
  email: string;
  display_name: string;
  decisions: AdminApplication["decisions"] | null;
};

const ADMIN_SELECT = WALKER_SELECT.replace(
  "FROM walkers w",
  `, u.email, u.display_name,
     (SELECT json_agg(json_build_object(
               'fromStatus', d.from_status, 'toStatus', d.to_status, 'reason', d.reason,
               'decidedBy', du.display_name,
               'decidedAt', to_char(d.decided_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
             ORDER BY d.decided_at, d.id)
        FROM walker_decisions d LEFT JOIN users du ON du.id = d.decided_by
       WHERE d.walker_id = w.id) AS decisions
   FROM walkers w JOIN users u ON u.id = w.user_id`,
);

function toAdminApplication(r: AdminRow): AdminApplication {
  return {
    ...toWalkerProfile(r),
    applicant: { id: r.user_id, email: r.email, displayName: r.display_name },
    decisions: r.decisions ?? [],
  };
}

export async function adminRoutes(app: FastifyInstance) {
  app.get("/applications", async (req) => {
    await app.requireRole(req, "admin");
    const { status } = parse(ListQuery, req.query);
    const { rows } = await app.db.query<AdminRow>(
      `${ADMIN_SELECT} WHERE ($1::text IS NULL OR w.status = $1) ORDER BY w.submitted_at`,
      [status ?? null],
    );
    return { applications: rows.map(toAdminApplication) };
  });

  app.get("/applications/:id", async (req) => {
    await app.requireRole(req, "admin");
    const { id } = parse(IdParams, req.params);
    const { rows } = await app.db.query<AdminRow>(`${ADMIN_SELECT} WHERE w.id = $1`, [id]);
    if (!rows[0]) throw notFound();
    return toAdminApplication(rows[0]);
  });

  // Gerekçeli karar. Durum geçişi ve karar kaydı aynı işlemde yazılır.
  app.patch("/applications/:id", async (req) => {
    const admin = await app.requireRole(req, "admin");
    const { id } = parse(IdParams, req.params);
    const { decision, reason } = parse(ApplicationDecisionRequestSchema, req.body);
    const rule = TRANSITIONS[decision]!;
    return withTransaction(app.db, async (tx) => {
      const { rows } = await tx.query<{ status: WalkerStatus; user_id: string }>(
        "SELECT status, user_id FROM walkers WHERE id = $1 FOR UPDATE",
        [id],
      );
      const current = rows[0];
      if (!current) throw notFound();
      if (current.user_id === admin.id) throw conflict("Kendi başvurunuz hakkında karar veremezsiniz");
      if (!rule.from.includes(current.status)) {
        throw conflict(`'${current.status}' durumundaki başvuru için '${decision}' kararı verilemez`);
      }
      await tx.query("UPDATE walkers SET status = $1, updated_at = now() WHERE id = $2", [rule.to, id]);
      await tx.query(
        `INSERT INTO walker_decisions (walker_id, from_status, to_status, reason, decided_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, current.status, rule.to, reason, admin.id],
      );
      const updated = await tx.query<AdminRow>(`${ADMIN_SELECT} WHERE w.id = $1`, [id]);
      return toAdminApplication(updated.rows[0]!);
    });
  });
}
