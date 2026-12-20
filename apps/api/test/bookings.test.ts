// Aşama 2: planlı rezervasyon. Kapanış gösterimi: çakışan ikinci rezervasyon engellenir.
import type { AuthResponse } from "@pawwalk/contracts";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { expireInvitations } from "../src/lib/bookings.ts";
import { SimulatedPaymentProvider } from "../src/lib/payments.ts";
import {
  applyAsWalker,
  auth,
  createTestContext,
  decide,
  KADIKOY_CENTER,
  MONDAY_10_IST,
  register,
  registerAdmin,
  resetData,
  searchNearby,
} from "./helpers.ts";

const payments = new SimulatedPaymentProvider();
const ctx = await createTestContext(payments);
beforeEach(() => resetData(ctx.db));
afterAll(async () => {
  await ctx.app.close();
  await ctx.db.end();
});

let keyCounter = 0;
const newKey = () => `test-key-${Date.now()}-${++keyCounter}`;

async function approvedWalker(name = "Ece") {
  const admin = await registerAdmin(ctx);
  const session = await register(ctx.app, name);
  const id = await applyAsWalker(ctx.app, session);
  await decide(ctx.app, admin, id, "approve");
  return { id, session };
}

async function ownerWithDog(dogName = "Zeytin") {
  const session = await register(ctx.app, "Deniz");
  const dog = await ctx.app.inject({
    method: "POST",
    url: "/api/v1/dogs",
    headers: auth(session),
    payload: { name: dogName },
  });
  return { session, dogId: dog.json().id as string };
}

async function quote(
  owner: AuthResponse,
  dogId: string,
  walkerId: string,
  over: { start?: string; durationMinutes?: number; meetingPoint?: { lat: number; lng: number } } = {},
) {
  return ctx.app.inject({
    method: "POST",
    url: "/api/v1/quotes",
    headers: auth(owner),
    payload: {
      mode: "scheduled",
      dogId,
      walkerId,
      start: over.start ?? MONDAY_10_IST,
      durationMinutes: over.durationMinutes ?? 45,
      meetingPoint: over.meetingPoint ?? KADIKOY_CENTER,
      meetingAddress: "Örnek Sokak No: 1, Kadıköy",
    },
  });
}

async function book(owner: AuthResponse, dogId: string, quoteId: string, key = newKey(), pm = "pm_test_ok") {
  return ctx.app.inject({
    method: "POST",
    url: "/api/v1/bookings",
    headers: { ...auth(owner), "idempotency-key": key },
    payload: { mode: "scheduled", dogId, quoteId, paymentMethodId: pm },
  });
}

async function requestWalk(
  owner: AuthResponse,
  dogId: string,
  walkerId: string,
  over: Parameters<typeof quote>[3] = {},
) {
  const q = await quote(owner, dogId, walkerId, over);
  if (q.statusCode !== 201) throw new Error(`quote ${q.statusCode}: ${q.body}`);
  const b = await book(owner, dogId, q.json().id);
  if (b.statusCode !== 201) throw new Error(`book ${b.statusCode}: ${b.body}`);
  return b.json().id as string;
}

const act = (s: AuthResponse, id: string, action: "accept" | "reject" | "cancel", payload?: object) =>
  ctx.app.inject({
    method: "POST",
    url: `/api/v1/bookings/${id}/${action}`,
    headers: auth(s),
    payload: payload ?? {},
  });

const count = async (sql: string, params: unknown[] = []) =>
  (await ctx.db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${sql}`, params)).rows[0]!.n;

describe("teklif", () => {
  it("README örneği: 400 TL/saat, 45 dakika → 300 TL, %15 komisyon 45 TL, gezdiriciye 255 TL", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const res = await quote(o.session, o.dogId, w.id);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      price: { amountMinor: 30_000, currency: "TRY" },
      commissionBps: 1500,
      walkerAmountMinor: 25_500,
      durationMinutes: 45,
    });
  });

  it("T03: talebin son 15 dakikası müsaitlik dışındaysa teklif verilmez", async () => {
    const admin = await registerAdmin(ctx);
    const s = await register(ctx.app);
    const walkerId = await applyAsWalker(ctx.app, s, {}, [{ weekday: 1, start: "09:00", end: "10:00" }]);
    await decide(ctx.app, admin, walkerId, "approve");
    const o = await ownerWithDog();
    const res = await quote(o.session, o.dogId, walkerId, { start: "2027-01-04T09:30:00+03:00" });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.message).toContain("müsaitlik");
  });

  it("hizmet alanı dışı, onaysız gezdirici, başkasının köpeği ve yakın başlangıç reddedilir", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const far = await quote(o.session, o.dogId, w.id, { meetingPoint: { lat: 40.9776, lng: 29.0786 } });
    expect(far.statusCode).toBe(409);

    const pending = await register(ctx.app);
    const pendingId = await applyAsWalker(ctx.app, pending);
    expect((await quote(o.session, o.dogId, pendingId)).statusCode).toBe(409);

    const other = await ownerWithDog("Pamuk");
    expect((await quote(o.session, other.dogId, w.id)).statusCode).toBe(403);

    const soon = new Date(Date.now() + 10 * 60_000).toISOString();
    expect((await quote(o.session, o.dogId, w.id, { start: soon })).statusCode).toBe(409);
  });
});

describe("talep ve provizyon", () => {
  it("talep Pending olarak açılır, provizyon alınır ve gezdiriciye davet gider", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const q = (await quote(o.session, o.dogId, w.id)).json();
    const res = await book(o.session, o.dogId, q.id);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      status: "Pending",
      viewerRole: "owner",
      walker: { id: w.id, displayName: "Ece" },
      price: { amountMinor: 30_000 },
      meetingAddress: "Örnek Sokak No: 1, Kadıköy",
      payment: { status: "authorized" },
    });
    expect(await count("invitations WHERE booking_id = $1 AND status = 'open'", [res.json().id])).toBe(1);
  });

  it("T07: davetli aday kesin adresi ve hassas koordinatı göremez, ilgisiz kullanıcı 403 alır", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const id = await requestWalk(o.session, o.dogId, w.id);
    const asCandidate = await ctx.app.inject({
      method: "GET",
      url: `/api/v1/bookings/${id}`,
      headers: auth(w.session),
    });
    expect(asCandidate.statusCode).toBe(200);
    const body = asCandidate.json();
    expect(body.viewerRole).toBe("candidate");
    expect(body.meetingAddress).toBeNull();
    expect(body.meetingPoint).toBeNull();
    expect(body.approxArea).toEqual({ lat: 40.99, lng: 29.03 });
    expect(asCandidate.body).not.toContain("Örnek Sokak");
    expect(asCandidate.body).not.toContain(String(KADIKOY_CENTER.lng));

    const stranger = await register(ctx.app);
    const res = await ctx.app.inject({
      method: "GET",
      url: `/api/v1/bookings/${id}`,
      headers: auth(stranger),
    });
    expect(res.statusCode).toBe(403);
  });

  it("T14: provizyon başarısızsa rezervasyon oluşmaz ve gezdiriciye davet gitmez", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const q = (await quote(o.session, o.dogId, w.id)).json();
    const key = newKey();
    const res = await book(o.session, o.dogId, q.id, key, "pm_test_declined");
    expect(res.statusCode).toBe(402);
    expect(await count("bookings")).toBe(0);
    expect(await count("invitations")).toBe(0);
    expect(await count("payments WHERE status = 'failed'")).toBe(1);
    // Aynı anahtarla tekrar aynı sonuç döner, kart yeniden denenmez.
    const again = await book(o.session, o.dogId, q.id, key, "pm_test_declined");
    expect(again.statusCode).toBe(402);
    expect(await count("payments")).toBe(1);
    // Başka kartla yeni anahtar kullanılarak aynı teklif onaylanabilir.
    expect((await book(o.session, o.dogId, q.id, newKey(), "pm_test_ok")).statusCode).toBe(201);
  });

  it("T06: aynı anahtar ve içerikle tekrar gönderim tek rezervasyon oluşturur", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const q = (await quote(o.session, o.dogId, w.id)).json();
    const key = newKey();
    const first = await book(o.session, o.dogId, q.id, key);
    const second = await book(o.session, o.dogId, q.id, key);
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect(second.json().id).toBe(first.json().id);
    expect(await count("bookings")).toBe(1);
    expect(await count("payments WHERE status = 'authorized'")).toBe(1);
  });

  it("T06: bağlantı tekrarı aynı anda gelse de tek rezervasyon ve tek provizyon oluşur", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const q = (await quote(o.session, o.dogId, w.id)).json();
    const key = newKey();
    const results = await Promise.all([1, 2, 3].map(() => book(o.session, o.dogId, q.id, key)));
    expect(results.filter((r) => r.statusCode === 201).length).toBeGreaterThanOrEqual(1);
    for (const r of results) expect([201, 409]).toContain(r.statusCode);
    expect(await count("bookings")).toBe(1);
    expect(await count("payments")).toBe(1);
  });

  it("aynı anahtar farklı içerikle 422, aynı teklif yeni anahtarla 409, anahtarsız istek 422 alır", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const q = (await quote(o.session, o.dogId, w.id)).json();
    const key = newKey();
    await book(o.session, o.dogId, q.id, key);
    const otherBody = await book(o.session, o.dogId, q.id, key, "pm_test_other");
    expect(otherBody.statusCode).toBe(422);
    const reuse = await book(o.session, o.dogId, q.id, newKey());
    expect(reuse.statusCode).toBe(409);
    const noKey = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/bookings",
      headers: auth(o.session),
      payload: { mode: "scheduled", dogId: o.dogId, quoteId: q.id, paymentMethodId: "pm_test_ok" },
    });
    expect(noKey.statusCode).toBe(422);
  });

  it("süresi dolan teklifle talep açılamaz", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const q = (await quote(o.session, o.dogId, w.id)).json();
    await ctx.db.query("UPDATE quotes SET expires_at = now() - interval '1 minute' WHERE id = $1", [q.id]);
    expect((await book(o.session, o.dogId, q.id)).statusCode).toBe(409);
    expect(await count("payments")).toBe(0);
  });
});

describe("kabul ve çakışma", () => {
  it("kabulden sonra adres atanan gezdiriciye açılır", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const id = await requestWalk(o.session, o.dogId, w.id);
    const res = await act(w.session, id, "accept");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      status: "Accepted",
      viewerRole: "walker",
      meetingAddress: "Örnek Sokak No: 1, Kadıköy",
      walkerAmountMinor: 25_500,
    });
    expect((await act(w.session, id, "accept")).statusCode).toBe(409);
  });

  it("Aşama 2 gösterimi: aynı gezdiriciye çakışan ikinci iş atanamaz", async () => {
    const w = await approvedWalker();
    const a = await ownerWithDog("Zeytin");
    const b = await ownerWithDog("Pamuk");
    // 10.00–10.45 ve 10.30–11.30 çakışıyor.
    const first = await requestWalk(a.session, a.dogId, w.id);
    const second = await requestWalk(b.session, b.dogId, w.id, {
      start: "2027-01-04T10:30:00+03:00",
      durationMinutes: 60,
    });

    expect((await act(w.session, first, "accept")).statusCode).toBe(200);
    const clash = await act(w.session, second, "accept");
    expect(clash.statusCode).toBe(409);
    expect(clash.json().error.message).toContain("başka bir iş");
    expect(await count("bookings WHERE status = 'Accepted'")).toBe(1);

    // Dolu aralıkta gezdirici aramada görünmez ve yeni teklif verilmez.
    expect(
      (await searchNearby(ctx.app, b.session, KADIKOY_CENTER, "2027-01-04T10:15:00+03:00", 30)).json()
        .walkers,
    ).toEqual([]);
    expect((await quote(b.session, b.dogId, w.id, { start: "2027-01-04T10:15:00+03:00" })).statusCode).toBe(
      409,
    );
    // Bitiş hariç tutulduğu için 10.45'te başlayan iş çakışmaz.
    expect((await quote(b.session, b.dogId, w.id, { start: "2027-01-04T10:45:00+03:00" })).statusCode).toBe(
      201,
    );
  });

  it("çakışan iki talebi eşzamanlı kabul etmeye çalışınca yalnız biri başarılı olur", async () => {
    const w = await approvedWalker();
    const a = await ownerWithDog("Zeytin");
    const b = await ownerWithDog("Pamuk");
    const first = await requestWalk(a.session, a.dogId, w.id);
    const second = await requestWalk(b.session, b.dogId, w.id, { start: "2027-01-04T10:15:00+03:00" });
    const results = await Promise.all([act(w.session, first, "accept"), act(w.session, second, "accept")]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(await count("bookings WHERE status = 'Accepted'")).toBe(1);
  });

  it("aynı köpek için çakışan iki yürüyüş kabul edilemez", async () => {
    const w1 = await approvedWalker("Ece");
    const w2 = await approvedWalker("Mert");
    const o = await ownerWithDog();
    const first = await requestWalk(o.session, o.dogId, w1.id);
    const second = await requestWalk(o.session, o.dogId, w2.id, { start: "2027-01-04T10:30:00+03:00" });
    expect((await act(w1.session, first, "accept")).statusCode).toBe(200);
    const res = await act(w2.session, second, "accept");
    expect(res.statusCode).toBe(409);
    expect(res.json().error.message).toContain("Köpeğin");
  });

  it("davet edilmemiş gezdirici kabul edemez", async () => {
    const w = await approvedWalker("Ece");
    const other = await approvedWalker("Mert");
    const o = await ownerWithDog();
    const id = await requestWalk(o.session, o.dogId, w.id);
    expect((await act(other.session, id, "accept")).statusCode).toBe(403);
  });

  it("askıya alınan gezdirici bekleyen daveti kabul edemez", async () => {
    const admin = await registerAdmin(ctx);
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const id = await requestWalk(o.session, o.dogId, w.id);
    await decide(ctx.app, admin, w.id, "suspend", "İnceleme");
    expect((await act(w.session, id, "accept")).statusCode).toBe(409);
  });

  it("provizyon geçersizleşmişse kabul 409 alır ve talep kapanır", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const id = await requestWalk(o.session, o.dogId, w.id);
    await ctx.db.query("UPDATE payments SET status = 'voided' WHERE booking_id = $1", [id]);
    expect((await act(w.session, id, "accept")).statusCode).toBe(409);
    const view = await ctx.app.inject({
      method: "GET",
      url: `/api/v1/bookings/${id}`,
      headers: auth(o.session),
    });
    expect(view.json().status).toBe("Cancelled");
  });
});

describe("ret, iptal ve süre sonu", () => {
  it("planlı talebin reddi talebi kapatır ve provizyonu kaldırır", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const id = await requestWalk(o.session, o.dogId, w.id);
    const res = await act(w.session, id, "reject", { reason: "O saatte şehir dışındayım" });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("Rejected");
    expect(await count("payments WHERE booking_id = $1 AND status = 'voided'", [id])).toBe(1);
    expect((await act(w.session, id, "accept")).statusCode).toBe(409);
  });

  it("sahibin iptali takvimi serbest bırakır ve provizyonu kaldırır", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const id = await requestWalk(o.session, o.dogId, w.id);
    await act(w.session, id, "accept");
    const noReason = await act(o.session, id, "cancel", {});
    expect(noReason.statusCode).toBe(422);
    const res = await act(o.session, id, "cancel", { reason: "Planım değişti" });
    expect(res.json()).toMatchObject({
      status: "Cancelled",
      cancelReason: "Planım değişti",
      payment: { status: "voided" },
    });
    expect(
      (await searchNearby(ctx.app, o.session, KADIKOY_CENTER, MONDAY_10_IST, 45)).json().walkers,
    ).toHaveLength(1);
    // Atanan gezdirici iptalden sonra adresi göremez.
    const asWalker = await ctx.app.inject({
      method: "GET",
      url: `/api/v1/bookings/${id}`,
      headers: auth(w.session),
    });
    expect(asWalker.json().meetingAddress).toBeNull();
  });

  it("gezdirici yalnız kabul ettiği işi iptal edebilir, başka kullanıcı iptal edemez", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const id = await requestWalk(o.session, o.dogId, w.id);
    expect((await act(w.session, id, "cancel", { reason: "Erken iptal" })).statusCode).toBe(403);
    await act(w.session, id, "accept");
    const stranger = await register(ctx.app);
    expect((await act(stranger, id, "cancel", { reason: "Deneme" })).statusCode).toBe(403);
    expect((await act(w.session, id, "cancel", { reason: "Hastalandım" })).json().status).toBe("Cancelled");
  });

  it("yanıt süresi dolan talep Expired olur, provizyon kaldırılır ve geç kabul reddedilir", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const id = await requestWalk(o.session, o.dogId, w.id);
    await ctx.db.query(
      "UPDATE invitations SET expires_at = now() - interval '1 second' WHERE booking_id = $1",
      [id],
    );
    // İş çalışmadan önce gelen geç kabul de reddedilir.
    expect((await act(w.session, id, "accept")).statusCode).toBe(409);
    expect(await expireInvitations(ctx.db, payments)).toEqual([id]);
    const view = await ctx.app.inject({
      method: "GET",
      url: `/api/v1/bookings/${id}`,
      headers: auth(o.session),
    });
    expect(view.json()).toMatchObject({ status: "Expired", payment: { status: "voided" } });
    expect(await expireInvitations(ctx.db, payments)).toEqual([]);
  });

  it("listeler sahip ve gezdirici rolüne göre ayrılır", async () => {
    const w = await approvedWalker();
    const o = await ownerWithDog();
    const id = await requestWalk(o.session, o.dogId, w.id);
    const mine = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/bookings?role=owner",
      headers: auth(o.session),
    });
    expect(mine.json().bookings.map((b: { id: string }) => b.id)).toEqual([id]);
    const invites = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/bookings?role=walker",
      headers: auth(w.session),
    });
    expect(invites.json().bookings).toMatchObject([{ id, viewerRole: "candidate", meetingAddress: null }]);
    const empty = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/bookings?role=owner",
      headers: auth(w.session),
    });
    expect(empty.json().bookings).toEqual([]);
  });
});
