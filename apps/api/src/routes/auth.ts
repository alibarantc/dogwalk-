import {
  type AuthResponse,
  LoginRequestSchema,
  RefreshRequestSchema,
  RegisterRequestSchema,
  type Role,
} from "@pawwalk/contracts";
import type { FastifyInstance } from "fastify";
import { type Tx, withTransaction } from "../db.ts";
import { conflict, parse, unauthorized } from "../lib/errors.ts";
import { hashPassword, verifyPassword } from "../lib/passwords.ts";
import { hashRefreshToken, newRefreshToken } from "../lib/tokens.ts";

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  roles: Role[] | null;
}

// Kullanıcı yoksa da aynı süre harcansın diye karşılaştırılan sabit özet.
const DUMMY_HASH =
  "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

export async function authRoutes(app: FastifyInstance) {
  async function issueSession(tx: Tx, user: UserRow): Promise<AuthResponse> {
    const access = await app.tokens.signAccess({ sub: user.id });
    const refresh = newRefreshToken();
    await tx.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + make_interval(days => $3))`,
      [user.id, refresh.hash, app.config.refreshTokenTtlDays],
    );
    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        roles: user.roles ?? [],
      },
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: refresh.token,
    };
  }

  const loadUser = async (tx: Tx, userId: string) => {
    const { rows } = await tx.query<UserRow>(
      `SELECT u.id, u.email, u.display_name,
              array_agg(r.role ORDER BY r.role) FILTER (WHERE r.role IS NOT NULL) AS roles
         FROM users u LEFT JOIN user_roles r ON r.user_id = u.id
        WHERE u.id = $1 AND u.is_active
        GROUP BY u.id`,
      [userId],
    );
    return rows[0];
  };

  app.post("/register", async (req, reply) => {
    const body = parse(RegisterRequestSchema, req.body);
    const passwordHash = await hashPassword(body.password);
    const session = await withTransaction(app.db, async (tx) => {
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, display_name)
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [body.email.toLowerCase(), passwordHash, body.displayName],
      );
      const id = inserted.rows[0]?.id;
      if (!id) throw conflict("Bu e-posta adresiyle kayıtlı bir hesap var");
      // Her hesap köpek sahibi olarak başlar. Gezdirici modu başvuruyla açılır.
      await tx.query("INSERT INTO user_roles (user_id, role) VALUES ($1, 'owner')", [id]);
      const user = await loadUser(tx, id);
      if (!user) throw new Error("Yeni kullanıcı okunamadı");
      return issueSession(tx, user);
    });
    return reply.status(201).send(session);
  });

  app.post("/login", async (req) => {
    const body = parse(LoginRequestSchema, req.body);
    const { rows } = await app.db.query<{ id: string; password_hash: string }>(
      "SELECT id, password_hash FROM users WHERE lower(email) = lower($1) AND is_active",
      [body.email],
    );
    const row = rows[0];
    const ok = await verifyPassword(body.password, row?.password_hash ?? DUMMY_HASH);
    if (!row || !ok) throw unauthorized("E-posta veya şifre hatalı");
    return withTransaction(app.db, async (tx) => {
      const user = await loadUser(tx, row.id);
      if (!user) throw unauthorized("E-posta veya şifre hatalı");
      return issueSession(tx, user);
    });
  });

  // Yenileme anahtarı tek kullanımlıktır. Kullanılmış bir anahtar tekrar gelirse
  // çalınmış olabileceği varsayılır ve kullanıcının tüm yenileme anahtarları kapatılır.
  app.post("/refresh", async (req) => {
    const body = parse(RefreshRequestSchema, req.body);
    const hash = hashRefreshToken(body.refreshToken);
    const result = await withTransaction(app.db, async (tx) => {
      const { rows } = await tx.query<{
        id: string;
        user_id: string;
        revoked_at: Date | null;
        expired: boolean;
      }>(
        `SELECT id, user_id, revoked_at, expires_at <= now() AS expired
           FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
        [hash],
      );
      const token = rows[0];
      if (!token) return { error: "invalid" as const };
      if (token.revoked_at) {
        await tx.query(
          "UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
          [token.user_id],
        );
        return { error: "reused" as const };
      }
      if (token.expired) return { error: "invalid" as const };
      await tx.query("UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1", [token.id]);
      const user = await loadUser(tx, token.user_id);
      if (!user) return { error: "invalid" as const };
      return { session: await issueSession(tx, user) };
    });
    if (!("session" in result)) throw unauthorized("Oturum yenilenemedi, tekrar giriş yapın");
    return result.session;
  });
}
