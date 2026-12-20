import type { WalkEvent } from "@patiyol/contracts";
import { describe, expect, it } from "vitest";
import {
  describeFreshness,
  EventOutbox,
  formatElapsed,
  mergeEvents,
  type PendingEvent,
  routeLengthKm,
  routePoints,
} from "./walk.ts";

const ev = (
  seq: number,
  at: string,
  lat = 40.99,
  lng = 29.03,
  type: WalkEvent["type"] = "location",
): WalkEvent => ({
  seq,
  clientEventId: `c-${seq}-xxxx`,
  type,
  recordedAt: at,
  location: type === "location" ? { lat, lng } : null,
  accuracyM: null,
  note: null,
  photo: null,
});

describe("mergeEvents", () => {
  it("canlı akış ve geçmişteki ortak olayları tekilleştirir, sıra numarasına göre dizer", () => {
    const live = [ev(43, "2027-01-04T07:01:00Z"), ev(45, "2027-01-04T07:03:00Z")];
    const history = [ev(43, "2027-01-04T07:01:00Z"), ev(44, "2027-01-04T07:02:00Z")];
    expect(mergeEvents(live, history).map((e) => e.seq)).toEqual([43, 44, 45]);
  });
});

describe("rota", () => {
  it("rotayı ölçüm zamanına göre çizer ve uzunluğu hesaplar", () => {
    const events = [
      ev(2, "2027-01-04T07:02:00Z", 40.991, 29.03),
      ev(1, "2027-01-04T07:01:00Z", 40.99, 29.03),
      ev(3, "2027-01-04T07:03:00Z", 0, 0, "water"),
    ];
    const points = routePoints(events);
    expect(points.map((p) => p.lat)).toEqual([40.99, 40.991]);
    expect(routeLengthKm(points)).toBeCloseTo(0.111, 2);
  });
});

describe("süre ve tazelik", () => {
  const now = Date.parse("2027-01-04T08:10:30Z");
  it("geçen süreyi biçimler", () => {
    expect(formatElapsed("2027-01-04T08:00:00Z", now)).toBe("10 dk");
    expect(formatElapsed("2027-01-04T07:05:00Z", now)).toBe("1 sa 05 dk");
  });
  it("eski ölçümü eski olarak işaretler", () => {
    expect(describeFreshness("2027-01-04T08:10:10Z", now).stale).toBe(false);
    const old = describeFreshness("2027-01-04T08:05:00Z", now);
    expect(old.stale).toBe(true);
    expect(old.label).toContain("dk önce");
  });
});

describe("EventOutbox", () => {
  const pending = (i: number): PendingEvent => ({
    clientEventId: `loc-${i}-xxxx`,
    type: "location",
    recordedAt: new Date(i * 1000).toISOString(),
    location: { lat: 40.99, lng: 29.03 },
  });

  it("bağlantı yokken olayları tutar, gelince paketler halinde gönderir", async () => {
    let online = false;
    const sent: string[][] = [];
    const box = new EventOutbox(async (batch) => {
      if (!online) throw new Error("çevrimdışı");
      sent.push(batch.map((b) => b.clientEventId));
    });
    for (let i = 0; i < 150; i++) box.push(pending(i));
    await expect(box.flush()).rejects.toThrow();
    expect(box.size).toBe(150);
    online = true;
    await box.flush();
    expect(sent.map((b) => b.length)).toEqual([100, 50]);
    expect(box.size).toBe(0);
  });

  it("sınır aşılınca en eski konumu atar, aktiviteyi korur", () => {
    const box = new EventOutbox(async () => {}, 3);
    box.push({ clientEventId: "water-1-xxxx", type: "water", recordedAt: new Date(0).toISOString() });
    box.push(pending(1));
    box.push(pending(2));
    box.push(pending(3));
    expect(box.size).toBe(3);
  });
});
