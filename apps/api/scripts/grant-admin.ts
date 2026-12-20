// Yönetici yetkisi mobil istemciden verilemez. Yalnız sunucuya erişimi olan kişi bu betikle verir.
// Kullanım: pnpm --filter @patiyol/api grant-admin kisi@example.com
import { createPool } from "../src/db.ts";

const email = process.argv[2];
const url = process.env.DATABASE_URL;
if (!email || !url) {
  console.error("Kullanım: DATABASE_URL=... grant-admin <e-posta>");
  process.exit(1);
}
const db = createPool(url);
try {
  const { rowCount } = await db.query(
    `INSERT INTO user_roles (user_id, role)
     SELECT id, 'admin' FROM users WHERE lower(email) = lower($1)
     ON CONFLICT DO NOTHING`,
    [email],
  );
  const { rows } = await db.query("SELECT 1 FROM users WHERE lower(email) = lower($1)", [email]);
  if (!rows.length) {
    console.error("Bu e-postayla kayıtlı hesap yok");
    process.exitCode = 1;
  } else {
    console.log(rowCount ? "Yönetici yetkisi verildi" : "Hesap zaten yönetici");
  }
} finally {
  await db.end();
}
