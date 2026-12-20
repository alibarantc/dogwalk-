export interface Config {
  databaseUrl: string;
  jwtSecret: string;
  port: number;
  corsOrigins: string[];
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL tanımlı değil");
  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error("JWT_SECRET en az 32 karakter olmalı");
  }
  return {
    databaseUrl,
    jwtSecret,
    port: Number(env.PORT ?? 3000),
    corsOrigins: (env.CORS_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    accessTokenTtlSeconds: 15 * 60,
    refreshTokenTtlDays: 30,
  };
}
