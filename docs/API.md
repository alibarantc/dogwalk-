# API sözleşmesi taslağı

REST yollarının ortak öneki `/api/v1`. Aşama 1'de uygulananlar: `/auth/*`, `/dogs`, `/walkers/applications`, `/walkers/me`, `/walkers/me/availability`, `/walkers/nearby` ve `/admin/applications`. Aşama 2 ve 3'te: `/walkers/me/presence`, `/quotes` (planlı ve anlık), `/bookings`, `/bookings/{id}`, `/bookings/{id}/accept`, `/reject`, `/cancel`. Şemalar [packages/contracts](../packages/contracts/src/index.ts) içinde. Diğer yollar taslaktır. Tarihler saat dilimi içeren ISO 8601 biçiminde, fiyatlar kuruş cinsinden iletilir. Kullanıcı kimliği oturumdan alınır.

| Yöntem ve yol | Amaç |
| --- | --- |
| `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh` | Kayıt, oturum ve yenileme |
| `GET /dogs`, `POST /dogs`, `GET /dogs/{id}` | Sahibin köpekleri |
| `POST /walkers/applications`, `GET /walkers/me`, `PUT /walkers/me/availability` | Başvuru, profil durumu ve takvim |
| `GET /admin/applications?status=`, `GET /admin/applications/{id}` | Başvurular ve karar geçmişi |
| `PATCH /admin/applications/{id}` | Gerekçeli onay, ret veya askı |
| `GET /walkers/nearby` | Bölge, başlangıç ve süreye göre uygun profiller |
| `POST /quotes`, `POST /bookings` | Fiyat teklifi al ve onaylanan teklifle talep aç |
| `GET /bookings?role=owner\|walker`, `GET /bookings/{id}` | Yetkiye göre filtrelenmiş rezervasyon listesi ve özeti |
| `POST /bookings/{id}/accept`, `POST /bookings/{id}/reject` | Davete yanıt |
| `POST /bookings/{id}/cancel` | İptal gerekçesini kaydet |
| `POST /bookings/{id}/start`, `POST /bookings/{id}/complete` | Teslim alma ve geri verme |
| `GET /bookings/{id}/events?after=42`, `POST /bookings/{id}/events` | Eksik olayları oku veya aktivite ekle |
| `POST /bookings/{id}/cases`, `POST /bookings/{id}/reviews` | SOS, itiraz veya değerlendirme |
| `GET /walkers/me/earnings` | Hakediş dökümü |
| `POST /payments/iyzico/webhook` | Sağlayıcı bildirimini doğrula ve işle |

## Aşama 1 ayrıntıları

- Hata yanıtı her zaman `{"error": {"code", "message", "fields?"}}` biçimindedir. Alan hataları `422` ile `fields` içinde döner.
- `Authorization: Bearer <erişim anahtarı>` başlığı gerekir. Erişim anahtarı 15 dakika, yenileme anahtarı 30 gün geçerlidir ve tek kullanımlıktır.
- `GET /walkers/nearby?lat=&lng=&start=&durationMinutes=` — `start` saat dilimi içeren ISO 8601, süre 15–240 dakika. Yanıtta gezdiricinin merkezi yer almaz, `approxDistanceKm` 0,5 km'ye yuvarlanır.
- `PATCH /admin/applications/{id}` gövdesi `{"decision": "approve" | "reject" | "suspend", "reason": "..."}`. Geçersiz durum geçişi `409` döner.

## Örnek rezervasyon

`POST /api/v1/bookings` isteğinde istemci benzersiz bir `Idempotency-Key` gönderir. Teklif kimliği sunucuda sahibine, konuma, süreye ve fiyata bağlıdır.

```json
{
  "mode": "scheduled",
  "dogId": "dog_12",
  "quoteId": "quote_84",
  "paymentMethodId": "pm_test_ok"
}
```

Başarıda `201` ile rezervasyon özeti ve `Pending` döner. Teklif seçilen gezdiriciyi, saati ve buluşma noktasını içerir. Aşama 5'e kadar ödeme simüle edilir (`pm_test_ok`, `pm_test_declined`). Anahtarsız istek `422`, aynı anahtarın farklı içerikle kullanımı `422` alır. Görüntüleyen rolü (`owner`, `walker`, `candidate`) yanıtta `viewerRole` olarak döner. Aday `meetingAddress` ve `meetingPoint` alanlarını `null` olarak, yalnız `approxArea` ile görür. Aynı anahtar ve içerikle tekrar gönderim aynı sonucu verir. Provizyon alınamazsa `402` döner ve rezervasyon oluşmaz. Kapanmış talebe veya provizyonu geçersizleşmiş talebe kabul isteği `409`, yetkisiz erişim `403` döndürür.

## WebSocket

`/ws` bağlantısında istemci `booking.subscribe` ile rezervasyona katılır. Sunucu her olayda üyeliği ve durumu kontrol eder. `walk.location` yalnız aktif yürüyüşün gezdiricisinden gelir. Olayda rezervasyon kimliği, olay kimliği, koordinat ve ölçüm zamanı bulunur. Sunucu sıra numarası ekler. `chat.message` iki tarafın mesajlarını, `booking.updated` durum değişikliklerini taşır.
