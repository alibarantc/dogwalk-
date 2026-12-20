import { createHash, randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";

/** Erişim anahtarı yalnız kullanıcı kimliğini taşır. Rol ve hesap durumu her istekte veritabanından okunur. */
export interface AccessClaims {
  sub: string;
  /** Son geçerlilik, saniye cinsinden Unix zamanı. */
  exp?: number;
}

export class TokenService {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    private readonly ttlSeconds: number,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  async signAccess(claims: AccessClaims): Promise<{ token: string; expiresAt: Date }> {
    const expiresAt = new Date(Date.now() + this.ttlSeconds * 1000);
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(claims.sub)
      .setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .setIssuer("patiyol")
      .setAudience("patiyol-api")
      .sign(this.key);
    return { token, expiresAt };
  }

  async verifyAccess(token: string): Promise<AccessClaims> {
    const { payload } = await jwtVerify(token, this.key, {
      issuer: "patiyol",
      audience: "patiyol-api",
      algorithms: ["HS256"],
    });
    if (typeof payload.sub !== "string") throw new Error("sub eksik");
    return { sub: payload.sub, ...(payload.exp ? { exp: payload.exp } : {}) };
  }
}

/** Yenileme anahtarları rastgele üretilir, veritabanında yalnız özeti saklanır. */
export function newRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
