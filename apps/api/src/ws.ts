import { type WsClientMessage, WsClientMessageSchema, type WsServerMessage } from "@patiyol/contracts";
import type { FastifyInstance } from "fastify";
import type { WebSocket } from "ws";
import { withTransaction } from "./db.ts";
import { HttpError } from "./lib/errors.ts";
import type { HubListener } from "./lib/hub.ts";
import { insertEvents, insertMessage, publishEvents, publishMessage, walkAccess } from "./lib/walks.ts";

const AUTH_TIMEOUT_MS = 10_000;
const PING_INTERVAL_MS = 30_000;

/**
 * `/ws` canlı kanal. İlk ileti `auth` olmalıdır. Erişim anahtarı süresi dolunca istemci yeni
 * anahtarla tekrar `auth` gönderir. Sunucu her iletide oturumu ve rezervasyon üyeliğini yeniden denetler.
 * Konum ve mesajlar REST ile aynı kurallardan geçer: tamamlanan yürüyüşe konum yazılmaz.
 */
export async function websocketRoutes(app: FastifyInstance) {
  app.get("/ws", { websocket: true }, (socket: WebSocket) => {
    let user: { id: string; roles: string[]; expiresAt: number } | null = null;
    const subscriptions = new Set<string>();
    let alive = true;

    const send = (msg: WsServerMessage) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
    };
    const listener: HubListener = { userId: "", send };

    const dropAll = () => {
      for (const id of subscriptions) app.hub.unsubscribe(id, listener);
      subscriptions.clear();
    };

    const authTimer = setTimeout(() => {
      if (!user) socket.close(4401, "auth gerekli");
    }, AUTH_TIMEOUT_MS);

    const ping = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, PING_INTERVAL_MS);
    socket.on("pong", () => {
      alive = true;
    });

    const fail = (err: unknown, ref?: string) => {
      if (err instanceof HttpError) {
        send({ type: "error", code: err.code, message: err.message, ...(ref ? { ref } : {}) });
      } else {
        app.log.error(err, "WebSocket iletisi işlenemedi");
        send({
          type: "error",
          code: "internal",
          message: "Beklenmeyen bir hata oluştu",
          ...(ref ? { ref } : {}),
        });
      }
    };

    const handle = async (msg: WsClientMessage) => {
      if (msg.type === "auth") {
        const u = await app.userFromToken(msg.token);
        if (user && user.id !== u.id) dropAll();
        user = u;
        listener.userId = u.id;
        clearTimeout(authTimer);
        send({ type: "ready", userId: u.id });
        return;
      }
      if (!user) throw new HttpError(401, "unauthorized", "Önce auth iletisi gönderin");
      if (Date.now() >= user.expiresAt) {
        dropAll();
        user = null;
        throw new HttpError(401, "unauthorized", "Oturum süresi doldu, yeni anahtarla auth gönderin");
      }
      // Hesap kapatıldıysa veya yetkisi alındıysa sonraki iletide fark edilir.
      const active = await app.db.query("SELECT 1 FROM users WHERE id = $1 AND is_active", [user.id]);
      if (!active.rowCount) {
        dropAll();
        socket.close(4401, "hesap kapalı");
        return;
      }

      switch (msg.type) {
        case "booking.subscribe": {
          const a = await walkAccess(app.db, msg.bookingId, user.id);
          if (!a.role && !user.roles.includes("admin")) {
            throw new HttpError(403, "forbidden", "Bu rezervasyonun kanalına katılamazsınız");
          }
          app.hub.subscribe(msg.bookingId, listener);
          subscriptions.add(msg.bookingId);
          send({ type: "booking.subscribed", bookingId: msg.bookingId });
          return;
        }
        case "booking.unsubscribe":
          app.hub.unsubscribe(msg.bookingId, listener);
          subscriptions.delete(msg.bookingId);
          return;
        case "walk.location": {
          const { type: _t, bookingId, ...e } = msg;
          const userId = user.id;
          const { rows, created } = await withTransaction(app.db, (tx) =>
            insertEvents(tx, bookingId, userId, [{ ...e, type: "location" }]),
          );
          publishEvents(app.hub, bookingId, rows, created, app.signer);
          return;
        }
        case "chat.message": {
          const userId = user.id;
          const { row, created } = await withTransaction(app.db, (tx) =>
            insertMessage(tx, msg.bookingId, userId, msg),
          );
          if (created) publishMessage(app.hub, msg.bookingId, row);
          return;
        }
      }
    };

    // İletiler geldiği sırayla işlenir, böylece konumların sırası korunur.
    let queue = Promise.resolve();
    socket.on("message", (raw) => {
      alive = true;
      queue = queue.then(async () => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw.toString());
        } catch {
          return send({ type: "error", code: "bad_request", message: "Geçersiz JSON" });
        }
        const result = WsClientMessageSchema.safeParse(parsed);
        if (!result.success) {
          return send({ type: "error", code: "validation_failed", message: "Geçersiz ileti" });
        }
        const msg = result.data;
        const ref =
          msg.type === "walk.location"
            ? msg.clientEventId
            : msg.type === "chat.message"
              ? msg.clientMessageId
              : "bookingId" in msg
                ? msg.bookingId
                : undefined;
        try {
          await handle(msg);
        } catch (err) {
          fail(err, ref);
        }
      });
    });

    socket.on("close", () => {
      clearTimeout(authTimer);
      clearInterval(ping);
      dropAll();
    });
  });
}
