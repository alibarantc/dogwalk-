import type { Point, WalkEvent } from "@patiyol/contracts";

/** Canlı akış ve geçmişten gelen olayları sıra numarasına göre birleştirir, tekrarları atar. */
export function mergeEvents(current: WalkEvent[], incoming: WalkEvent[]): WalkEvent[] {
  if (!incoming.length) return current;
  const bySeq = new Map(current.map((e) => [e.seq, e]));
  for (const e of incoming) bySeq.set(e.seq, e);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

export const lastSeqOf = (events: WalkEvent[]) => events.at(-1)?.seq ?? 0;

/** Ölçüm zamanına göre sıralı rota noktaları. */
export function routePoints(events: WalkEvent[]): Array<Point & { at: string }> {
  return events
    .filter((e) => e.type === "location" && e.location)
    .map((e) => ({ ...e.location!, at: e.recordedAt }))
    .sort((a, b) => a.at.localeCompare(b.at));
}

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

/** İki nokta arası büyük daire uzaklığı (km). */
export function distanceKm(a: Point, b: Point) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function routeLengthKm(points: Point[]) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distanceKm(points[i - 1]!, points[i]!);
  return total;
}

/** Geçen süre, örneğin 1 sa 05 dk veya 12 dk. */
export function formatElapsed(fromIso: string, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(fromIso)) / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} sa ${String(m).padStart(2, "0")} dk` : `${m} dk`;
}

/** Son ölçümün ne kadar eski olduğu. Eski konum güncelmiş gibi gösterilmez. */
export function describeFreshness(recordedAtIso: string, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - Date.parse(recordedAtIso)) / 1000));
  const time = new Date(recordedAtIso).toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  if (seconds < 60) return { label: `Son ölçüm ${time}`, stale: false };
  const minutes = Math.round(seconds / 60);
  return { label: `Son ölçüm ${time} (${minutes} dk önce)`, stale: minutes >= 2 };
}

export const ACTIVITY_LABEL: Record<WalkEvent["type"], string> = {
  location: "Konum",
  water: "💧 Su içti",
  toilet: "🚽 Tuvalet",
  play: "🎾 Oyun",
  note: "📝 Not",
  photo: "📷 Fotoğraf",
};

export interface PendingEvent {
  clientEventId: string;
  type: "location" | "water" | "toilet" | "play" | "note";
  recordedAt: string;
  location?: Point;
  accuracyM?: number;
  note?: string;
}

/**
 * Gezdiricinin gönderilmemiş olayları. Bağlantı yokken birikir, gelince toplu gönderilir.
 * Aynı olay kimliği yeniden gönderilse de sunucu ikinci kez yazmaz.
 */
export class EventOutbox {
  private queue: PendingEvent[] = [];
  private flushing: Promise<void> | null = null;

  constructor(
    private readonly send: (events: PendingEvent[]) => Promise<void>,
    private readonly max = 2000,
  ) {}

  get size() {
    return this.queue.length;
  }

  push(e: PendingEvent) {
    this.queue.push(e);
    // Çok uzun kopukluklarda en eski konumlar atılır, aktiviteler korunur.
    if (this.queue.length > this.max) {
      const i = this.queue.findIndex((x) => x.type === "location");
      this.queue.splice(Math.max(i, 0), 1);
    }
  }

  /** Kuyruğu 100'lük paketlerle gönderir. Hata alınca kalanlar kuyrukta kalır. */
  flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    this.flushing = (async () => {
      try {
        while (this.queue.length) {
          const batch = this.queue.slice(0, 100);
          await this.send(batch);
          this.queue.splice(0, batch.length);
        }
      } finally {
        this.flushing = null;
      }
    })();
    return this.flushing;
  }

  /** Yürüyüş bittiyse sunucu yeni olay kabul etmez, kuyruk boşaltılır. */
  clear() {
    this.queue = [];
  }
}

export function newClientId(prefix: string, now = Date.now(), rand = Math.random) {
  return `${prefix}-${now.toString(36)}-${rand().toString(36).slice(2, 10)}`;
}
