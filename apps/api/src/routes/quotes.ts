import { CreateQuoteRequestSchema, type Quote } from "@patiyol/contracts";
import type { FastifyInstance } from "fastify";
import { checkWalkerEligibility, ineligibleMessage } from "../lib/eligibility.ts";
import { conflict, forbidden, notFound, parse } from "../lib/errors.ts";
import { priceWalk } from "../lib/pricing.ts";

export async function quoteRoutes(app: FastifyInstance) {
  // Teklif sunucuda hesaplanır ve sahibe, köpeğe, gezdiriciye, zamana ve buluşma noktasına bağlanır.
  app.post("/", async (req, reply) => {
    const user = await app.requireRole(req, "owner");
    const b = parse(CreateQuoteRequestSchema, req.body);
    const start = new Date(b.start);
    const end = new Date(start.getTime() + b.durationMinutes * 60_000);
    const { minLeadMinutes, commissionBps, quoteTtlMinutes } = app.config.booking;
    if (start.getTime() < Date.now() + minLeadMinutes * 60_000) {
      throw conflict(`Planlı yürüyüş en az ${minLeadMinutes} dakika sonrası için açılabilir`);
    }

    const dog = await app.db.query<{ owner_id: string }>("SELECT owner_id FROM dogs WHERE id = $1", [
      b.dogId,
    ]);
    if (!dog.rows[0]) throw notFound("Köpek bulunamadı");
    if (dog.rows[0].owner_id !== user.id) throw forbidden();

    const walker = await app.db.query<{ user_id: string; hourly_rate_minor: number }>(
      "SELECT user_id, hourly_rate_minor FROM walkers WHERE id = $1",
      [b.walkerId],
    );
    const w = walker.rows[0];
    if (!w) throw notFound("Gezdirici bulunamadı");
    if (w.user_id === user.id) throw conflict("Kendi gezdirici profilinize talep açamazsınız");

    const reason = await checkWalkerEligibility(app.db, {
      walkerId: b.walkerId,
      lng: b.meetingPoint.lng,
      lat: b.meetingPoint.lat,
      start,
      end,
    });
    if (reason) throw conflict(ineligibleMessage(reason));

    const dogBusy = await app.db.query(
      `SELECT 1 FROM bookings WHERE dog_id = $1 AND status IN ('Accepted', 'InProgress')
         AND tstzrange(start_at, end_at, '[)') && tstzrange($2::timestamptz, $3::timestamptz, '[)')`,
      [b.dogId, start.toISOString(), end.toISOString()],
    );
    if (dogBusy.rowCount) throw conflict("Köpeğin bu saatte başka bir yürüyüşü var");

    const price = priceWalk(w.hourly_rate_minor, b.durationMinutes, commissionBps);
    const { rows } = await app.db.query<{ id: string; expires_at: Date }>(
      `INSERT INTO quotes (owner_id, dog_id, walker_id, mode, start_at, end_at, meeting_point, meeting_address,
                           hourly_rate_minor, amount_minor, commission_bps, commission_minor,
                           walker_amount_minor, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, ST_SetSRID(ST_MakePoint($7, $8), 4326)::geography, $9,
               $10, $11, $12, $13, $14, now() + make_interval(mins => $15))
       RETURNING id, expires_at`,
      [
        user.id,
        b.dogId,
        b.walkerId,
        b.mode,
        start.toISOString(),
        end.toISOString(),
        b.meetingPoint.lng,
        b.meetingPoint.lat,
        b.meetingAddress,
        w.hourly_rate_minor,
        price.amountMinor,
        commissionBps,
        price.commissionMinor,
        price.walkerAmountMinor,
        quoteTtlMinutes,
      ],
    );
    const q = rows[0]!;
    const quote: Quote = {
      id: q.id,
      mode: "scheduled",
      dogId: b.dogId,
      walkerId: b.walkerId,
      start: start.toISOString(),
      end: end.toISOString(),
      durationMinutes: b.durationMinutes,
      price: { amountMinor: price.amountMinor, currency: "TRY" },
      commissionBps,
      walkerAmountMinor: price.walkerAmountMinor,
      expiresAt: q.expires_at.toISOString(),
    };
    return reply.status(201).send(quote);
  });
}
