import type { WsServerMessage } from "@patiyol/contracts";

export interface RealtimeOptions {
  /** API adresi, örneğin http://localhost:3000. */
  baseUrl: string;
  bookingId: string;
  getToken: () => string | null;
  /** Anahtarın süresi dolunca yenilenmiş anahtarı döndürür. */
  refreshToken: () => Promise<string | null>;
  onMessage: (msg: WsServerMessage) => void;
  /** Her (yeniden) bağlanmada çağrılır. İstemci kaçırdığı olayları REST ile ister. */
  onReady: () => void;
  onStatus?: (connected: boolean) => void;
}

/**
 * Rezervasyon kanalına WebSocket bağlantısı. Kopunca artan aralıkla yeniden bağlanır,
 * yeniden kimlik doğrular ve kanala tekrar katılır.
 */
export class BookingChannel {
  private ws: WebSocket | null = null;
  private closed = false;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly o: RealtimeOptions) {}

  start() {
    this.closed = false;
    this.connect();
  }

  stop() {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
    this.ws = null;
  }

  /** Bağlıysa iletiyi gönderir. Bağlı değilse false döner, çağıran REST'e düşer. */
  send(msg: object) {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  private connect() {
    const token = this.o.getToken();
    if (!token) return;
    const ws = new WebSocket(`${this.o.baseUrl.replace(/^http/, "ws")}/ws`);
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: "auth", token }));
    ws.onmessage = (e) => {
      let msg: WsServerMessage;
      try {
        msg = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (msg.type === "ready") {
        this.attempt = 0;
        ws.send(JSON.stringify({ type: "booking.subscribe", bookingId: this.o.bookingId }));
        return;
      }
      if (msg.type === "booking.subscribed") {
        this.o.onStatus?.(true);
        this.o.onReady();
        return;
      }
      if (msg.type === "error" && msg.code === "unauthorized") {
        void this.o.refreshToken().then((t) => {
          if (t && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "auth", token: t }));
        });
        return;
      }
      this.o.onMessage(msg);
    };
    ws.onclose = () => {
      this.o.onStatus?.(false);
      if (this.closed) return;
      const delay = Math.min(30_000, 1000 * 2 ** this.attempt++);
      this.timer = setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => ws.close();
  }
}
