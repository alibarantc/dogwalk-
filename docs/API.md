# API sözleşmesi taslağı

REST yollarının ortak öneki `/api/v1`. Aşama 1'de uygulananlar: `/auth/*`, `/dogs`, `/walkers/applications`, `/walkers/me`, `/walkers/me/availability`, `/walkers/nearby` ve `/admin/applications`. Aşama 2 ve 3'te: `/walkers/me/presence`, `/quotes` (planlı ve anlık), `/bookings`, `/bookings/{id}`, `/bookings/{id}/accept`, `/reject`, `/cancel`. Aşama 4'te: `start`, `complete`, `no-show`, `interrupt`, `events`, `photos`, `messages`, `cases`, `/admin/cases`, `/files/{id}`, `/me/push-tokens` ve `/ws`. Şemalar [packages/contracts](../packages/contracts/src/index.ts) içinde. Diğer yollar taslaktır. Tarihler saat dilimi içeren ISO 8601 biçiminde, fiyatlar kuruş cinsinden iletilir. Kullanıcı kimliği oturumdan alınır.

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
| `POST /bookings/{id}/no-show`, `POST /bookings/{id}/interrupt` | Gezdirici gelmedi, gerekçeli sonlandırma |
| `GET /bookings/{id}/events?after=42`, `POST /bookings/{id}/events` | Eksik olayları oku veya konum ve aktivite ekle |
| `POST /bookings/{id}/photos?clientEventId=&recordedAt=` | Fotoğraf yükle |
| `GET /bookings/{id}/messages?after=`, `POST /bookings/{id}/messages` | Sohbet |
| `GET /bookings/{id}/cases`, `POST /bookings/{id}/cases` | Olay kayıtları ve SOS |
| `GET /admin/cases?status=`, `GET /admin/cases/{id}`, `PATCH /admin/cases/{id}` | SOS ve olay kuyruğu |
| `GET /files/{id}?exp=&sig=` | Süreli imzalı dosya bağlantısı |
| `PUT /me/push-tokens`, `DELETE /me/push-tokens` | Bildirim anahtarı |
| `POST /bookings/{id}/reviews` | Değerlendirme |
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

## Aşama 4 ayrıntıları

- `start` yalnız atanan gezdirici, `Accepted` durumunda ve planlanan başlangıçtan en çok 30 dakika önce çağırabilir. Gezdiricinin veya köpeğin süren başka yürüyüşü varsa `409` döner. `complete` ve `interrupt` yalnız `InProgress` durumunda geçerlidir.
- `no-show` yalnız sahip, başlangıçtan 15 dakika sonra çağırabilir. Provizyon kaldırılır. Başlangıçtan 30 dakika sonra arka plan işi aynı geçişi kendiliğinden yapar.
- `interrupt` gövdesi `{"reason": "dog_escaped" | "dog_injured" | "walker_emergency" | "other", "note": "..."}`. Gezdirici veya yönetici çağırır. Yanıtta açılan olay kaydının kimliği (`caseId`) döner.
- `POST /events` gövdesi `{"events": [...]}`, en çok 100 olay. Her olayda `clientEventId`, `type` (`location`, `water`, `toilet`, `play`, `note`) ve `recordedAt` bulunur. Konumda `location` zorunludur. Daha önce yazılmış olay kimliği yeniden yazılmaz, yanıtta önceki kayıt ve sıra numarası döner. `created` yeni yazılan olay sayısıdır. Yürüyüş `InProgress` değilse `409` döner (T09).
- `GET /events?after=` yanıtı `{"events": [...], "lastSeq": 42}`. Sahip, atanan gezdirici ve yönetici okuyabilir. Fotoğraf olaylarında `photo.url` 15 dakika geçerli imzalı bağlantıdır.
- `POST /photos` gövdesi ham `image/jpeg`, `image/png` veya `image/webp` dosyasıdır (en çok 5 MB). Tür dosyanın ilk baytlarından denetlenir, uymayan dosya `415` alır.
- `POST /messages` gövdesi `{"clientMessageId", "body"}`. Yanıttaki `contactInfoWarning` telefon numarası veya IBAN'a benzeyen içerikte `true` olur. Yalnız `Accepted` ve `InProgress` durumunda yazılır, geçmiş her zaman okunur.
- `POST /cases` SOS açar ve `Idempotency-Key` ister. Gövde `{"description?", "location?", "locationRecordedAt?"}`. Yalnız `Accepted` ve `InProgress` durumunda geçerlidir. Yanıtta kayıt numarası (`number`) bulunur.
- `PATCH /admin/cases/{id}` gövdesi `{"action": "acknowledge"}` veya `{"action": "resolve", "note": "..."}`. Üstlenen yönetici sorumlu olarak kaydedilir. Çözülmüş kayıt değiştirilemez.
- `PUT /me/push-tokens` gövdesi `{"token", "platform": "ios" | "android" | "web"}`. Aynı anahtar başka hesapla kaydedilirse o hesaba taşınır.

## WebSocket

`/ws` bağlantısında ilk ileti `{"type": "auth", "token": "<erişim anahtarı>"}` olmalıdır. Sunucu `ready` ile yanıt verir, 10 saniye içinde kimlik gelmezse bağlantıyı kapatır. Anahtarın süresi dolunca istemci yeni anahtarla tekrar `auth` gönderir. İstemci `booking.subscribe` ile rezervasyona katılır. Yalnız sahip, atanan gezdirici ve yönetici katılabilir. Sunucu her iletide oturumu, hesabın etkinliğini, üyeliği ve durumu denetler.

| İleti | Yön | İçerik |
| --- | --- | --- |
| `auth`, `booking.subscribe`, `booking.unsubscribe` | İstemci → sunucu | Kimlik ve kanal yönetimi |
| `walk.location` | Gezdirici → sunucu → kanal | `bookingId`, `clientEventId`, `location`, `recordedAt`. Sunucu `event.seq` ekler |
| `walk.activity` | Sunucu → kanal | Su, tuvalet, oyun, not ve fotoğraf olayları |
| `chat.message` | Katılımcı → sunucu → kanal | `clientMessageId`, `body` |
| `booking.updated` | Sunucu → kanal | `bookingId`, `status`. İstemci özeti `GET /bookings/{id}` ile yeniler |
| `error` | Sunucu → istemci | `code`, `message` ve ilgili olay veya mesaj kimliği (`ref`) |
