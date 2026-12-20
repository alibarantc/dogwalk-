# Özellikler ve rezervasyon kuralları

Bir hesap hem sahip hem gezdirici olabilir. Gezdirici başvurusu reddedilirse sahip modu kullanılabilir. Yönetici yetkisi ayrı atanır.

- Sahip birden fazla köpek kaydedebilir. İlk sürümde her talep tek köpek içindir. Profilde yaş, kilo, davranış, sağlık ve acil veteriner notları yer alır.
- Gezdirici saatlik ücret, hizmet merkezi, yarıçap ve haftalık müsaitlik belirler. Yalnızca onaylı ve aktif profiller eşleşebilir.
- Yönetici başvuru kararlarını gerekçesiyle kaydeder, itirazları ve acil bildirimleri takip eder.

## İki talep türü

| Kural | Planlı | Hemen Gezdir |
| --- | --- | --- |
| Aday | Sahibin seçtiği uygun gezdirici | Bölge içinde çevrimiçi ve müsait gezdiriciler |
| Fiyat | Profil ücreti ve süreye göre teklif | Sahibin onayladığı fiyatı kabul eden adaylar |
| Kabul | Yalnız davet edilen kişi | İlk geçerli kabul kazanır |
| Yanıt gelmezse | Yeni saat veya profil öner | Yeniden arama veya planlama sun |

Her iki akışta da sunucu kabul anında uygunluğu tekrar kontrol eder. Süre dolunca talep kendiliğinden başka bir gezdiriciye atanmaz.

## Durum geçişleri

| Başlangıç | Olay | Sonuç |
| --- | --- | --- |
| Pending | Geçerli kabul ve provizyon doğrulaması | Accepted |
| Pending | Planlı talep reddi / süre sonu / sahip iptali | Rejected / Expired / Cancelled |
| Accepted | Teslim alma / başlangıç öncesi iptal | InProgress / Cancelled |
| Accepted | Gezdirici bekleme süresinde gelmedi | NoShow |
| InProgress | Köpeğin geri teslimi | Completed |
| InProgress | Yürüyüş gerekçeyle sonlandırıldı (köpek kaçtı, yaralandı vb.) | Interrupted |

Rezervasyon yalnız provizyon başarılı olduğunda oluşur. Anlık talepte tek adayın reddi yalnız o daveti kapatır. İtiraz ve SOS ayrı kayıtlardır. SOS açılması konum paylaşımını kesmez. `Interrupted` geçişi otomatik olarak bir olay kaydı açar. Yalnız tamamlanan rezervasyonun tarafları birbirine birer kez 1–5 puan verebilir.

Uygulamadaki örnek süreler ve Hemen Gezdir ortak ücret formülü README'de listelenir. Yanıt süreleri, `NoShow` bekleme süresi (şimdilik sahip için 15, otomatik geçiş için 30 dakika), iptal kesintileri ve anlık fiyat formülü pilot öncesinde belirlenecek.
