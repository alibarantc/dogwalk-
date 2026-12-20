import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AuthResponse, WalkerApplicationRequest } from "@patiyol/contracts";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.ts";
import { type BookingConfig, DEFAULT_BOOKING_CONFIG } from "../src/config.ts";
import { createPool, type Db } from "../src/db.ts";
import type { PaymentProvider } from "../src/lib/payments.ts";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://patiyol:patiyol@localhost:5432/patiyol_test";

/** Test fotoğrafları geçici klasöre yazılır. */
export const TEST_STORAGE_DIR = mkdtempSync(path.join(tmpdir(), "patiyol-test-"));

export interface TestContext {
  app: FastifyInstance;
  db: Db;
}

export async function createTestContext(
  payments?: PaymentProvider,
  booking: Partial<BookingConfig> = {},
): Promise<TestContext> {
  const db = createPool(TEST_DATABASE_URL);
  const app = await buildApp({
    db,
    config: {
      databaseUrl: TEST_DATABASE_URL,
      jwtSecret: "test-secret-test-secret-test-secret-123",
      port: 0,
      corsOrigins: [],
      accessTokenTtlSeconds: 900,
      refreshTokenTtlDays: 30,
      booking: { ...DEFAULT_BOOKING_CONFIG, ...booking },
      storageDir: TEST_STORAGE_DIR,
      pushProvider: "log",
    },
    ...(payments ? { payments } : {}),
  });
  return { app, db };
}

export async function resetData(db: Db) {
  await db.query(
    "TRUNCATE notifications, push_tokens, cases, messages, booking_events, files, idempotency_keys, payments, booking_transitions, invitations, bookings, quotes, walker_decisions, availabilities, walkers, dogs, refresh_tokens, user_roles, users CASCADE",
  );
}

let counter = 0;

export async function register(app: FastifyInstance, name = "Test Kullanıcı"): Promise<AuthResponse> {
  counter += 1;
  const res = await app.inject({
    method: "POST",
    url: "/api/v1/auth/register",
    payload: {
      email: `kullanici${counter}-${Date.now()}@example.com`,
      password: "cok-gizli-sifre",
      displayName: name,
    },
  });
  if (res.statusCode !== 201) throw new Error(`register ${res.statusCode}: ${res.body}`);
  return res.json();
}

export async function registerAdmin(ctx: TestContext): Promise<AuthResponse> {
  const session = await register(ctx.app, "Yönetici");
  await ctx.db.query("INSERT INTO user_roles (user_id, role) VALUES ($1, 'admin')", [session.user.id]);
  return session;
}

export const auth = (s: AuthResponse) => ({ authorization: `Bearer ${s.accessToken}` });

// Kadıköy çevresinde sentetik konumlar.
export const MODA = { lat: 40.9817, lng: 29.0253 };
export const KADIKOY_CENTER = { lat: 40.9909, lng: 29.0303 };
/** Moda'ya yaklaşık 4,5 km uzaklıkta. */
export const GOZTEPE = { lat: 40.9776, lng: 29.0786 };

export const application = (over: Partial<WalkerApplicationRequest> = {}): WalkerApplicationRequest => ({
  bio: "Beş yıldır köpek gezdiriyorum, büyük ırklarla deneyimliyim.",
  hourlyRateMinor: 40_000,
  serviceCenter: MODA,
  serviceRadiusKm: 2,
  timezone: "Europe/Istanbul",
  ...over,
});

/** Başvurur, her gün 08.00–20.00 müsaitlik tanımlar ve başvurunun kimliğini döndürür. */
export async function applyAsWalker(
  app: FastifyInstance,
  session: AuthResponse,
  over: Partial<WalkerApplicationRequest> = {},
  slots = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: "08:00", end: "20:00" })),
): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/v1/walkers/applications",
    headers: auth(session),
    payload: application(over),
  });
  if (res.statusCode !== 201) throw new Error(`apply ${res.statusCode}: ${res.body}`);
  const av = await app.inject({
    method: "PUT",
    url: "/api/v1/walkers/me/availability",
    headers: auth(session),
    payload: { slots },
  });
  if (av.statusCode !== 200) throw new Error(`availability ${av.statusCode}: ${av.body}`);
  return res.json().id;
}

export async function decide(
  app: FastifyInstance,
  admin: AuthResponse,
  walkerId: string,
  decision: "approve" | "reject" | "suspend",
  reason = "Bilgiler kontrol edildi",
) {
  return app.inject({
    method: "PATCH",
    url: `/api/v1/admin/applications/${walkerId}`,
    headers: auth(admin),
    payload: { decision, reason },
  });
}

/** 2027-01-04 bir Pazartesi. Saatler İstanbul saatidir (UTC+3). */
export const MONDAY_10_IST = "2027-01-04T10:00:00+03:00";

export async function searchNearby(
  app: FastifyInstance,
  session: AuthResponse,
  point = KADIKOY_CENTER,
  start = MONDAY_10_IST,
  durationMinutes = 45,
) {
  const res = await app.inject({
    method: "GET",
    url: "/api/v1/walkers/nearby",
    headers: auth(session),
    query: {
      lat: String(point.lat),
      lng: String(point.lng),
      start,
      durationMinutes: String(durationMinutes),
    },
  });
  return res;
}
