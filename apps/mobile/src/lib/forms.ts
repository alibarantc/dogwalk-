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
