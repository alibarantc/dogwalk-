import type { WalkerStatus } from "@patiyol/contracts";

export const STATUS_LABEL: Record<WalkerStatus, string> = {
  pending: "Onay bekliyor",
  approved: "Onaylı",
  rejected: "Reddedildi",
  suspended: "Askıda",
};

const WEEKDAYS = ["", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
export const weekdayLabel = (d: number) => WEEKDAYS[d] ?? String(d);

export const formatTry = (minor: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(minor / 100);

export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

export const CASE_KIND_LABEL = { sos: "SOS", incident: "Olay kaydı" } as const;
export const CASE_STATUS_LABEL = { open: "Açık", acknowledged: "Üstlenildi", resolved: "Çözüldü" } as const;
export const REPORTER_LABEL = {
  owner: "Sahip",
  walker: "Gezdirici",
  admin: "Yönetici",
  system: "Sistem",
} as const;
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

/** Konumun ne kadar eski olduğu. Eski konum güncelmiş gibi gösterilmez. */
export function locationAge(iso: string, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  return minutes < 1 ? "az önce" : `${minutes} dk önce`;
}
