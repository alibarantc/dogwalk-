# Patiyol API

Node.js (Fastify) ve PostgreSQL/PostGIS üzerinde çalışan API. Kurulum ve kurallar için [ana README](../../README.md#baslangic).

| Komut | İşlem |
| --- | --- |
| `pnpm dev` | Değişiklikleri izleyerek sunucuyu başlatır |
| `pnpm migrate` | `migrations/` altındaki yeni dosyaları uygular |
| `pnpm seed` | Sentetik geliştirme verisini yükler |
| `pnpm grant-admin <e-posta>` | Hesaba yönetici yetkisi verir |
| `pnpm test` | Entegrasyon testlerini `TEST_DATABASE_URL` üzerinde çalıştırır |

Ortam değişkenleri için [.env.example](.env.example).
