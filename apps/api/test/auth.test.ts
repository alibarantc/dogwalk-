import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth, createTestContext, register, resetData } from "./helpers.ts";

const ctx = await createTestContext();
beforeEach(() => resetData(ctx.db));
afterAll(async () => {
  await ctx.app.close();
  await ctx.db.end();
});

describe("kimlik", () => {
  it("kayıtta hesap köpek sahibi rolüyle açılır, şifre özeti döndürülmez", async () => {
    const s = await register(ctx.app, "Deniz");
    expect(s.user.roles).toEqual(["owner"]);
    expect(JSON.stringify(s)).not.toContain("scrypt");
    const { rows } = await ctx.db.query("SELECT password_hash FROM users WHERE id = $1", [s.user.id]);
    expect(rows[0].password_hash).toMatch(/^scrypt\$/);
  });

  it("aynı e-posta büyük-küçük harf farkıyla da ikinci kez kaydedilemez", async () => {
    const payload = { email: "Ayni@Example.com", password: "cok-gizli-sifre", displayName: "A" + "b" };
    const first = await ctx.app.inject({ method: "POST", url: "/api/v1/auth/register", payload });
    expect(first.statusCode).toBe(201);
    const second = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: { ...payload, email: "ayni@example.com" },
    });
    expect(second.statusCode).toBe(409);
  });

  it("eksik alanlar 422 ve alan listesiyle döner", async () => {
    const res = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: { email: "gecersiz", password: "kisa" },
    });
    expect(res.statusCode).toBe(422);
    expect(Object.keys(res.json().error.fields)).toEqual(
      expect.arrayContaining(["email", "password", "displayName"]),
    );
  });

  it("doğru şifreyle giriş yapılır, yanlış şifre 401 alır", async () => {
    await ctx.app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: { email: "giris@example.com", password: "cok-gizli-sifre", displayName: "Giriş" },
    });
    const ok = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "GIRIS@example.com", password: "cok-gizli-sifre" },
    });
    expect(ok.statusCode).toBe(200);
    const bad = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "giris@example.com", password: "yanlis-sifre" },
    });
    expect(bad.statusCode).toBe(401);
    const missing = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "yok@example.com", password: "yanlis-sifre" },
    });
    expect(missing.statusCode).toBe(401);
  });

  it("yenileme anahtarı tek kullanımlıktır, tekrar kullanılırsa tüm oturumlar kapanır", async () => {
    const s = await register(ctx.app);
    const first = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      payload: { refreshToken: s.refreshToken },
    });
    expect(first.statusCode).toBe(200);
    const rotated = first.json().refreshToken;
    expect(rotated).not.toBe(s.refreshToken);

    const reuse = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      payload: { refreshToken: s.refreshToken },
    });
    expect(reuse.statusCode).toBe(401);

    // Yeniden kullanım tespit edildiği için yeni anahtar da kapandı.
    const afterReuse = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      payload: { refreshToken: rotated },
    });
    expect(afterReuse.statusCode).toBe(401);
  });

  it("anahtarsız, bozuk anahtarlı veya kapatılmış hesapla korumalı uç noktalar 401 döner", async () => {
    expect((await ctx.app.inject({ method: "GET", url: "/api/v1/dogs" })).statusCode).toBe(401);
    const forged = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/dogs",
      headers: { authorization: "Bearer abc.def.ghi" },
    });
    expect(forged.statusCode).toBe(401);

    const s = await register(ctx.app);
    await ctx.db.query("UPDATE users SET is_active = false WHERE id = $1", [s.user.id]);
    const closed = await ctx.app.inject({ method: "GET", url: "/api/v1/dogs", headers: auth(s) });
    expect(closed.statusCode).toBe(401);
  });
});
