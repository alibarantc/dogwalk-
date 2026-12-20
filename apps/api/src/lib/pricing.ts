/**
 * Teklif hesabı. Tutarlar kuruş cinsinden tam sayıdır.
 * Yuvarlama kuralı pilot öncesinde kesinleşecek; şimdilik en yakın kuruşa yuvarlanır.
 */
export function priceWalk(hourlyRateMinor: number, durationMinutes: number, commissionBps: number) {
  const amountMinor = Math.round((hourlyRateMinor * durationMinutes) / 60);
  const commissionMinor = Math.round((amountMinor * commissionBps) / 10_000);
  return { amountMinor, commissionMinor, walkerAmountMinor: amountMinor - commissionMinor };
}
