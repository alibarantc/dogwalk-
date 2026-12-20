# PostgreSQL veri modeli

Önerilen çekirdek ilişkiler aşağıda. Aşama 1 tabloları [0001_foundation.sql](../apps/api/migrations/0001_foundation.sql), rezervasyon tabloları [0002_scheduled_bookings.sql](../apps/api/migrations/0002_scheduled_bookings.sql) ile oluşturuldu. Çakışma kısıtları `bookings_walker_no_overlap` ve `bookings_dog_no_overlap` adlarıyla uygulandı. Migration dosyaları `apps/api/migrations` altında `NNNN_ad.sql` biçiminde sürümlenir ve `pnpm --filter @pawwalk/api migrate` ile bir kez uygulanır. Diyagramda gezdirici ataması kabul anına kadar boş kalabilir.

```mermaid
erDiagram
  USERS ||--o{ DOGS : owns
  USERS ||--o| WALKERS : applies
  WALKERS ||--o{ AVAILABILITIES : defines
  DOGS ||--o{ BOOKINGS : joins
  WALKERS o|--o{ BOOKINGS : accepts
  BOOKINGS ||--o{ INVITATIONS : creates
  WALKERS ||--o{ INVITATIONS : receives
  BOOKINGS ||--o{ EVENTS : records
  BOOKINGS ||--o{ MESSAGES : contains
  BOOKINGS ||--o{ REVIEWS : receives
  BOOKINGS ||--o{ PAYMENTS : tracks
  BOOKINGS ||--o{ CASES : opens
  WALKERS ||--o{ PAYOUTS : earns
  PAYOUTS ||--o{ PAYOUT_ITEMS : groups
  BOOKINGS ||--o{ PAYOUT_ITEMS : contributes
```

## Alanlar ve kısıtlar

- `users` kimlik bilgilerini taşır. Roller ayrı bir `user_roles` tablosunda tutulur. `dogs.owner_id` sahibine, benzersiz `walkers.user_id` başvuran hesaba bağlanır.
- `walkers` için onay durumu, saatlik ücret, hizmet yarıçapı ve GiST indeksli `geography(Point,4326)` merkezi önerilir. Adaylar kendi yarıçaplarına göre `ST_DWithin` ile filtrelenir.
- `bookings` köpek, sahip, tür, başlangıç, bitiş, durum ve fiyat dökümünü saklar. Planlı seçim ve anlık adaylar `invitations` üzerinden izlenir. Aynı rezervasyon ve aday çifti benzersizdir.
- Zamanlar `timestamptz` olarak saklanır. Haftalık takvim yerel saat dilimiyle yorumlanır. Kabul edilmiş ve süren işler için gezdirici ve köpek bazında ayrı dışlama kısıtları çakışan zaman aralıklarını engeller.
- `events` içinde rezervasyon ve olay kimliği benzersizdir. Konum, fotoğraf, su ve tuvalet kayıtları zaman sırasıyla okunur. `messages` göndereni, `reviews` yazarı ve hedefi tutar. Rezervasyon başına her yazar tek değerlendirme yapabilir.
- `payments` sağlayıcı işlem referansını, `payouts` dönemsel ödemeyi taşır. `payout_items` hakedişleri rezervasyonlara bağlar. Tutarlar kuruş cinsinden tam sayıdır.
- `cases` acil durum ve itirazları tür, sorumlu, durum ve çözüm zamanıyla izler. Hassas belgeler için yalnız özel depolama anahtarı tutulur.
