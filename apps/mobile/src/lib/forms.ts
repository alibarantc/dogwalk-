// Form alanlarını API isteğine çeviren saf yardımcılar. Ekranlardan bağımsız test edilir.

/** "400" veya "400,50" gibi TL girişini kuruşa çevirir. Geçersizse null. */
export function parseTryToMinor(input: string): number | null {
  const normalized = input.trim().replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

/** Ondalık ayırıcı olarak virgül veya nokta kabul eder. */
export function parseDecimal(input: string): number | null {
  const normalized = input.trim().replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  return Number(normalized);
}

/** "SS:DD" saatini doğrular. 24:00 yalnız bitiş için anlamlıdır. */
export function isTimeOfDay(input: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(input);
}

/**
 * Cihazın yerel saatine göre "YYYY-AA-GG" ve "SS:DD" girişlerinden
 * saat dilimi içeren ISO 8601 zaman damgası üretir.
 */
export function localDateTimeToIso(date: string, time: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const t = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time.trim());
  if (!d || !t) return null;
  const value = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  if (Number.isNaN(value.getTime()) || value.getDate() !== Number(d[3])) return null;
  const offsetMin = -value.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d[1]}-${d[2]}-${d[3]}T${t[1]}:${t[2]}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** Yarının tarihini "YYYY-AA-GG" olarak verir. Arama formunun varsayılanı. */
export function tomorrow(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const formatTry = (minor: number) =>
  `${(minor / 100).toLocaleString("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} TL`;

/** Sunucudan gelen alan hatalarını tek satırlık mesaja çevirir. */
export function describeFields(fields: Record<string, string> | undefined, labels: Record<string, string>) {
  if (!fields) return null;
  return Object.entries(fields)
    .map(([k, v]) => `${labels[k] ?? k}: ${v}`)
    .join("\n");
}

/** Tekrar gönderim anahtarı. Güvenlik değil yalnız tekillik amaçlıdır. */
export function newIdempotencyKey(now = Date.now(), rand = Math.random): string {
  const part = () =>
    Math.floor(rand() * 0x100000000)
      .toString(16)
      .padStart(8, "0");
  return `pw-${now.toString(36)}-${part()}${part()}${part()}`;
}

export const BOOKING_STATUS_LABEL: Record<string, string> = {
  Pending: "Yanıt bekleniyor",
  Accepted: "Kabul edildi",
  Rejected: "Reddedildi",
  Expired: "Süresi doldu",
  Cancelled: "İptal edildi",
  NoShow: "Gezdirici gelmedi",
  InProgress: "Yürüyüşte",
  Completed: "Tamamlandı",
  Interrupted: "Yarıda kesildi",
};

/** "4 Oca Pzt 10:00–10:45" biçiminde cihazın yerel saatiyle aralık. */
export function formatRange(startIso: string, endIso: string): string {
  const s = new Date(startIso);
  const e = new Date(endIso);
  const day = s.toLocaleDateString("tr-TR", { day: "numeric", month: "short", weekday: "short" });
  const t = (d: Date) => d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  return `${day} ${t(s)}–${t(e)}`;
}
