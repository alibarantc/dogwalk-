import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import type { Role } from "@patiyol/contracts";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { forbidden, HttpError, unauthorized } from "./lib/errors.ts";
import { RealtimeHub } from "./lib/hub.ts";
import { type PaymentProvider, SimulatedPaymentProvider } from "./lib/payments.ts";
import { type FileStorage, FileUrlSigner, LocalDiskStorage } from "./lib/storage.ts";
import { TokenService } from "./lib/tokens.ts";
import { adminRoutes } from "./routes/admin.ts";
import { adminCaseRoutes } from "./routes/admin-cases.ts";
import { authRoutes } from "./routes/auth.ts";
import { bookingRoutes } from "./routes/bookings.ts";
import { dogRoutes } from "./routes/dogs.ts";
import { fileRoutes } from "./routes/files.ts";
import { meRoutes } from "./routes/me.ts";
import { quoteRoutes } from "./routes/quotes.ts";
import { walkerRoutes } from "./routes/walkers.ts";
import { walkRoutes } from "./routes/walks.ts";
import { websocketRoutes } from "./ws.ts";

export interface AuthUser {
  id: string;
  roles: Role[];
}

declare module "fastify" {
  interface FastifyInstance {
    db: Db;
    config: Config;
    tokens: TokenService;
    payments: PaymentProvider;
    authenticate: (req: FastifyRequest) => Promise<AuthUser>;
    requireRole: (req: FastifyRequest, role: Role) => Promise<AuthUser>;
    /** Erişim anahtarını doğrular, hesabı ve rolleri veritabanından okur. */
    userFromToken: (token: string) => Promise<AuthUser & { expiresAt: number }>;
    hub: RealtimeHub;
    storage: FileStorage;
    signer: FileUrlSigner;
  }
}

export async function buildApp(opts: {
  db: Db;
  config: Config;
  payments?: PaymentProvider;
  storage?: FileStorage;
  hub?: RealtimeHub;
  logger?: boolean;
}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger
      ? { redact: ["req.headers.authorization", "req.body.password", "req.body.refreshToken"] }
      : false,
  });

  app.decorate("db", opts.db);
  app.decorate("config", opts.config);
  app.decorate("payments", opts.payments ?? new SimulatedPaymentProvider());
  app.decorate("tokens", new TokenService(opts.config.jwtSecret, opts.config.accessTokenTtlSeconds));
  app.decorate("hub", opts.hub ?? new RealtimeHub());
  app.decorate("storage", opts.storage ?? new LocalDiskStorage(opts.config.storageDir));
  app.decorate("signer", new FileUrlSigner(opts.config.jwtSecret));

  // Kimlik her istekte doğrulanır. Rol ve hesap durumu veritabanından okunur,
  // böylece yetkisi alınan veya kapatılan hesap anahtarın süresini beklemez.
  app.decorate("userFromToken", async (token: string) => {
    let sub: string;
    let exp: number | undefined;
    try {
      ({ sub, exp } = await app.tokens.verifyAccess(token));
    } catch {
      throw unauthorized("Oturum süresi doldu veya geçersiz");
    }
    const { rows } = await app.db.query<{ id: string; roles: Role[] | null }>(
      `SELECT u.id, array_agg(r.role) FILTER (WHERE r.role IS NOT NULL) AS roles
         FROM users u LEFT JOIN user_roles r ON r.user_id = u.id
        WHERE u.id = $1 AND u.is_active
        GROUP BY u.id`,
      [sub],
    );
    const row = rows[0];
    if (!row) throw unauthorized("Hesap bulunamadı veya kapatıldı");
    return { id: row.id, roles: row.roles ?? [], expiresAt: (exp ?? 0) * 1000 };
  });

  app.decorate("authenticate", async (req: FastifyRequest): Promise<AuthUser> => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw unauthorized();
    const { id, roles } = await app.userFromToken(header.slice(7));
    return { id, roles };
  });

  app.decorate("requireRole", async (req: FastifyRequest, role: Role) => {
    const user = await app.authenticate(req);
    if (!user.roles.includes(role)) throw forbidden();
    return user;
  });

  await app.register(cors, {
    origin: opts.config.corsOrigins.length ? opts.config.corsOrigins : false,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
  });

  await app.register(websocket, { options: { maxPayload: 64 * 1024 } });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({
        error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) },
      });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) {
      return reply.status(status).send({ error: { code: "bad_request", message: (err as Error).message } });
    }
    req.log.error(err);
    return reply.status(500).send({ error: { code: "internal", message: "Beklenmeyen bir hata oluştu" } });
  });

  app.get("/health", async () => {
    await app.db.query("SELECT 1");
    return { ok: true };
  });

  await app.register(
    async (api) => {
      await api.register(authRoutes, { prefix: "/auth" });
      await api.register(dogRoutes, { prefix: "/dogs" });
      await api.register(walkerRoutes, { prefix: "/walkers" });
      await api.register(adminRoutes, { prefix: "/admin" });
      await api.register(quoteRoutes, { prefix: "/quotes" });
      await api.register(bookingRoutes, { prefix: "/bookings" });
      await api.register(walkRoutes, { prefix: "/bookings" });
      await api.register(adminCaseRoutes, { prefix: "/admin/cases" });
      await api.register(fileRoutes, { prefix: "/files" });
      await api.register(meRoutes, { prefix: "/me" });
    },
    { prefix: "/api/v1" },
  );

  await app.register(websocketRoutes);

  return app;
}
