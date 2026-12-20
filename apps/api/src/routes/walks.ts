import {
  type BookingStatus,
  type Case,
  CreateSosRequestSchema,
  InterruptBookingRequestSchema,
  type InterruptReason,
  PostWalkEventsRequestSchema,
  SendMessageRequestSchema,
} from "@patiyol/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { withTransaction } from "../db.ts";
import { recordTransition, voidAuthorizations } from "../lib/bookings.ts";
import { CASE_SELECT, type CaseRow, toCase } from "../lib/cases.ts";
import { badRequest, conflict, forbidden, HttpError, parse } from "../lib/errors.ts";
import { withIdempotency } from "../lib/idempotency.ts";
import { enqueueAdminNotification, enqueueNotification } from "../lib/notifications.ts";
import { newStorageKey, sniffImage } from "../lib/storage.ts";
import {
  EVENT_SELECT,
  type EventRow,
  insertEvents,
  insertMessage,
  lastLocation,
  listEvents,
  looksLikeContactInfo,
  MESSAGE_SELECT,
  publishEvents,
  publishMessage,
  requireParticipant,
  toChatMessage,
  toWalkEvent,
  walkAccess,
} from "../lib/walks.ts";

const IdParams = z.object({ id: z.uuid() });
const AfterQuery = z.object({
  after: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});
const PhotoQuery = z.object({
  clientEventId: z.string().min(8).max(100),
  recordedAt: z.iso.datetime({ offset: true }),
  note: z.string().trim().max(500).optional(),
});

export const INTERRUPT_LABEL: Record<InterruptReason, string> = {
  dog_escaped: "Köpek kaçtı",
  dog_injured: "Köpek yaralandı",
  walker_emergency: "Gezdiricinin acil durumu",
  other: "Diğer",
};

const fmtTime = (d: Date) =>
  d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });

export async function walkRoutes(app: FastifyInstance) {
  const isAdmin = async (req: FastifyRequest) => {
    const user = await app.authenticate(req);
    return { user, admin: user.roles.includes("admin") };
  };

  // Görsel yüklemesi ham gövdeyle yapılır. Tür, başlığa değil dosyanın ilk baytlarına göre denetlenir.
  app.addContentTypeParser(
    ["image/jpeg", "image/png", "image/webp"],
    { parseAs: "buffer", bodyLimit: app.config.booking.photoMaxBytes },
    (_req, body, done) => done(null, body),
  );

  const changeStatus = async (
    id: string,
    userId: string,
    fn: (
      tx: Parameters<Parameters<typeof withTransaction>[1]>[0],
      a: Awaited<ReturnType<typeof walkAccess>>,
    ) => Promise<{ from: BookingStatus; to: BookingStatus; reason: string | null }>,
  ) => {
    const result = await withTransaction(app.db, async (tx) => {
      const a = await walkAccess(tx, id, userId, "update");
      const r = await fn(tx, a);
      await recordTransition(tx, id, r.from, r.to, userId, r.reason);
      return r;
    });
    app.hub.bookingUpdated(id, result.to);
    return result;
  };

  // Gezdirici köpeği teslim alınca yürüyüşü başlatır. Konum yayını bundan sonra açılır.
  app.post("/:id/start", async (req) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    try {
      await changeStatus(id, user.id, async (tx, a) => {
        if (a.role !== "walker") throw forbidden();
        if (a.status !== "Accepted") throw conflict("Yalnız kabul edilmiş yürüyüş başlatılabilir");
        const earliest = new Date(a.startAt.getTime() - app.config.booking.startEarlyMinutes * 60_000);
        if (Date.now() < earliest.getTime()) {
          throw conflict(`Yürüyüş en erken ${fmtTime(earliest)} saatinde başlatılabilir`);
        }
        await tx.query(
          "UPDATE bookings SET status = 'InProgress', started_at = now(), updated_at = now() WHERE id = $1",
          [id],
        );
        await enqueueNotification(tx, {
          userIds: [a.ownerId],
          bookingId: id,
          type: "walk.started",
          title: "Yürüyüş başladı",
          body: `${a.dogName} teslim alındı. Canlı rotayı uygulamadan izleyebilirsiniz`,
        });
        return { from: "Accepted", to: "InProgress", reason: null };
      });
    } catch (err) {
      if ((err as { code?: string }).code === "23505") {
        throw conflict("Önce süren yürüyüşü tamamlayın. Aynı anda iki yürüyüş yapılamaz");
      }
      throw err;
    }
    return { id, status: "InProgress" as const };
  });

  // Köpek geri teslim edilince yürüyüş tamamlanır ve konum yayını durur.
  // Tahsilat ve hakediş Aşama 5'te bağlanacak, provizyon şimdilik olduğu gibi kalır.
  app.post("/:id/complete", async (req) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    await changeStatus(id, user.id, async (tx, a) => {
      if (a.role !== "walker") throw forbidden();
      if (a.status !== "InProgress") throw conflict("Yalnız süren yürüyüş tamamlanabilir");
      await tx.query(
        "UPDATE bookings SET status = 'Completed', completed_at = now(), updated_at = now() WHERE id = $1",
        [id],
      );
      await enqueueNotification(tx, {
        userIds: [a.ownerId],
        bookingId: id,
        type: "walk.completed",
        title: "Yürüyüş tamamlandı",
        body: `${a.dogName} teslim edildi. Yürüyüş özetini görebilirsiniz`,
      });
      return { from: "InProgress", to: "Completed", reason: null };
    });
    return { id, status: "Completed" as const };
  });

  // Sahip, bekleme süresi dolduktan sonra gezdiricinin gelmediğini bildirir. Provizyon kaldırılır.
  app.post("/:id/no-show", async (req) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    const reason = "Gezdirici gelmedi (sahip bildirdi)";
    await changeStatus(id, user.id, async (tx, a) => {
      if (a.role !== "owner") throw forbidden();
      if (a.status !== "Accepted") throw conflict("Bu durumdaki yürüyüş için gelmedi bildirilemez");
      const allowedAt = new Date(a.startAt.getTime() + app.config.booking.noShowGraceMinutes * 60_000);
      if (Date.now() < allowedAt.getTime()) {
        throw conflict(`Gezdirici gelmedi bildirimi ${fmtTime(allowedAt)} saatinden sonra yapılabilir`);
      }
      await tx.query(
        "UPDATE bookings SET status = 'NoShow', ended_reason = $2, ended_by = $3, updated_at = now() WHERE id = $1",
        [id, reason, user.id],
      );
      await enqueueNotification(tx, {
        userIds: a.walkerUserId ? [a.walkerUserId] : [],
        bookingId: id,
        type: "booking.no_show",
        title: "Yürüyüş gelmedi olarak kapandı",
        body: "Sahip teslim almadığınızı bildirdi. Kayıt hesabınıza işlendi",
      });
      return { from: "Accepted", to: "NoShow", reason };
    });
    await voidAuthorizations(app.db, app.payments, [id], req.log);
    return { id, status: "NoShow" as const };
  });

  // Yürüyüş sürdürülemiyorsa gezdirici veya yönetici gerekçeyle sonlandırır.
  // Konum yayını durur ve otomatik olarak bir olay kaydı açılır. Ödeme kararı bu kayıtla verilir.
  app.post("/:id/interrupt", async (req) => {
    const { user, admin } = await isAdmin(req);
    const { id } = parse(IdParams, req.params);
    const body = parse(InterruptBookingRequestSchema, req.body);
    const reason = `${INTERRUPT_LABEL[body.reason]}: ${body.note}`;
    let caseId = "";
    await changeStatus(id, user.id, async (tx, a) => {
      if (a.role !== "walker" && !admin) throw forbidden();
      if (a.status !== "InProgress") throw conflict("Yalnız süren yürüyüş sonlandırılabilir");
      await tx.query(
        "UPDATE bookings SET status = 'Interrupted', ended_reason = $2, ended_by = $3, updated_at = now() WHERE id = $1",
        [id, reason, user.id],
      );
      const last = await lastLocation(tx, id);
      const ins = await tx.query<{ id: string; number: string }>(
        `INSERT INTO cases (booking_id, kind, reporter_id, description, location, location_recorded_at)
         VALUES ($1, 'incident', $2, $3,
                 CASE WHEN $4::float8 IS NULL THEN NULL
                      ELSE ST_SetSRID(ST_MakePoint($5::float8, $4::float8), 4326)::geography END, $6)
         RETURNING id, number`,
        [id, user.id, reason, last?.lat ?? null, last?.lng ?? null, last?.recorded_at ?? null],
      );
      caseId = ins.rows[0]!.id;
      const number = ins.rows[0]!.number;
      await enqueueAdminNotification(tx, {
        bookingId: id,
        type: "case.opened",
        title: `Olay kaydı #${number}`,
        body: `Yürüyüş sonlandırıldı: ${INTERRUPT_LABEL[body.reason]}`,
      });
      await enqueueNotification(tx, {
        userIds: [a.ownerId, a.walkerUserId].filter((u): u is string => Boolean(u) && u !== user.id),
        bookingId: id,
        type: "walk.interrupted",
        title: "Yürüyüş sonlandırıldı",
        body: `${a.dogName} için yürüyüş sonlandırıldı. Operasyon ekibi kayıt #${number} ile ilgileniyor`,
      });
      return { from: "InProgress", to: "Interrupted", reason };
    });
    return { id, status: "Interrupted" as const, caseId };
  });

  // ---------- Olaylar ----------

  // Geçmiş olaylar sıra numarasıyla okunur. Bağlantısı kopan istemci `after` ile eksikleri tamamlar.
  app.get("/:id/events", async (req) => {
    const { user, admin } = await isAdmin(req);
    const { id } = parse(IdParams, req.params);
    const { after, limit } = parse(AfterQuery, req.query);
    requireParticipant(await walkAccess(app.db, id, user.id), admin);
    return listEvents(app.db, id, after, limit, app.signer);
  });

  // Çevrimdışı biriken konum ve aktiviteler toplu gönderilir. Tekrar gönderilen olay yeniden yazılmaz.
  app.post("/:id/events", async (req, reply) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    const { events } = parse(PostWalkEventsRequestSchema, req.body);
    const ids = new Set(events.map((e) => e.clientEventId));
    if (ids.size !== events.length) throw badRequest("Aynı olay kimliği istekte birden fazla kez geçiyor");
    const { rows, created } = await withTransaction(app.db, (tx) => insertEvents(tx, id, user.id, events));
    publishEvents(app.hub, id, rows, created, app.signer);
    return reply.status(created.size ? 201 : 200).send({
      events: rows.map((r) => toWalkEvent(r, app.signer)),
      created: created.size,
    });
  });

  // Fotoğraf ham gövdeyle yüklenir, olay kimliği sorgu parametresindedir.
  app.post("/:id/photos", async (req, reply) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    const q = parse(PhotoQuery, req.query);
    const data = req.body;
    if (!Buffer.isBuffer(data)) {
      throw new HttpError(415, "unsupported_media_type", "JPEG, PNG veya WebP görsel gönderin");
    }
    const image = sniffImage(data);
    if (!image) throw new HttpError(415, "unsupported_media_type", "Dosya geçerli bir görsel değil");

    const a = await walkAccess(app.db, id, user.id);
    if (a.role !== "walker") throw forbidden();
    // Aynı olay kimliğiyle daha önce yüklendiyse dosya yeniden yazılmaz, önceki kayıt döner.
    const existing = await app.db.query<EventRow>(
      `${EVENT_SELECT} WHERE booking_id = $1 AND client_event_id = $2`,
      [id, q.clientEventId],
    );
    if (existing.rows[0]) return reply.status(200).send(toWalkEvent(existing.rows[0], app.signer));
    if (a.status !== "InProgress") throw conflict("Yürüyüş devam etmiyor, yeni olay kabul edilmez");

    const key = newStorageKey(id, image.ext);
    await app.storage.put(key, data);
    const { rows, created } = await withTransaction(app.db, async (tx) => {
      const f = await tx.query<{ id: string }>(
        `INSERT INTO files (booking_id, uploader_id, content_type, size_bytes, storage_key)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [id, user.id, image.type, data.length, key],
      );
      return insertEvents(tx, id, user.id, [
        {
          clientEventId: q.clientEventId,
          type: "photo",
          recordedAt: q.recordedAt,
          note: q.note,
          fileId: f.rows[0]!.id,
        },
      ]);
    });
    publishEvents(app.hub, id, rows, created, app.signer);
    return reply.status(created.size ? 201 : 200).send(toWalkEvent(rows[0]!, app.signer));
  });

  // ---------- Sohbet ----------

  app.get("/:id/messages", async (req) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    const { after, limit } = parse(AfterQuery, req.query);
    const a = await walkAccess(app.db, id, user.id);
    if (!a.role) throw forbidden();
    const { rows } = await app.db.query(
      `${MESSAGE_SELECT} WHERE m.booking_id = $1 AND m.seq > $2 ORDER BY m.seq LIMIT $3`,
      [id, after, limit],
    );
    const messages = rows.map((r) => toChatMessage(r, user.id));
    return { messages, lastSeq: messages.at(-1)?.seq ?? after };
  });

  app.post("/:id/messages", async (req, reply) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    const body = parse(SendMessageRequestSchema, req.body);
    const { row, created } = await withTransaction(app.db, (tx) => insertMessage(tx, id, user.id, body));
    if (created) publishMessage(app.hub, id, row);
    return reply.status(created ? 201 : 200).send({
      message: toChatMessage(row, user.id),
      contactInfoWarning: looksLikeContactInfo(row.body),
    });
  });

  // ---------- Olay kayıtları (SOS) ----------

  app.get("/:id/cases", async (req) => {
    const { user, admin } = await isAdmin(req);
    const { id } = parse(IdParams, req.params);
    requireParticipant(await walkAccess(app.db, id, user.id), admin);
    const { rows } = await app.db.query<CaseRow>(
      `${CASE_SELECT} WHERE c.booking_id = $1 ORDER BY c.created_at`,
      [id],
    );
    return { cases: rows.map(toCase) };
  });

  // SOS. Her iki taraf da kabul edilmiş veya süren yürüyüşte açabilir. SOS takibi durdurmaz.
  // Uygulama yeniden denerken aynı Idempotency-Key gönderir, kayıt ikinci kez açılmaz.
  app.post("/:id/cases", async (req, reply) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    const body = parse(CreateSosRequestSchema, req.body ?? {});
    const key = req.headers["idempotency-key"];
    const result = await withIdempotency(
      app.db,
      user.id,
      typeof key === "string" ? key : undefined,
      { bookingId: id, ...body },
      async () => {
        const created = await withTransaction(app.db, async (tx) => {
          const a = await walkAccess(tx, id, user.id, "share");
          if (!a.role) throw forbidden();
          if (a.status !== "Accepted" && a.status !== "InProgress") {
            throw conflict("SOS yalnız kabul edilmiş veya süren yürüyüşte açılabilir");
          }
          const ins = await tx.query<{ id: string; number: string }>(
            `INSERT INTO cases (booking_id, kind, reporter_id, description, location, location_recorded_at)
             VALUES ($1, 'sos', $2, $3,
                     CASE WHEN $4::float8 IS NULL THEN NULL
                          ELSE ST_SetSRID(ST_MakePoint($5::float8, $4::float8), 4326)::geography END, $6)
             RETURNING id, number`,
            [
              id,
              user.id,
              body.description ?? null,
              body.location?.lat ?? null,
              body.location?.lng ?? null,
              body.location ? (body.locationRecordedAt ?? new Date().toISOString()) : null,
            ],
          );
          const c = ins.rows[0]!;
          await enqueueAdminNotification(tx, {
            bookingId: id,
            type: "case.sos",
            title: `SOS #${c.number}`,
            body: `${a.role === "owner" ? "Sahip" : "Gezdirici"} acil yardım istedi`,
          });
          const other = a.role === "owner" ? a.walkerUserId : a.ownerId;
          await enqueueNotification(tx, {
            userIds: other ? [other] : [],
            bookingId: id,
            type: "case.sos",
            title: "SOS bildirimi açıldı",
            body: `${a.dogName} için operasyon ekibi bilgilendirildi`,
          });
          return c.id;
        });
        const { rows } = await app.db.query<CaseRow>(`${CASE_SELECT} WHERE c.id = $1`, [created]);
        return { status: 201, body: toCase(rows[0]!) satisfies Case };
      },
    );
    return reply.status(result.status).send(result.body);
  });
}
