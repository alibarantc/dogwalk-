import { createPool } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL tanımlı değil");
const db = createPool(url);
try {
  const applied = await migrate(db);
  console.log(applied.length ? `Uygulandı: ${applied.join(", ")}` : "Veritabanı güncel");
} finally {
  await db.end();
}
