import { CaseActionRequestSchema, CaseStatusSchema } from "@patiyol/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTransaction } from "../db.ts";
import { ADMIN_CASE_SELECT, type AdminCaseRow, toAdminCase } from "../lib/cases.ts";
import { conflict, notFound, parse } from "../lib/errors.ts";

const ListQuery = z.object({ status: z.enum(["active", ...CaseStatusSchema.options]).default("active") });
const IdParams = z.object({ id: z.uuid() });

export async function adminCaseRoutes(app: FastifyInstance) {
  // Açık SOS kayıtları en üstte, ardından açık olay kayıtları ve en eskiler önce gelir.
  app.get("/", async (req) => {
    await app.requireRole(req, "admin");
    const { status } = parse(ListQuery, req.query);
    const where = status === "active" ? "c.status <> 'resolved'" : "c.status = $1";
    const { rows } = await app.db.query<AdminCaseRow>(
      `${ADMIN_CASE_SELECT} WHERE ${where}
        ORDER BY (c.status = 'open') DESC, (c.kind = 'sos') DESC, c.created_at
        LIMIT 200`,
      status === "active" ? [] : [status],
    );
    return { cases: rows.map(toAdminCase) };
  });

  app.get("/:id", async (req) => {
    await app.requireRole(req, "admin");
    const { id } = parse(IdParams, req.params);
    const { rows } = await app.db.query<AdminCaseRow>(`${ADMIN_CASE_SELECT} WHERE c.id = $1`, [id]);
    if (!rows[0]) throw notFound();
    return toAdminCase(rows[0]);
  });

  // Üstlenme kaydı yöneticiye atar. Çözüm notu zorunludur ve kayıt kapanır.
  app.patch("/:id", async (req) => {
    const admin = await app.requireRole(req, "admin");
    const { id } = parse(IdParams, req.params);
    const body = parse(CaseActionRequestSchema, req.body);
    await withTransaction(app.db, async (tx) => {
      const { rows } = await tx.query<{ status: string }>(
        "SELECT status FROM cases WHERE id = $1 FOR UPDATE",
        [id],
      );
      const c = rows[0];
      if (!c) throw notFound();
      if (c.status === "resolved") throw conflict("Kayıt zaten çözüldü");
      if (body.action === "acknowledge") {
        if (c.status !== "open") throw conflict("Kayıt zaten üstlenildi");
        await tx.query(
          `UPDATE cases SET status = 'acknowledged', assignee_id = $2, acknowledged_at = now(), updated_at = now(),
                  resolution = COALESCE($3, resolution)
            WHERE id = $1`,
          [id, admin.id, body.note ?? null],
        );
      } else {
        await tx.query(
          `UPDATE cases SET status = 'resolved', assignee_id = COALESCE(assignee_id, $2),
                  acknowledged_at = COALESCE(acknowledged_at, now()), resolved_at = now(),
                  resolution = $3, updated_at = now()
            WHERE id = $1`,
          [id, admin.id, body.note],
        );
      }
    });
    const { rows } = await app.db.query<AdminCaseRow>(`${ADMIN_CASE_SELECT} WHERE c.id = $1`, [id]);
    return toAdminCase(rows[0]!);
  });
}
