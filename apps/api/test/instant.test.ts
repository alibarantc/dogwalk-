// Aşama 3: Hemen Gezdir. Kapanış gösterimi: eşzamanlı iki kabulden yalnız biri başarılı olur.
import type { AuthResponse } from "@patiyol/contracts";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { expireInvitations } from "../src/lib/bookings.ts";
import { SimulatedPaymentProvider } from "../src/lib/payments.ts";
import {
  applyAsWalker,
  auth,
  createTestContext,
  decide,
  KADIKOY_CENTER,
  MODA,
  register,
  registerAdmin,
  resetData,
} from "./helpers.ts";

const payments = new SimulatedPaymentProvider();
const ctx = await createTestContext(payments);
let admin: AuthResponse;
beforeEach(async () => {
  await resetData(ctx.db);
  admin = await registerAdmin(ctx);
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.db.end();
});

let keyCounter = 0;
const newKey = () => `instant-key-${Date.now()}-${++keyCounter}`;

const presence = (s: AuthResponse, online: boolean) =>
  ctx.app.inject({
    method: "PUT",
    url: "/api/v1/walkers/me/presence",
    headers: auth(s),
    payload: { online },
  });

async function onlineWalker(name: string, hourlyRateMinor = 40_000, online = true) {
  const session = await register(ctx.app, name);
  // Hemen Gezdir haftalık takvime bakmaz: takvimi boş gezdirici de çevrimiçiyse davet alır.
  const id = await applyAsWalker(
    ctx.app,
    session,
    { hourlyRateMinor, serviceCenter: MODA, serviceRadiusKm: 3 },
    [],
  );
  await decide(ctx.app, admin, id, "approve");
  if (online) expect((await presence(session, true)).statusCode).toBe(200);
  return { id, session };
}

async function ownerWithDog(name = "Deniz", dogName = "Zeytin") {
  const session = await register(ctx.app, name);
  const dog = await ctx.app.inject({
    method: "POST",
    url: "/api/v1/dogs",
    headers: auth(session),
    payload: { name: dogName },
  });
  return { session, dogId: dog.json().id as string };
}

const instantQuote = (o: { session: AuthResponse; dogId: string }, durationMinutes = 45) =>
  ctx.app.inject({
    method: "POST",
    url: "/api/v1/quotes",
    headers: auth(o.session),
    payload: {
      mode: "instant",
      dogId: o.dogId,
      durationMinutes,
      meetingPoint: KADIKOY_CENTER,
      meetingAddress: "Örnek Sokak No: 1, Kadıköy",
    },
  });

const book = (o: { session: AuthResponse; dogId: string }, quoteId: string, pm = "pm_test_ok") =>
  ctx.app.inject({
    method: "POST",
    url: "/api/v1/bookings",
    headers: { ...auth(o.session), "idempotency-key": newKey() },
    payload: { mode: "instant", dogId: o.dogId, quoteId, paymentMethodId: pm },
  });

async function requestInstant(o: { session: AuthResponse; dogId: string }) {
  const q = await instantQuote(o);
  if (q.statusCode !== 201) throw new Error(`quote ${q.statusCode}: ${q.body}`);
  const b = await book(o, q.json().id);
  if (b.statusCode !== 201) throw new Error(`book ${b.statusCode}: ${b.body}`);
  return b.json().id as string;
}

const act = (s: AuthResponse, id: string, action: "accept" | "reject") =>
  ctx.app.inject({ method: "POST", url: `/api/v1/bookings/${id}/${action}`, headers: auth(s), payload: {} });

const get = (s: AuthResponse, id: string) =>
  ctx.app.inject({ method: "GET", url: `/api/v1/bookings/${id}`, headers: auth(s) });

const invitedWalkers = async (bookingId: string) =>
  (
    await ctx.db.query<{ walker_id: string; status: string }>(
      "SELECT walker_id, status FROM invitations WHERE booking_id = $1 ORDER BY walker_id",
      [bookingId],
    )
  ).rows;

describe("çevrimiçi durum", () => {
  it("onaylı gezdirici çevrimiçi olur ve çıkar, onay bekleyen olamaz", async () => {
    const w = await onlineWalker("Ece", 40_000, false);
    const on = await presence(w.session, true);
    expect(on.json().online).toBe(true);
    expect(Date.parse(on.json().onlineUntil)).toBeGreaterThan(Date.now());
    const me = await ctx.app.inject({ method: "GET", url: "/api/v1/walkers/me", headers: auth(w.session) });
    expect(me.json().onlineUntil).not.toBeNull();
    expect((await presence(w.session, false)).json()).toEqual({ online: false, onlineUntil: null });

    const pending = await register(ctx.app);
    await applyAsWalker(ctx.app, pending);
    expect((await presence(pending, true)).statusCode).toBe(409);
  });
});

describe("anlık teklif", () => {
  it("yakında çevrimiçi gezdirici yoksa teklif verilmez", async () => {
    await onlineWalker("Çevrimdışı", 40_000, false);
    const o = await ownerWithDog();
    const res = await instantQuote(o);
    expect(res.statusCode).toBe(409);
  });

  it("ortak ücret adayların üst medyanıdır, yürüyüş yaklaşık 30 dakika sonra başlar", async () => {
    await onlineWalker("Ucuz", 35_000);
    await onlineWalker("Orta", 40_000);
    await onlineWalker("Pahalı", 45_000);
    const o = await ownerWithDog();
    const res = await instantQuote(o);
    expect(res.statusCode).toBe(201);
    const q = res.json();
    expect(q).toMatchObject({
      mode: "instant",
      walkerId: null,
      hourlyRateMinor: 40_000,
      price: { amountMinor: 30_000 },
      walkerAmountMinor: 25_500,
      candidateCount: 2,
    });
    const minutesAhead = (Date.parse(q.start) - Date.now()) / 60_000;
    expect(minutesAhead).toBeGreaterThan(28);
    expect(minutesAhead).toBeLessThan(31);
  });
});

describe("anlık talep ve davetler", () => {
  it("davet yalnız ortak ücreti kabul edebilecek, çevrimiçi ve boştaki adaylara gider", async () => {
    const cheap = await onlineWalker("Ucuz", 35_000);
    const mid = await onlineWalker("Orta", 40_000);
    const pricey = await onlineWalker("Pahalı", 45_000);
    const o = await ownerWithDog();
    const id = await requestInstant(o);
    const invited = (await invitedWalkers(id)).map((i) => i.walker_id).sort();
    expect(invited).toEqual([cheap.id, mid.id].sort());
    expect(invited).not.toContain(pricey.id);

    const ownerView = (await get(o.session, id)).json();
    expect(ownerView).toMatchObject({ status: "Pending", mode: "instant", walker: null });
    const candidateView = (await get(cheap.session, id)).json();
    expect(candidateView).toMatchObject({
      viewerRole: "candidate",
      meetingAddress: null,
      meetingPoint: null,
    });
    expect(candidateView.invitationExpiresAt).not.toBeNull();
    expect((await get(pricey.session, id)).statusCode).toBe(403);
  });

  it("T04: iki aday eşzamanlı kabul ederse tek atama olur, diğeri 409 alır ve talebi artık görmez", async () => {
    const a = await onlineWalker("Ece");
    const b = await onlineWalker("Mert");
    const o = await ownerWithDog();
    const id = await requestInstant(o);

    const results = await Promise.all([act(a.session, id, "accept"), act(b.session, id, "accept")]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const winner = results[0]!.statusCode === 200 ? a : b;
    const loser = winner === a ? b : a;

    const view = (await get(o.session, id)).json();
    expect(view).toMatchObject({ status: "Accepted", walker: { id: winner.id } });
    expect((await get(winner.session, id)).json().meetingAddress).toBe("Örnek Sokak No: 1, Kadıköy");
    expect((await get(loser.session, id)).statusCode).toBe(403);
    const loserList = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/bookings?role=walker",
      headers: auth(loser.session),
    });
    expect(loserList.json().bookings).toEqual([]);
    const statuses = (await invitedWalkers(id)).map((i) => i.status).sort();
    expect(statuses).toEqual(["accepted", "closed"]);
    // Aynı rezervasyon için tek provizyon var, ikinci tahsilat başlatılmadı.
    expect((await ctx.db.query("SELECT 1 FROM payments WHERE booking_id = $1", [id])).rowCount).toBe(1);
  });

  it("T05: bir adayın reddi yalnız onun davetini kapatır, son aday da reddederse talep kapanır", async () => {
    const a = await onlineWalker("Ece");
    const b = await onlineWalker("Mert");
    const o = await ownerWithDog();
    const id = await requestInstant(o);

    const r1 = await act(a.session, id, "reject");
    expect(r1.statusCode).toBe(200);
    expect((await get(o.session, id)).json().status).toBe("Pending");
    expect((await act(a.session, id, "accept")).statusCode).toBe(409);

    await act(b.session, id, "reject");
    const view = (await get(o.session, id)).json();
    expect(view).toMatchObject({ status: "Expired", payment: { status: "voided" } });
  });

  it("süresi dolan anlık talep tekrar açılamaz ve geç kabul reddedilir", async () => {
    const a = await onlineWalker("Ece");
    const o = await ownerWithDog();
    const q = (await instantQuote(o)).json();
    const created = await book(o, q.id);
    const id = created.json().id;
    await ctx.db.query(
      "UPDATE invitations SET expires_at = now() - interval '1 second' WHERE booking_id = $1",
      [id],
    );
    expect(await expireInvitations(ctx.db, payments)).toEqual([id]);
    expect((await act(a.session, id, "accept")).statusCode).toBe(409);
    expect((await get(o.session, id)).json().status).toBe("Expired");
    // Aynı teklifle yeniden talep açılamaz, yeni teklif gerekir.
    expect((await book(o, q.id)).statusCode).toBe(409);
  });

  it("aday teklif ile onay arasında çevrimdışı olursa karttan provizyon alınmaz", async () => {
    const a = await onlineWalker("Ece");
    const o = await ownerWithDog();
    const q = (await instantQuote(o)).json();
    await presence(a.session, false);
    const res = await book(o, q.id);
    expect(res.statusCode).toBe(409);
    expect((await ctx.db.query("SELECT 1 FROM payments")).rowCount).toBe(0);
  });

  it("aynı aralıkta kabul edilmiş işi olan gezdiriciye davet gitmez", async () => {
    const busy = await onlineWalker("Meşgul");
    const free = await onlineWalker("Boş");
    const first = await ownerWithDog("Deniz", "Zeytin");
    const firstId = await requestInstant(first);
    // İlk talebi yalnız "Meşgul" kabul etsin.
    await act(busy.session, firstId, "accept");

    const second = await ownerWithDog("Ayşe", "Pamuk");
    const secondId = await requestInstant(second);
    expect((await invitedWalkers(secondId)).map((i) => i.walker_id)).toEqual([free.id]);
  });

  it("provizyon reddedilirse anlık talep ve davet oluşmaz", async () => {
    await onlineWalker("Ece");
    const o = await ownerWithDog();
    const q = (await instantQuote(o)).json();
    expect((await book(o, q.id, "pm_test_declined")).statusCode).toBe(402);
    expect((await ctx.db.query("SELECT 1 FROM invitations")).rowCount).toBe(0);
  });

  it("planlı teklif anlık talep olarak kullanılamaz", async () => {
    await onlineWalker("Ece");
    const o = await ownerWithDog();
    const q = (await instantQuote(o)).json();
    const res = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/bookings",
      headers: { ...auth(o.session), "idempotency-key": newKey() },
      payload: { mode: "scheduled", dogId: o.dogId, quoteId: q.id, paymentMethodId: "pm_test_ok" },
    });
    expect(res.statusCode).toBe(422);
  });
});
