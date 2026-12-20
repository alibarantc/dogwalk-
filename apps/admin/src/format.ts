import type { WalkerStatus } from "@pawwalk/contracts";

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
