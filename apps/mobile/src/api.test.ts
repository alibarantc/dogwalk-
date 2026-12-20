import type { AuthResponse } from "@pawwalk/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApi } from "./api.ts";

const session = (access: string, refresh: string): AuthResponse => ({
  user: { id: "u1", email: "a@example.com", displayName: "A", roles: ["owner"] },
  accessToken: access,
  accessTokenExpiresAt: new Date().toISOString(),
  refreshToken: refresh,
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.restoreAllMocks());

describe("API istemcisi", () => {
  it("401 alınca bir kez yeniler ve isteği yeni anahtarla tekrarlar", async () => {
    let current: AuthResponse | null = session("eski", "yenileme-1");
    const store = { get: () => current, set: (s: AuthResponse | null) => (current = s) };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json(401, { error: { code: "unauthorized", message: "x" } }))
      .mockResolvedValueOnce(json(200, session("yeni", "yenileme-2")))
      .mockResolvedValueOnce(json(200, { dogs: [] }));
    const api = createApi("http://api.test", store);
    await expect(api.listDogs()).resolves.toEqual({ dogs: [] });
    expect(current?.accessToken).toBe("yeni");
    const lastInit = fetchMock.mock.calls[2]![1] as RequestInit;
    expect((lastInit.headers as Record<string, string>).authorization).toBe("Bearer yeni");
  });

  it("yenileme başarısızsa oturumu siler ve hatayı iletir", async () => {
    let current: AuthResponse | null = session("eski", "yenileme-1");
    const store = { get: () => current, set: (s: AuthResponse | null) => (current = s) };
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json(401, { error: { code: "unauthorized", message: "Oturum gerekli" } }))
      .mockResolvedValueOnce(json(401, { error: { code: "unauthorized", message: "x" } }));
    const api = createApi("http://api.test", store);
    await expect(api.listDogs()).rejects.toMatchObject({ status: 401 });
    expect(current).toBeNull();
  });

  it("gezdirici profili yoksa null döner", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      json(404, { error: { code: "not_found", message: "yok" } }),
    );
    const api = createApi("http://api.test", { get: () => session("a", "b"), set: () => {} });
    await expect(api.myWalkerProfile()).resolves.toBeNull();
  });

  it("ağ hatasını anlaşılır mesaja çevirir", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("Network request failed"));
    const api = createApi("http://api.test", { get: () => null, set: () => {} });
    await expect(api.login("a@example.com", "x")).rejects.toThrow("Sunucuya ulaşılamadı");
  });

  it("talep oluştururken Idempotency-Key başlığını gönderir", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json(201, { id: "b1" }));
    const api = createApi("http://api.test", { get: () => session("a", "b"), set: () => {} });
    await api.createBooking(
      { mode: "scheduled", dogId: "d", quoteId: "q", paymentMethodId: "pm_test_ok" },
      "pw-anahtar-123",
    );
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBe("pw-anahtar-123");
  });
});
