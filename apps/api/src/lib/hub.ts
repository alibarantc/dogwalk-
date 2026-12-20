import type { BookingStatus, WsServerMessage } from "@patiyol/contracts";

export interface HubListener {
  userId: string;
  send: (msg: WsServerMessage) => void;
}

/**
 * Rezervasyon kanallarının bellek içi yayın merkezi. Abonelik yetkisi WebSocket katmanında
 * denetlenir. Tek sunucu süreci için yeterlidir. Birden fazla süreçte PostgreSQL LISTEN/NOTIFY
 * veya bir mesaj kuyruğu ile değiştirilecek.
 */
export class RealtimeHub {
  private channels = new Map<string, Set<HubListener>>();

  subscribe(bookingId: string, listener: HubListener) {
    let set = this.channels.get(bookingId);
    if (!set) {
      set = new Set();
      this.channels.set(bookingId, set);
    }
    set.add(listener);
  }

  unsubscribe(bookingId: string, listener: HubListener) {
    const set = this.channels.get(bookingId);
    if (!set) return;
    set.delete(listener);
    if (!set.size) this.channels.delete(bookingId);
  }

  /** Kanalı kapatır, örneğin yürüyüş bittiğinde ya da bir katılımcının erişimi kalktığında. */
  drop(bookingId: string, userId?: string) {
    const set = this.channels.get(bookingId);
    if (!set) return;
    for (const l of set) if (!userId || l.userId === userId) set.delete(l);
    if (!set.size) this.channels.delete(bookingId);
  }

  publish(bookingId: string, msg: WsServerMessage) {
    for (const l of this.channels.get(bookingId) ?? []) {
      try {
        l.send(msg);
      } catch {
        // Kopmuş bağlantı kendi kapanış olayında temizlenir.
      }
    }
  }

  bookingUpdated(bookingId: string, status: BookingStatus) {
    this.publish(bookingId, { type: "booking.updated", bookingId, status });
  }

  subscriberCount(bookingId: string) {
    return this.channels.get(bookingId)?.size ?? 0;
  }
}
