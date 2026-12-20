import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createPool } from "./db.ts";
import { expireInvitations } from "./lib/bookings.ts";
import { dispatchNotifications, ExpoPushProvider, LogPushProvider } from "./lib/notifications.ts";
import { markNoShows } from "./lib/walks.ts";

const config = loadConfig();
const db = createPool(config.databaseUrl);
const app = await buildApp({ db, config, logger: true });

const push =
  config.pushProvider === "expo"
    ? new ExpoPushProvider(process.env.EXPO_ACCESS_TOKEN)
    : new LogPushProvider(app.log);

// Arka plan işleri: süresi dolan davetler, gelmeyen gezdiriciler ve bildirim kuyruğu.
const expiryTimer = setInterval(() => {
  expireInvitations(db, app.payments, app.log, app.hub).catch((err) =>
    app.log.error(err, "Süre sonu işi başarısız"),
  );
  markNoShows(db, app.payments, config.booking, app.hub, app.log).catch((err) =>
    app.log.error(err, "Gelmedi işi başarısız"),
  );
}, 30_000);
const notifyTimer = setInterval(() => {
  dispatchNotifications(db, push, app.log).catch((err) => app.log.error(err, "Bildirim işi başarısız"));
}, 5_000);

const shutdown = async () => {
  clearInterval(expiryTimer);
  clearInterval(notifyTimer);
  await app.close();
  await db.end();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: config.port, host: "0.0.0.0" });
