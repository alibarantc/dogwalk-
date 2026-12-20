import { describe, expect, it } from "vitest";
import {
  isTimeOfDay,
  localDateTimeToIso,
  newIdempotencyKey,
  parseDecimal,
  parseTryToMinor,
  tomorrow,
} from "./forms.ts";

describe("form yardımcıları", () => {
  it("TL girişini kuruşa çevirir", () => {
    expect(parseTryToMinor("400")).toBe(40_000);
    expect(parseTryToMinor("400,50")).toBe(40_050);
    expect(parseTryToMinor("1.250")).toBe(125_000);
    expect(parseTryToMinor("abc")).toBeNull();
    expect(parseTryToMinor("10,555")).toBeNull();
  });

  it("virgüllü ondalıkları okur", () => {
    expect(parseDecimal("40,9817")).toBe(40.9817);
    expect(parseDecimal("-3.5")).toBe(-3.5);
    expect(parseDecimal("")).toBeNull();
  });

  it("saat biçimini doğrular", () => {
    expect(isTimeOfDay("09:30")).toBe(true);
    expect(isTimeOfDay("24:00")).toBe(true);
    expect(isTimeOfDay("24:30")).toBe(false);
    expect(isTimeOfDay("9:30")).toBe(false);
  });

  it("yerel tarih ve saatten saat dilimli ISO zaman üretir", () => {
    const iso = localDateTimeToIso("2027-01-04", "09:30");
    expect(iso).toMatch(/^2027-01-04T09:30:00[+-]\d{2}:\d{2}$/);
    expect(new Date(iso!).getHours()).toBe(9);
    expect(localDateTimeToIso("2027-02-30", "09:30")).toBeNull();
    expect(localDateTimeToIso("2027-01-04", "25:00")).toBeNull();
  });

  it("yarının tarihini verir", () => {
    expect(tomorrow(new Date(2026, 11, 31, 15))).toBe("2027-01-01");
  });

  it("tekrar gönderim anahtarı sunucunun beklediği uzunlukta ve tekildir", () => {
    const a = newIdempotencyKey();
    const b = newIdempotencyKey();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(8);
    expect(a.length).toBeLessThanOrEqual(200);
  });
});
