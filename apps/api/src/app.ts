import cors from "@fastify/cors";
import type { Role } from "@pawwalk/contracts";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { forbidden, HttpError, unauthorized } from "./lib/errors.ts";
import { type PaymentProvider, SimulatedPaymentProvider } from "./lib/payments.ts";
import { TokenService } from "./lib/tokens.ts";
import { adminRoutes } from "./routes/admin.ts";
import { authRoutes } from "./routes/auth.ts";
import { bookingRoutes } from "./routes/bookings.ts";
import { dogRoutes } from "./routes/dogs.ts";
import { quoteRoutes } from "./routes/quotes.ts";
import { walkerRoutes } from "./routes/walkers.ts";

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
  }
}

export async function buildApp(opts: {
  db: Db;
  config: Config;
  payments?: PaymentProvider;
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

  // Kimlik her istekte doğrulanır. Rol ve hesap durumu veritabanından okunur,
  // böylece yetkisi alınan veya kapatılan hesap anahtarın süresini beklemez.
  app.decorate("authenticate", async (req: FastifyRequest): Promise<AuthUser> => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw unauthorized();
    let sub: string;
    try {
      ({ sub } = await app.tokens.verifyAccess(header.slice(7)));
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
    return { id: row.id, roles: row.roles ?? [] };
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
    },
    { prefix: "/api/v1" },
  );

  return app;
}
