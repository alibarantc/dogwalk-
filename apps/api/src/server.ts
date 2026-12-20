import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createPool } from "./db.ts";
import { expireInvitations } from "./lib/bookings.ts";

const config = loadConfig();
const db = createPool(config.databaseUrl);
const app = await buildApp({ db, config, logger: true });

// Süresi dolan davetleri kapatan arka plan işi.
const expiryTimer = setInterval(() => {
  expireInvitations(db, app.payments, app.log).catch((err) => app.log.error(err, "Süre sonu işi başarısız"));
}, 30_000);

const shutdown = async () => {
  clearInterval(expiryTimer);
  await app.close();
  await db.end();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: config.port, host: "0.0.0.0" });
