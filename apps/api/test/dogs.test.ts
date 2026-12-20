import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth, createTestContext, register, resetData } from "./helpers.ts";

const ctx = await createTestContext();
beforeEach(() => resetData(ctx.db));
afterAll(async () => {
  await ctx.app.close();
  await ctx.db.end();
});

const zeytin = {
  name: "Zeytin",
  breed: "Melez",
  birthDate: "2021-05-02",
  weightKg: 14.5,
  energyLevel: "medium",
  walkingNotes: "Yüksek sesten ürker",
  careNotes: "Tavuk alerjisi var",
  emergencyContact: "Örnek Veteriner",
};

describe("köpek profilleri", () => {
  it("sahip köpek ekler ve yalnız kendi köpeklerini listeler", async () => {
    const deniz = await register(ctx.app, "Deniz");
    const baska = await register(ctx.app, "Başka");
    const created = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/dogs",
      headers: auth(deniz),
      payload: zeytin,
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject(zeytin);

    await ctx.app.inject({
      method: "POST",
      url: "/api/v1/dogs",
      headers: auth(baska),
      payload: { name: "Pamuk" },
    });

    const list = await ctx.app.inject({ method: "GET", url: "/api/v1/dogs", headers: auth(deniz) });
    expect(list.json().dogs.map((d: { name: string }) => d.name)).toEqual(["Zeytin"]);
  });

  it("başkasının köpeğinin bakım bilgilerine erişim 403 döner", async () => {
    const deniz = await register(ctx.app);
    const baska = await register(ctx.app);
    const dog = (
      await ctx.app.inject({ method: "POST", url: "/api/v1/dogs", headers: auth(deniz), payload: zeytin })
    ).json();
    const res = await ctx.app.inject({ method: "GET", url: `/api/v1/dogs/${dog.id}`, headers: auth(baska) });
    expect(res.statusCode).toBe(403);
    expect(res.body).not.toContain("alerji");
    const own = await ctx.app.inject({ method: "GET", url: `/api/v1/dogs/${dog.id}`, headers: auth(deniz) });
    expect(own.json().careNotes).toBe("Tavuk alerjisi var");
  });

  it("geçersiz alanlar 422 döner", async () => {
    const s = await register(ctx.app);
    const res = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/dogs",
      headers: auth(s),
      payload: { name: "", weightKg: -3, energyLevel: "hyper" },
    });
    expect(res.statusCode).toBe(422);
    expect(Object.keys(res.json().error.fields)).toEqual(
      expect.arrayContaining(["name", "weightKg", "energyLevel"]),
    );
  });
});
