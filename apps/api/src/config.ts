export interface Config {
  databaseUrl: string;
  jwtSecret: string;
  port: number;
  corsOrigins: string[];
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  booking: BookingConfig;
  /** Fotoğrafların saklandığı klasör (yerel disk sağlayıcısı). */
  storageDir: string;
  /** Mobil bildirim sağlayıcısı: `log` yalnız günlüğe yazar, `expo` Expo Push servisine gönderir. */
  pushProvider: "log" | "expo";
}

/** Ticari ve eşleştirme ayarları. Değerler pilot öncesinde kesinleşecek, şimdilik örnektir. */
export interface BookingConfig {
  /** Komisyon, baz puan cinsinden (1500 = %15, README'deki örnek oran). */
  commissionBps: number;
  quoteTtlMinutes: number;
  /** Planlı davetin yanıt süresi. Yürüyüş başlangıcından sonra olamaz. */
  invitationTtlMinutes: number;
  /** Planlı yürüyüşün en erken ne kadar sonrası için açılabileceği. */
  minLeadMinutes: number;
  /** Hemen Gezdir: gezdiricinin buluşma noktasına ulaşması için verilen süre. Yürüyüş bu süre sonunda başlar. */
  instantStartAfterMinutes: number;
  /** Hemen Gezdir davetlerinin yanıt süresi. */
  instantInvitationMinutes: number;
  /** Hemen Gezdir'de davet edilecek en fazla aday. */
  instantMaxCandidates: number;
  /** Çevrimiçi durumun yenilenmeden geçerli kaldığı süre. */
  presenceTtlMinutes: number;
  /** Gezdiricinin yürüyüşü planlanan başlangıçtan en çok ne kadar önce başlatabileceği. */
  startEarlyMinutes: number;
  /** Başlangıçtan bu kadar sonra teslim yoksa sahip "Gezdirici gelmedi" bildirebilir. */
  noShowGraceMinutes: number;
  /** Başlangıçtan bu kadar sonra teslim hâlâ yoksa arka plan işi rezervasyonu `NoShow` yapar. */
  autoNoShowAfterMinutes: number;
  /** Yürüyüş fotoğrafı için en büyük dosya boyutu. */
  photoMaxBytes: number;
}

export const DEFAULT_BOOKING_CONFIG: BookingConfig = {
  commissionBps: 1500,
  quoteTtlMinutes: 10,
  invitationTtlMinutes: 120,
  minLeadMinutes: 60,
  instantStartAfterMinutes: 30,
  instantInvitationMinutes: 5,
  instantMaxCandidates: 5,
  presenceTtlMinutes: 15,
  startEarlyMinutes: 30,
  noShowGraceMinutes: 15,
  autoNoShowAfterMinutes: 30,
  photoMaxBytes: 5 * 1024 * 1024,
};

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
    booking: {
      ...DEFAULT_BOOKING_CONFIG,
      ...(env.COMMISSION_BPS ? { commissionBps: Number(env.COMMISSION_BPS) } : {}),
    },
    storageDir: env.STORAGE_DIR ?? "./var/uploads",
    pushProvider: env.PUSH_PROVIDER === "expo" ? "expo" : "log",
  };
}
