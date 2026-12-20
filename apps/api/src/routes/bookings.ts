import {
  BookingActionReasonSchema,
  type BookingStatus,
  CreateBookingRequestSchema,
  RejectBookingRequestSchema,
} from "@patiyol/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTransaction } from "../db.ts";
import {
  BOOKING_SELECT,
  type BookingRow,
  recordTransition,
  toBooking,
  viewerRole,
  voidAuthorizations,
} from "../lib/bookings.ts";
import { checkWalkerEligibility, findInstantCandidates, ineligibleMessage } from "../lib/eligibility.ts";
import { conflict, forbidden, HttpError, notFound, parse } from "../lib/errors.ts";
import { withIdempotency } from "../lib/idempotency.ts";
import { enqueueNotification } from "../lib/notifications.ts";

const IdParams = z.object({ id: z.uuid() });
const ListQuery = z.object({ role: z.enum(["owner", "walker"]).default("owner") });

interface PgError {
  code?: string;
  constraint?: string;
}

interface QuoteRow {
  owner_id: string;
  dog_id: string;
  mode: "scheduled" | "instant";
  amount_minor: number;
  hourly_rate_minor: number;
  start_at: Date;
  end_at: Date;
  lat: number;
  lng: number;
  used: boolean;
  expired: boolean;
}

export async function bookingRoutes(app: FastifyInstance) {
  const viewFor = async (bookingId: string, userId: string) => {
    const { rows } = await app.db.query<BookingRow>(`${BOOKING_SELECT} WHERE b.id = $2`, [userId, bookingId]);
    const row = rows[0];
    if (!row) throw notFound();
    const role = viewerRole(row, userId);
    if (!role) throw forbidden();
    return toBooking(row, role);
  };

  const myWalkerId = async (userId: string) => {
    const { rows } = await app.db.query<{ id: string }>("SELECT id FROM walkers WHERE user_id = $1", [
      userId,
    ]);
    return rows[0]?.id ?? null;
  };

  // Teklif onaylanarak talep açılır. Provizyon başarılı olmadan rezervasyon ve davet oluşmaz.
  app.post("/", async (req, reply) => {
    const user = await app.requireRole(req, "owner");
    const body = parse(CreateBookingRequestSchema, req.body);
    const key = req.headers["idempotency-key"];
    const result = await withIdempotency(
      app.db,
      user.id,
      typeof key === "string" ? key : undefined,
      body,
      async () => {
        const { rows } = await app.db.query<QuoteRow>(
          `SELECT owner_id, dog_id, mode, amount_minor, hourly_rate_minor, start_at, end_at,
                ST_Y(meeting_point::geometry) AS lat, ST_X(meeting_point::geometry) AS lng,
                used_at IS NOT NULL AS used, expires_at <= now() AS expired
           FROM quotes WHERE id = $1`,
          [body.quoteId],
        );
        const q = rows[0];
        if (!q || q.owner_id !== user.id) throw notFound("Teklif bulunamadı");
        if (q.dog_id !== body.dogId || q.mode !== body.mode) {
          throw new HttpError(422, "quote_mismatch", "Teklif bu köpek veya talep türü için alınmamış");
        }
        if (q.used) throw conflict("Bu teklifle zaten talep oluşturuldu");
        if (q.expired) throw conflict("Teklifin süresi doldu, yeni teklif alın");

        // Hemen Gezdir: ortak ücreti kabul edebilecek, hâlâ çevrimiçi ve boşta adaylar provizyondan önce bulunur.
        // Aday kalmadıysa karttan provizyon alınmaz.
        let candidateIds: string[] = [];
        if (q.mode === "instant") {
          const candidates = await findInstantCandidates(app.db, {
            lng: q.lng,
            lat: q.lat,
            start: q.start_at,
            end: q.end_at,
            excludeUserId: user.id,
            limit: app.config.booking.instantMaxCandidates,
            maxRateMinor: q.hourly_rate_minor,
          });
          if (!candidates.length)
            throw conflict("Şu anda yakında çevrimiçi gezdirici kalmadı. Tekrar deneyin");
          candidateIds = candidates.map((c) => c.id);
        }

        // Sağlayıcı çağrısı veritabanı kilidi dışında yapılır.
        const auth = await app.payments.authorize({
          amountMinor: q.amount_minor,
          currency: "TRY",
          paymentMethodId: body.paymentMethodId,
          reference: body.quoteId,
        });
        if (!auth.ok) {
          await app.db.query(
            `INSERT INTO payments (quote_id, provider, provider_ref, kind, status, amount_minor, failure_code)
           VALUES ($1, $2, $3, 'authorization', 'failed', $4, $5)`,
            [body.quoteId, app.payments.name, auth.providerRef, q.amount_minor, auth.code],
          );
          throw new HttpError(
            402,
            "payment_failed",
            "Kartınızdan provizyon alınamadı. Başka bir kart deneyin",
          );
        }

        try {
          const bookingId = await withTransaction(app.db, async (tx) => {
            const locked = await tx.query<{ used_at: Date | null }>(
              "SELECT used_at FROM quotes WHERE id = $1 FOR UPDATE",
              [body.quoteId],
            );
            if (locked.rows[0]?.used_at) throw conflict("Bu teklifle zaten talep oluşturuldu");
            const ins = await tx.query<{ id: string }>(
              `INSERT INTO bookings (owner_id, dog_id, quote_id, mode, status, start_at, end_at, meeting_point,
                                   meeting_address, amount_minor, commission_bps, commission_minor,
                                   walker_amount_minor, currency)
             SELECT owner_id, dog_id, id, mode, 'Pending', start_at, end_at, meeting_point, meeting_address,
                    amount_minor, commission_bps, commission_minor, walker_amount_minor, currency
               FROM quotes WHERE id = $1
             RETURNING id`,
              [body.quoteId],
            );
            const id = ins.rows[0]!.id;
            if (q.mode === "instant") {
              // Yakındaki adaylara aynı koşullarla davet gider, ilk geçerli kabul kazanır.
              await tx.query(
                `INSERT INTO invitations (booking_id, walker_id, expires_at)
               SELECT $1, unnest($2::uuid[]), now() + make_interval(mins => $3)`,
                [id, candidateIds, app.config.booking.instantInvitationMinutes],
              );
            } else {
              // Planlı davet, yanıt süresi veya yürüyüş başlangıcı (hangisi önceyse) dolunca kapanır.
              await tx.query(
                `INSERT INTO invitations (booking_id, walker_id, expires_at)
               SELECT $1, walker_id, LEAST(now() + make_interval(mins => $3), start_at) FROM quotes WHERE id = $2`,
                [id, body.quoteId, app.config.booking.invitationTtlMinutes],
              );
            }
            await tx.query(
              `INSERT INTO payments (booking_id, quote_id, provider, provider_ref, kind, status, amount_minor)
             VALUES ($1, $2, $3, $4, 'authorization', 'authorized', $5)`,
              [id, body.quoteId, app.payments.name, auth.providerRef, q.amount_minor],
            );
            await tx.query("UPDATE quotes SET used_at = now() WHERE id = $1", [body.quoteId]);
            await recordTransition(tx, id, null, "Pending", user.id, null);
            // Davet bildirimi adres veya köpek bilgisi taşımaz, ayrıntı uygulamada görülür.
            const invited = await tx.query<{ user_id: string }>(
              "SELECT w.user_id FROM invitations i JOIN walkers w ON w.id = i.walker_id WHERE i.booking_id = $1",
              [id],
            );
            const minutes = Math.round((q.end_at.getTime() - q.start_at.getTime()) / 60_000);
            await enqueueNotification(tx, {
              userIds: invited.rows.map((r) => r.user_id),
              bookingId: id,
              type: "booking.invited",
              title: q.mode === "instant" ? "Hemen Gezdir talebi" : "Yeni yürüyüş talebi",
              body: `${minutes} dakikalık yürüyüş için davet aldınız. Yanıt süresi sınırlı`,
            });
            return id;
          });
          return { status: 201, body: await viewFor(bookingId, user.id) };
        } catch (err) {
          // Rezervasyon kaydedilemediyse alınan provizyon bırakılır.
          await app.payments.void(auth.providerRef).catch((e) => req.log.error(e, "Provizyon kaldırılamadı"));
          throw err;
        }
      },
    );
    return reply.status(result.status).send(result.body);
  });

  app.get("/", async (req) => {
    const user = await app.authenticate(req);
    const { role } = parse(ListQuery, req.query);
    const where =
      role === "owner"
        ? "b.owner_id = $1"
        : `(b.walker_id IS NOT NULL AND w.user_id = $1)
           OR (b.walker_id IS NULL AND EXISTS (
                 SELECT 1 FROM invitations i JOIN walkers vw ON vw.id = i.walker_id
                  WHERE i.booking_id = b.id AND vw.user_id = $1))`;
    const { rows } = await app.db.query<BookingRow>(
      `${BOOKING_SELECT} WHERE ${where} ORDER BY b.start_at DESC LIMIT 100`,
      [user.id],
    );
    return {
      bookings: rows.flatMap((r) => {
        const role = viewerRole(r, user.id);
        return role ? [toBooking(r, role)] : [];
      }),
    };
  });

  app.get("/:id", async (req) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    return viewFor(id, user.id);
  });

  // Davetli gezdirici kabul eder. Kilit altında durum, davet, provizyon ve uygunluk yeniden denetlenir.
  // Hemen Gezdir'de aynı rezervasyon satırı kilitlendiği için ilk geçerli kabul kazanır, diğerleri 409 alır.
  // Çakışan ikinci iş veritabanı dışlama kısıtıyla da engellenir.
  app.post("/:id/accept", async (req) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    const walkerId = await myWalkerId(user.id);
    if (!walkerId) throw forbidden();

    let paymentInvalid = false;
    try {
      await withTransaction(app.db, async (tx) => {
        const { rows } = await tx.query<{
          status: BookingStatus;
          owner_id: string;
          mode: "scheduled" | "instant";
          start_at: Date;
          end_at: Date;
          lat: number;
          lng: number;
        }>(
          `SELECT status, owner_id, mode, start_at, end_at,
                  ST_Y(meeting_point::geometry) AS lat, ST_X(meeting_point::geometry) AS lng
             FROM bookings WHERE id = $1 FOR UPDATE`,
          [id],
        );
        const b = rows[0];
        if (!b) throw notFound();
        const inv = await tx.query<{ id: string; status: string; expired: boolean }>(
          `SELECT id, status, expires_at <= now() AS expired FROM invitations
            WHERE booking_id = $1 AND walker_id = $2 FOR UPDATE`,
          [id, walkerId],
        );
        const invitation = inv.rows[0];
        if (!invitation) throw forbidden();
        if (b.status !== "Pending" || invitation.status !== "open")
          throw conflict("Bu talep artık açık değil");
        if (invitation.expired) throw conflict("Davetin yanıt süresi doldu");

        const pay = await tx.query<{ status: string }>(
          `SELECT status FROM payments WHERE booking_id = $1 AND kind = 'authorization'
            ORDER BY created_at DESC LIMIT 1`,
          [id],
        );
        if (pay.rows[0]?.status !== "authorized") {
          // Provizyon geçersizse talep kapanır, sahibe yeniden ödeme sunulur.
          await tx.query(
            "UPDATE bookings SET status = 'Cancelled', cancel_reason = $2, updated_at = now() WHERE id = $1",
            [id, "Ödeme provizyonu geçerli değil"],
          );
          await tx.query(
            "UPDATE invitations SET status = 'closed' WHERE booking_id = $1 AND status = 'open'",
            [id],
          );
          await recordTransition(tx, id, "Pending", "Cancelled", null, "Ödeme provizyonu geçerli değil");
          paymentInvalid = true;
          return;
        }

        const reason = await checkWalkerEligibility(tx, {
          walkerId,
          lng: b.lng,
          lat: b.lat,
          start: b.start_at,
          end: b.end_at,
          ignoreBookingId: id,
          requireAvailability: b.mode === "scheduled",
        });
        if (reason) throw conflict(ineligibleMessage(reason));

        await tx.query(
          `UPDATE bookings SET status = 'Accepted', walker_id = $2, accepted_at = now(), updated_at = now()
            WHERE id = $1`,
          [id, walkerId],
        );
        await tx.query("UPDATE invitations SET status = 'accepted', responded_at = now() WHERE id = $1", [
          invitation.id,
        ]);
        await tx.query(
          "UPDATE invitations SET status = 'closed' WHERE booking_id = $1 AND id <> $2 AND status = 'open'",
          [id, invitation.id],
        );
        await recordTransition(tx, id, "Pending", "Accepted", user.id, null);
        await enqueueNotification(tx, {
          userIds: [b.owner_id],
          bookingId: id,
          type: "booking.accepted",
          title: "Talebiniz kabul edildi",
          body: "Gezdirici ve buluşma bilgilerini uygulamada görebilirsiniz",
        });
      });
    } catch (err) {
      const pg = err as PgError;
      if (pg.code === "23P01") {
        throw conflict(
          pg.constraint === "bookings_dog_no_overlap"
            ? "Köpeğin bu saatte başka bir yürüyüşü var"
            : "Bu saatte kabul ettiğiniz başka bir iş var",
        );
      }
      throw err;
    }
    if (paymentInvalid) {
      app.hub.bookingUpdated(id, "Cancelled");
      throw conflict("Sahibin ödeme provizyonu geçerli değil, talep kapandı");
    }
    app.hub.bookingUpdated(id, "Accepted");
    return viewFor(id, user.id);
  });

  // Planlı talepte ret talebi kapatır. Hemen Gezdir'de yalnız o davet kapanır, diğer adaylar yanıt verebilir.
  // Açık davet kalmazsa talep süresi dolmuş sayılır. Talep kapanınca provizyon kaldırılır.
  app.post("/:id/reject", async (req) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    const { reason } = parse(RejectBookingRequestSchema, req.body ?? {});
    const walkerId = await myWalkerId(user.id);
    if (!walkerId) throw forbidden();
    const closed = await withTransaction(app.db, async (tx) => {
      const { rows } = await tx.query<{ status: BookingStatus; mode: string; owner_id: string }>(
        "SELECT status, mode, owner_id FROM bookings WHERE id = $1 FOR UPDATE",
        [id],
      );
      const b = rows[0];
      if (!b) throw notFound();
      const inv = await tx.query<{ id: string; status: string }>(
        "SELECT id, status FROM invitations WHERE booking_id = $1 AND walker_id = $2 FOR UPDATE",
        [id, walkerId],
      );
      if (!inv.rows[0]) throw forbidden();
      if (b.status !== "Pending" || inv.rows[0].status !== "open")
        throw conflict("Bu talep artık açık değil");
      await tx.query("UPDATE invitations SET status = 'rejected', responded_at = now() WHERE id = $1", [
        inv.rows[0].id,
      ]);
      if (b.mode === "scheduled") {
        await tx.query("UPDATE bookings SET status = 'Rejected', updated_at = now() WHERE id = $1", [id]);
        await recordTransition(tx, id, "Pending", "Rejected", user.id, reason ?? null);
        await enqueueNotification(tx, {
          userIds: [b.owner_id],
          bookingId: id,
          type: "booking.rejected",
          title: "Talep yanıtlanamadı",
          body: "Gezdirici bu saatte uygun değil. Provizyon kaldırıldı, başka gezdirici arayabilirsiniz",
        });
        return "Rejected" as const;
      }
      const open = await tx.query(
        "SELECT 1 FROM invitations WHERE booking_id = $1 AND status = 'open' AND expires_at > now()",
        [id],
      );
      if (open.rowCount) return null;
      await tx.query("UPDATE invitations SET status = 'expired' WHERE booking_id = $1 AND status = 'open'", [
        id,
      ]);
      await tx.query("UPDATE bookings SET status = 'Expired', updated_at = now() WHERE id = $1", [id]);
      await recordTransition(tx, id, "Pending", "Expired", null, "Tüm adaylar reddetti");
      await enqueueNotification(tx, {
        userIds: [b.owner_id],
        bookingId: id,
        type: "booking.expired",
        title: "Uygun gezdirici bulunamadı",
        body: "Provizyon kaldırıldı. Birazdan tekrar deneyebilirsiniz",
      });
      return "Expired" as const;
    });
    if (closed) {
      await voidAuthorizations(app.db, app.payments, [id], req.log);
      app.hub.bookingUpdated(id, closed);
    }
    return viewFor(id, user.id);
  });

  // Başlamadan iptal. Sahip bekleyen veya kabul edilmiş talebi, atanan gezdirici kabul ettiği işi iptal edebilir.
  // İptal kesintileri henüz belirlenmediği için provizyonun tamamı kaldırılır.
  app.post("/:id/cancel", async (req) => {
    const user = await app.authenticate(req);
    const { id } = parse(IdParams, req.params);
    const { reason } = parse(BookingActionReasonSchema, req.body);
    await withTransaction(app.db, async (tx) => {
      const { rows } = await tx.query<{
        status: BookingStatus;
        owner_id: string;
        walker_user_id: string | null;
        started: boolean;
      }>(
        `SELECT b.status, b.owner_id, w.user_id AS walker_user_id, b.start_at <= now() AS started
           FROM bookings b LEFT JOIN walkers w ON w.id = b.walker_id
          WHERE b.id = $1 FOR UPDATE OF b`,
        [id],
      );
      const b = rows[0];
      if (!b) throw notFound();
      const isOwner = b.owner_id === user.id;
      const isWalker = b.walker_user_id === user.id;
      if (!isOwner && !isWalker) throw forbidden();
      const allowed = isOwner ? ["Pending", "Accepted"] : ["Accepted"];
      if (!allowed.includes(b.status)) throw conflict("Bu durumdaki talep iptal edilemez");
      if (b.status === "Accepted" && b.started) {
        throw conflict("Başlangıç saati geçmiş iş iptal edilemez. Gezdirici gelmediyse bunu bildirin");
      }
      await tx.query(
        `UPDATE bookings SET status = 'Cancelled', cancel_reason = $2, cancelled_by = $3, updated_at = now()
          WHERE id = $1`,
        [id, reason, user.id],
      );
      await tx.query("UPDATE invitations SET status = 'closed' WHERE booking_id = $1 AND status = 'open'", [
        id,
      ]);
      await recordTransition(tx, id, b.status, "Cancelled", user.id, reason);
      const other = isOwner ? b.walker_user_id : b.owner_id;
      await enqueueNotification(tx, {
        userIds: other && b.status === "Accepted" ? [other] : [],
        bookingId: id,
        type: "booking.cancelled",
        title: "Yürüyüş iptal edildi",
        body: isOwner
          ? "Sahip yürüyüşü iptal etti"
          : "Gezdirici yürüyüşü iptal etti. Yeni gezdirici arayabilirsiniz",
      });
    });
    await voidAuthorizations(app.db, app.payments, [id], req.log);
    app.hub.bookingUpdated(id, "Cancelled");
    return viewFor(id, user.id);
  });
}
