/**
 * Teklif hesabı. Tutarlar kuruş cinsinden tam sayıdır.
 * Yuvarlama kuralı pilot öncesinde kesinleşecek; şimdilik en yakın kuruşa yuvarlanır.
 */
export function priceWalk(hourlyRateMinor: number, durationMinutes: number, commissionBps: number) {
  const amountMinor = Math.round((hourlyRateMinor * durationMinutes) / 60);
  const commissionMinor = Math.round((amountMinor * commissionBps) / 10_000);
  return { amountMinor, commissionMinor, walkerAmountMinor: amountMinor - commissionMinor };
}

/**
 * Hemen Gezdir ortak saatlik ücreti: en yakın adayların ücretlerinin üst medyanı, tam liraya yukarı yuvarlanır.
 * Davetler yalnız ücreti bu değerin altında veya eşit olan adaylara gider. Formül pilot öncesinde kesinleşecek.
 */
export function instantHourlyRate(candidateRatesMinor: number[]): number {
  const sorted = [...candidateRatesMinor].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (median === undefined) throw new Error("Aday yok");
  return Math.ceil(median / 100) * 100;
}
