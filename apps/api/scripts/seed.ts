// Yerel geliştirme için sentetik veri. Tüm hesaplar ve konumlar örnektir.
// Şifre her hesap için: pawwalk-demo-123
import { createPool, withTransaction } from "../src/db.ts";
import { hashPassword } from "../src/lib/passwords.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL tanımlı değil");
const db = createPool(url);
const password = await hashPassword("pawwalk-demo-123");

// Kadıköy çevresinde örnek merkezler.
const walkers = [
  {
    email: "ece@example.com",
    name: "Ece (örnek)",
    lat: 40.9876,
    lng: 29.0285,
    rate: 40_000,
    radius: 3,
    status: "approved",
  },
  {
    email: "mert@example.com",
    name: "Mert (örnek)",
    lat: 40.9785,
    lng: 29.0571,
    rate: 35_000,
    radius: 2,
    status: "approved",
  },
  {
    email: "selin@example.com",
    name: "Selin (örnek)",
    lat: 40.991,
    lng: 29.036,
    rate: 45_000,
    radius: 4,
    status: "pending",
  },
];

try {
  await withTransaction(db, async (tx) => {
    const upsertUser = async (email: string, name: string) => {
      const { rows } = await tx.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, display_name) VALUES ($1, $2, $3)
         ON CONFLICT (lower(email)) DO UPDATE SET display_name = EXCLUDED.display_name
         RETURNING id`,
        [email, password, name],
      );
      const id = rows[0]!.id;
      await tx.query("INSERT INTO user_roles (user_id, role) VALUES ($1, 'owner') ON CONFLICT DO NOTHING", [
        id,
      ]);
      return id;
    };

    const adminId = await upsertUser("admin@example.com", "Operasyon (örnek)");
    await tx.query("INSERT INTO user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT DO NOTHING", [
      adminId,
    ]);

    const ownerId = await upsertUser("deniz@example.com", "Deniz (örnek)");
    await tx.query(
      `INSERT INTO dogs (owner_id, name, breed, energy_level, walking_notes)
       SELECT $1, 'Zeytin', 'Melez', 'medium', 'Yüksek sesten ürker'
        WHERE NOT EXISTS (SELECT 1 FROM dogs WHERE owner_id = $1 AND name = 'Zeytin')`,
      [ownerId],
    );

    for (const w of walkers) {
      const userId = await upsertUser(w.email, w.name);
      const { rows } = await tx.query<{ id: string }>(
        `INSERT INTO walkers (user_id, status, bio, hourly_rate_minor, service_center, service_radius_km)
         VALUES ($1, $2, 'Örnek gezdirici profili. Sakin ve enerjik köpeklerle deneyimli.', $3,
                 ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography, $6)
         ON CONFLICT (user_id) DO UPDATE SET status = EXCLUDED.status
         RETURNING id`,
        [userId, w.status, w.rate, w.lng, w.lat, w.radius],
      );
      const walkerId = rows[0]!.id;
      await tx.query("DELETE FROM availabilities WHERE walker_id = $1", [walkerId]);
      for (let day = 1; day <= 7; day++) {
        await tx.query(
          "INSERT INTO availabilities (walker_id, weekday, start_time, end_time) VALUES ($1, $2, '08:00', '20:00')",
          [walkerId, day],
        );
      }
    }
  });
  console.log("Örnek veri yüklendi. Şifre: pawwalk-demo-123");
} finally {
  await db.end();
}
