import { createPool } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";
import { TEST_DATABASE_URL } from "./helpers.ts";

// Testler gerçek PostgreSQL (PostGIS ile) üzerinde çalışır. Şema her çalıştırmada sıfırdan kurulur.
export default async function setup() {
  const db = createPool(TEST_DATABASE_URL);
  try {
    await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(db);
  } finally {
    await db.end();
  }
}
