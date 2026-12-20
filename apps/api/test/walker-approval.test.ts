// Aşama 1'i kapatan senaryo: onaylanan profil aramada görünür.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyAsWalker,
  auth,
  createTestContext,
  decide,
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

describe("gezdirici başvurusu ve onay", () => {
  it("bekleyen profil aramada görünmez, onaydan sonra görünür, askıya alınınca kaybolur", async () => {
    const admin = await registerAdmin(ctx);
    const owner = await register(ctx.app, "Deniz");
    const ece = await register(ctx.app, "Ece");
    const walkerId = await applyAsWalker(ctx.app, ece);

    expect(ids(await searchNearby(ctx.app, owner))).toEqual([]);

    const approved = await decide(ctx.app, admin, walkerId, "approve");
    expect(approved.statusCode).toBe(200);
    expect(approved.json().status).toBe("approved");

    const found = await searchNearby(ctx.app, owner);
    expect(ids(found)).toEqual([walkerId]);
    expect(found.json().walkers[0]).toMatchObject({
      displayName: "Ece",
      hourlyRateMinor: 40_000,
      currency: "TRY",
    });

    const suspended = await decide(ctx.app, admin, walkerId, "suspend", "Şikâyet inceleniyor");
    expect(suspended.json().status).toBe("suspended");
    expect(ids(await searchNearby(ctx.app, owner))).toEqual([]);

    // Askı kaldırılınca tekrar görünür. Tüm kararlar gerekçesiyle kayıtlı kalır.
    const reinstated = await decide(ctx.app, admin, walkerId, "approve", "İnceleme olumlu sonuçlandı");
    expect(ids(await searchNearby(ctx.app, owner))).toEqual([walkerId]);
    expect(reinstated.json().decisions.map((d: { toStatus: string }) => d.toStatus)).toEqual([
      "pending",
      "approved",
      "suspended",
      "approved",
    ]);
    expect(reinstated.json().decisions[2]).toMatchObject({
      fromStatus: "approved",
      reason: "Şikâyet inceleniyor",
      decidedBy: "Yönetici",
    });
  });

  it("T01: sahip gezdirici moduna geçtiğinde köpekleri korunur, onay bekleyen hesaba iş atanmaz", async () => {
    const deniz = await register(ctx.app);
    await ctx.app.inject({
      method: "POST",
      url: "/api/v1/dogs",
      headers: auth(deniz),
      payload: { name: "Zeytin" },
    });
    await applyAsWalker(ctx.app, deniz);

    const dogs = await ctx.app.inject({ method: "GET", url: "/api/v1/dogs", headers: auth(deniz) });
    expect(dogs.json().dogs).toHaveLength(1);
    const me = await ctx.app.inject({ method: "GET", url: "/api/v1/walkers/me", headers: auth(deniz) });
    expect(me.json().status).toBe("pending");

    const other = await register(ctx.app);
    expect(ids(await searchNearby(ctx.app, other))).toEqual([]);
  });

  it("reddedilen başvuru gerekçeyi gösterir, düzeltilip yeniden gönderilince tekrar bekleyene düşer", async () => {
    const admin = await registerAdmin(ctx);
    const ece = await register(ctx.app);
    const walkerId = await applyAsWalker(ctx.app, ece);
    await decide(ctx.app, admin, walkerId, "reject", "Hizmet bölgesi pilot alanı dışında");

    const me = await ctx.app.inject({ method: "GET", url: "/api/v1/walkers/me", headers: auth(ece) });
    expect(me.json()).toMatchObject({
      status: "rejected",
      lastDecisionReason: "Hizmet bölgesi pilot alanı dışında",
    });

    const resubmit = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/walkers/applications",
      headers: auth(ece),
      payload: {
        bio: "Güncellenmiş başvuru: Moda ve çevresinde hizmet veriyorum.",
        hourlyRateMinor: 38_000,
        serviceCenter: { lat: 40.9817, lng: 29.0253 },
        serviceRadiusKm: 2,
      },
    });
    expect(resubmit.statusCode).toBe(200);
    expect(resubmit.json()).toMatchObject({ id: walkerId, status: "pending", hourlyRateMinor: 38_000 });
  });

  it("onaylı profil başvuru yoluyla değiştirilemez", async () => {
    const admin = await registerAdmin(ctx);
    const ece = await register(ctx.app);
    const walkerId = await applyAsWalker(ctx.app, ece);
    await decide(ctx.app, admin, walkerId, "approve");
    const res = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/walkers/applications",
      headers: auth(ece),
      payload: {
        bio: "Onaydan sonra ücreti değiştirmeye çalışıyorum.",
        hourlyRateMinor: 90_000,
        serviceCenter: { lat: 40.9817, lng: 29.0253 },
        serviceRadiusKm: 2,
      },
    });
    expect(res.statusCode).toBe(409);
  });
});

describe("yönetici yetkisi", () => {
  it("yönetici olmayan kullanıcı başvuru listesine ve karara erişemez", async () => {
    const ece = await register(ctx.app);
    const walkerId = await applyAsWalker(ctx.app, ece);
    const list = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/admin/applications",
      headers: auth(ece),
    });
    expect(list.statusCode).toBe(403);
    const self = await decide(ctx.app, ece, walkerId, "approve");
    expect(self.statusCode).toBe(403);
  });

  it("yönetici kendi başvurusunu onaylayamaz", async () => {
    const admin = await registerAdmin(ctx);
    const walkerId = await applyAsWalker(ctx.app, admin);
    expect((await decide(ctx.app, admin, walkerId, "approve")).statusCode).toBe(409);
  });

  it("geçersiz durum geçişi 409, gerekçesiz karar 422 döner", async () => {
    const admin = await registerAdmin(ctx);
    const ece = await register(ctx.app);
    const walkerId = await applyAsWalker(ctx.app, ece);
    expect((await decide(ctx.app, admin, walkerId, "suspend")).statusCode).toBe(409);
    const noReason = await ctx.app.inject({
      method: "PATCH",
      url: `/api/v1/admin/applications/${walkerId}`,
      headers: auth(admin),
      payload: { decision: "approve", reason: "" },
    });
    expect(noReason.statusCode).toBe(422);
  });

  it("bekleyen başvurular durum filtresiyle listelenir", async () => {
    const admin = await registerAdmin(ctx);
    const a = await register(ctx.app, "A Kişisi");
    const b = await register(ctx.app, "B Kişisi");
    const aId = await applyAsWalker(ctx.app, a);
    await applyAsWalker(ctx.app, b);
    await decide(ctx.app, admin, aId, "approve");
    const res = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/admin/applications?status=pending",
      headers: auth(admin),
    });
    expect(res.statusCode).toBe(200);
    expect(
      res.json().applications.map((x: { applicant: { displayName: string } }) => x.applicant.displayName),
    ).toEqual(["B Kişisi"]);
  });

  it("aynı başvuruya eşzamanlı iki karar gelirse yalnız biri uygulanır", async () => {
    const admin = await registerAdmin(ctx);
    const ece = await register(ctx.app);
    const walkerId = await applyAsWalker(ctx.app, ece);
    const [r1, r2] = await Promise.all([
      decide(ctx.app, admin, walkerId, "approve"),
      decide(ctx.app, admin, walkerId, "reject", "Eksik bilgi"),
    ]);
    expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 409]);
    const { rows } = await ctx.db.query(
      "SELECT count(*)::int AS n FROM walker_decisions WHERE walker_id = $1 AND decided_by IS NOT NULL AND from_status = 'pending'",
      [walkerId],
    );
    expect(rows[0].n).toBe(1);
  });
});
