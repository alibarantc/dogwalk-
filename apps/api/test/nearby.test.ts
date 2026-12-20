import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyAsWalker,
  auth,
  createTestContext,
  decide,
  GOZTEPE,
  KADIKOY_CENTER,
  MODA,
  register,
  registerAdmin,
  resetData,
  searchNearby,
} from "./helpers.ts";

const ctx = await createTestContext();
beforeEach(() => resetData(ctx.db));
afterAll(async () => {
  await ctx.app.close();
  await ctx.db.end();
});

const ids = (res: { json(): { walkers: { id: string }[] } }) => res.json().walkers.map((w) => w.id);

async function approvedWalker(
  over: Parameters<typeof applyAsWalker>[2] = {},
  slots?: Parameters<typeof applyAsWalker>[3],
) {
  const admin = await registerAdmin(ctx);
  const s = await register(ctx.app);
  const id = await applyAsWalker(ctx.app, s, over, slots);
  await decide(ctx.app, admin, id, "approve");
  return { id, session: s };
}

describe("yakındaki gezdiriciler", () => {
  it("T02: buluşma noktası gezdiricinin yarıçapı dışındaysa aday sonuçta yer almaz", async () => {
    const { id } = await approvedWalker({ serviceCenter: MODA, serviceRadiusKm: 2 });
    const owner = await register(ctx.app);
    expect(ids(await searchNearby(ctx.app, owner, KADIKOY_CENTER))).toEqual([id]);
    // Göztepe Moda'ya yaklaşık 4,5 km uzakta, gezdiricinin 2 km yarıçapının dışında.
    expect(ids(await searchNearby(ctx.app, owner, GOZTEPE))).toEqual([]);
  });

  it("yarıçap sahibin değil gezdiricinin kendi ayarına göre uygulanır", async () => {
    const near = await approvedWalker({ serviceCenter: MODA, serviceRadiusKm: 2 });
    const wide = await approvedWalker({ serviceCenter: MODA, serviceRadiusKm: 6 });
    const owner = await register(ctx.app);
    expect(ids(await searchNearby(ctx.app, owner, GOZTEPE))).toEqual([wide.id]);
    expect(ids(await searchNearby(ctx.app, owner, KADIKOY_CENTER)).sort()).toEqual([near.id, wide.id].sort());
  });

  it("T03: talebin son 15 dakikası müsaitlik dışındaysa aday listelenmez", async () => {
    // Pazartesi 09.00–10.00 müsait.
    const { id } = await approvedWalker({}, [{ weekday: 1, start: "09:00", end: "10:00" }]);
    const owner = await register(ctx.app);
    // 09.30 + 45 dk = 10.15, son 15 dakika dışarıda.
    expect(ids(await searchNearby(ctx.app, owner, KADIKOY_CENTER, "2027-01-04T09:30:00+03:00", 45))).toEqual(
      [],
    );
    // 09.15 + 45 dk = 10.00, bitiş hariç tutulduğu için tam sığar.
    expect(ids(await searchNearby(ctx.app, owner, KADIKOY_CENTER, "2027-01-04T09:15:00+03:00", 45))).toEqual([
      id,
    ]);
    // Aynı saat salı günü müsaitlik yok.
    expect(ids(await searchNearby(ctx.app, owner, KADIKOY_CENTER, "2027-01-05T09:15:00+03:00", 45))).toEqual(
      [],
    );
  });

  it("müsaitlik gezdiricinin yerel saat dilimiyle yorumlanır", async () => {
    const { id } = await approvedWalker({}, [{ weekday: 1, start: "09:00", end: "10:00" }]);
    const owner = await register(ctx.app);
    // 06.00 UTC = 09.00 İstanbul.
    expect(ids(await searchNearby(ctx.app, owner, KADIKOY_CENTER, "2027-01-04T06:00:00Z", 30))).toEqual([id]);
    expect(ids(await searchNearby(ctx.app, owner, KADIKOY_CENTER, "2027-01-04T09:00:00Z", 30))).toEqual([]);
  });

  it("gece yarısına kadar süren aralık 24:00 ile tanımlanabilir", async () => {
    const { id } = await approvedWalker({}, [{ weekday: 1, start: "22:00", end: "24:00" }]);
    const owner = await register(ctx.app);
    expect(ids(await searchNearby(ctx.app, owner, KADIKOY_CENTER, "2027-01-04T23:00:00+03:00", 60))).toEqual([
      id,
    ]);
    expect(ids(await searchNearby(ctx.app, owner, KADIKOY_CENTER, "2027-01-04T23:30:00+03:00", 60))).toEqual(
      [],
    );
  });

  it("sahip kendi gezdirici profilini sonuçlarda görmez", async () => {
    const { session } = await approvedWalker();
    expect(ids(await searchNearby(ctx.app, session))).toEqual([]);
  });

  it("sonuçlar mesafeye göre sıralanır ve gezdiricinin tam konumunu içermez", async () => {
    const far = await approvedWalker({ serviceCenter: { lat: 40.9785, lng: 29.0571 }, serviceRadiusKm: 5 });
    const close = await approvedWalker({ serviceCenter: MODA, serviceRadiusKm: 5 });
    const owner = await register(ctx.app);
    const res = await searchNearby(ctx.app, owner, KADIKOY_CENTER);
    expect(ids(res)).toEqual([close.id, far.id]);
    const body = res.body;
    expect(body).not.toContain(String(MODA.lat));
    expect(body).not.toContain("serviceCenter");
    for (const w of res.json().walkers) expect((w.approxDistanceKm * 2) % 1).toBe(0);
  });

  it("çakışan müsaitlik aralıkları ve geçersiz saatler 422 döner", async () => {
    const s = await register(ctx.app);
    await applyAsWalker(ctx.app, s);
    const overlap = await ctx.app.inject({
      method: "PUT",
      url: "/api/v1/walkers/me/availability",
      headers: auth(s),
      payload: {
        slots: [
          { weekday: 1, start: "09:00", end: "12:00" },
          { weekday: 1, start: "11:00", end: "13:00" },
        ],
      },
    });
    expect(overlap.statusCode).toBe(422);
    const reversed = await ctx.app.inject({
      method: "PUT",
      url: "/api/v1/walkers/me/availability",
      headers: auth(s),
      payload: { slots: [{ weekday: 2, start: "12:00", end: "09:00" }] },
    });
    expect(reversed.statusCode).toBe(422);
  });

  it("eksik veya geçersiz arama parametreleri 422 döner", async () => {
    const owner = await register(ctx.app);
    const res = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/walkers/nearby?lat=100&lng=29&durationMinutes=5",
      headers: auth(owner),
    });
    expect(res.statusCode).toBe(422);
    expect(Object.keys(res.json().error.fields)).toEqual(
      expect.arrayContaining(["lat", "start", "durationMinutes"]),
    );
  });
});
