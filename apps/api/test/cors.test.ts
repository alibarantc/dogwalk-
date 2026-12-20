import { afterAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.ts";
import { DEFAULT_BOOKING_CONFIG } from "../src/config.ts";
import { createPool } from "../src/db.ts";
import { TEST_DATABASE_URL, TEST_STORAGE_DIR } from "./helpers.ts";

const db = createPool(TEST_DATABASE_URL);
const app = await buildApp({
  db,
  config: {
    databaseUrl: TEST_DATABASE_URL,
    jwtSecret: "test-secret-test-secret-test-secret-123",
    port: 0,
    corsOrigins: ["http://localhost:8081"],
    accessTokenTtlSeconds: 900,
    refreshTokenTtlDays: 30,
    booking: DEFAULT_BOOKING_CONFIG,
    storageDir: TEST_STORAGE_DIR,
    pushProvider: "log",
  },
});
afterAll(async () => {
  await app.close();
  await db.end();
});

const preflight = (origin: string, method: string) =>
  app.inject({
    method: "OPTIONS",
    url: "/api/v1/walkers/me/availability",
    headers: { origin, "access-control-request-method": method },
  });

describe("CORS", () => {
  it("izinli kaynaktan PUT ve PATCH ön kontrolüne izin verir", async () => {
    for (const method of ["PUT", "PATCH"]) {
      const res = await preflight("http://localhost:8081", method);
      expect(res.statusCode).toBe(204);
      expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:8081");
      expect(String(res.headers["access-control-allow-methods"])).toContain(method);
    }
  });

  it("listede olmayan kaynağa izin vermez", async () => {
    const res = await preflight("https://kotu.example.com", "PUT");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
