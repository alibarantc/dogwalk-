# 🐾 Patiyol · Köpek gezdirme pazaryeri

Patiyol, köpek sahiplerinin yakınlarındaki onaylı gezdiricilerle yürüyüş planlayabileceği bir mobil pazaryeri projesidir. Sahip, belirli bir gezdiriciden randevu alabilir veya **Hemen Gezdir** ile o anda müsait kişilere ulaşabilir. Her iki yol da teslim alma, canlı takip, geri teslim ve değerlendirme adımlarında birleşir.

> **Durum — Aşama 4 tamamlandı.** Hesaplar, köpek profilleri, gezdirici başvurusu ve yönetici kararı, yakındaki gezdirici araması, planlı rezervasyon ve Hemen Gezdir (teklif, simüle provizyon, kabul, ret, iptal, süre sonu) çalışıyor. Yürüyüş akışı da çalışıyor: başlatma, teslim, gelmedi, sonlandırma, canlı konum ve aktiviteler, fotoğraf, sohbet, SOS, bildirimler, mobil yürüyüş ekranı ve paneldeki SOS kuyruğu. Harita görünümü, arka planda konum ve gerçek ödeme entegrasyonu henüz geliştirilmedi. Mobil uygulama henüz gerçek iOS ve Android cihazlarda denenmedi. Aşağıdaki akışlar, aksi belirtilmedikçe ilk sürümün hedeflerini anlatır. Güncel durum için [Geliştirmeye başlangıç](#baslangic) bölümüne bakın.

[İlk geliştirme adımı](#baslangic) · [Yol haritası](#plan) · [Açık kararlar](#kararlar) · [Teknik belgeler](#belgeler)

## İçindekiler

| Ürün | Teknik tasarım | Teslim ve operasyon |
| --- | --- | --- |
| [01 · Kapsam ve iş modeli](#kapsam) | [06 · Sistem mimarisi](#mimari) | [11 · Yönetim paneli](#yonetim) |
| [02 · Roller ve ekranlar](#roller) | [07 · Veri modeli](#veri) | [12 · İlk geliştirme adımı](#baslangic) |
| [03 · Eşleştirme](#eslesme) | [08 · REST sözleşmesi](#api) | [13 · Test senaryoları](#test) |
| [04 · Rezervasyon yaşam döngüsü](#durum) | [09 · Canlı takip ve sohbet](#canli) | [14 · Yol haritası](#plan) |
| [05 · Ödeme ve hakediş](#odeme) | [10 · Gizlilik ve erişim](#gizlilik) | [15 · Pilot ve açık kararlar](#kararlar) |

<a id="kapsam"></a>

## 01 · Kapsam ve iş modeli

İlk sürümün hedefi, bir köpeğin yürüyüş talebinden sahibine geri teslimine kadar tüm süreci iki tarafın da takip edebilmesidir. Bir hesap birden fazla köpek kaydedebilir. İlk sürümde her rezervasyon bir köpek ve bir gezdiriciyi kapsar.

| Konu | Gelişmiş MVP | Sonraki sürümler |
| --- | --- | --- |
| Hizmet | Tek seferlik planlı ve anlık yürüyüş | Tekrarlanan haftalık programlar, birden fazla köpek |
| Güven | Başvuru inceleme, profil onayı, yürüyüş sonrası yorum | Rozetler ve deneyim seviyeleri |
| Takip | GPS, süre, fotoğraf, aktivite, sohbet ve SOS | Geçmiş yürüyüşlerden eğilimler |
| Gelir | Tamamlanan yürüyüş başına komisyon | Premium üyelik ve açıkça etiketlenmiş ücretli öne çıkarma |
| Operasyon | Web panelinden başvuru, itiraz ve ödeme takibi | Pilot verileriyle belirlenecek otomasyonlar |

### Örnek bir yürüyüş

Deniz, köpeği Zeytin için yarın saat 09.00'da 45 dakikalık bir yürüyüş planlar. Zeytin'in yüksek sesten ürktüğünü profiline ekler. Bölgesinde hizmet veren Ece'nin takvimini ve saatlik ücretini inceler. Uygulama bu ücrete göre toplam tutarı hesaplar, Deniz tutarı onaylayıp Ece'ye talep gönderir.

Deniz talebi gönderdiğinde ödeme tutarı kartında provizyona alınır. Ece, talepte yaklaşık bölgeyi, süreyi, yürüyüşle ilgili notları ve tahmini kazancını görür. Ece kabul edince teslim adresi açılır. Ece, Zeytin'i teslim aldığında yürüyüşü başlatır. Deniz, rotayı ve su molasını uygulamadan izler. Geri teslimden sonra konum paylaşımı durur, yürüyüş özeti açılır ve ödeme durumu ayrıca gösterilir.

Aynı gün acil ihtiyaç doğarsa Deniz **Hemen Gezdir** seçeneğini kullanabilir. Bu akışta tek bir profilden yanıt beklemek yerine aynı koşulları kabul edebilecek yakın gezdiricilere davet gider.

<a id="roller"></a>

## 02 · Roller ve ekranlar

Mobil uygulama iOS ve Android'de tek hesapla çalışacak. Mod değişimi, kullanıcının hangi ekranları gördüğünü belirler. Her işlem için sunucu ayrıca yetki ve kayıt ilişkisini denetler.

| Rol | Ana ekran | Yapabildiği işlemler | Sınır |
| --- | --- | --- | --- |
| Köpek sahibi | Köpeklerim, Planla, Hemen Gezdir | Profil oluşturma, fiyat onayı, takip, değerlendirme | Yalnız kendi köpekleri adına talep açar |
| Gezdirici | Müsaitlik, Talepler, Kazançlar | Bölge, takvim ve ücret yönetimi, davet yanıtı, aktivite paylaşımı | Onaysız profil aramada görünmez |
| Yönetici | Başvurular, SOS, İtirazlar, Ödemeler | Başvuru kararı, olay takibi, ödeme incelemesi | Yetkisi ayrı atanır ve kritik işlemleri kaydedilir |

### Köpek profili

- **Temel bilgiler** — Ad, fotoğraf, yaş veya doğum tarihi, cins ve kilo.
- **Yürüyüş tercihleri** — Enerji seviyesi, tasma alışkanlığı, diğer hayvanlarla iletişim ve kaçınılacak durumlar.
- **Bakım bilgileri** — Yürüyüşü etkileyen sağlık notları, özel ihtiyaçlar ve acil durumda aranacak kişi veya veteriner.
- **Paylaşım sınırı** — Aday kabul kararında gerekli bilgileri görür. Özel iletişim bilgileri genel profil listesine girmez.

### Gezdirici başvurusu

1. Kullanıcı gezdirici modunda deneyimini, hizmet alanını, saatlik ücretini ve haftalık takvimini tanımlar.
2. Başvuru incelemeye gönderilir. Gerekli belge türleri pilot öncesinde kesinleştirilecek.
3. Yönetici gerekçeli onay veya ret verir. Ret alan kullanıcı eksik bilgileri düzelterek tekrar başvurabilir.
4. Onaylı profil, arama için değerlendirilebilir. Ücretli iş kabul edebilmek için gezdiricinin ödeme sağlayıcısında alt üye işyeri kaydının tamamlanmış olması gerekir (bkz. [Gezdiricinin ödeme kaydı](#odeme-kaydi)).
5. Profil askıya alınırsa yeni davetler durur. Devam eden rezervasyonlar operasyon ekibinin incelemesine açılır.

[Ekranlar ve alternatif durumlar →](docs/UI-UX.md)

<a id="eslesme"></a>

## 03 · Eşleştirme

| Adım | Planlı yürüyüş | Hemen Gezdir |
| --- | --- | --- |
| Sahip seçimi | Tarih, saat, süre ve gezdirici | Buluşma bölgesi ve süre |
| Adaylar | Seçilen zaman aralığında uygun profiller | Şu anda çevrimiçi ve uygun profiller |
| Fiyat | Seçilen profilin teklifi | Sahibin onayladığı ortak teklif |
| Yanıt | Seçilen kişi kabul eder veya reddeder | İlk geçerli kabul atamayı kazanır |
| Ret | Talep kapanır, başka profil seçilebilir | Yalnız ilgili davet kapanır |
| Süre sonu | Yeni saat veya profil önerilir | Tekrar arama veya planlama sunulur |

### Uygunluk nasıl hesaplanacak?

1. Aktif ve onaylı gezdiriciler seçilir. Askıdaki profiller ile sahibin kendi gezdirici profili elenir.
2. Buluşma noktasının her gezdiricinin hizmet yarıçapında olup olmadığı kontrol edilir. Adaylara yaklaşık bölge gösterilir.
3. Talebin **tamamı** müsaitlik aralığına sığmalıdır. Örneğin 10.00'da işi biten bir gezdirici, 09.30'da başlayan 45 dakikalık talep için uygun değildir.
4. Aynı köpek veya gezdirici için çakışan kabul edilmiş işler elenir. Anlık taleplerde çevrimiçi olma şartı da aranır.
5. Sonuçlar gösterildikten sonra takvim değişebilir. Bu nedenle kabul sırasında aynı kontroller yeniden çalıştırılır.

**Önerilen sıralama** önce uygunluk filtresi, ardından mesafe, değerlendirme sayısı ve puandır. Yeni profillerin görünürlüğü ve ölçütlerin ağırlıkları pilot verileriyle değerlendirilecek.

### İki gezdirici aynı anda kabul ederse

Sunucu rezervasyonu bir veritabanı işlemi içinde kilitler. Talep hâlâ açıksa daveti, ödeme koşulunu ve takvimi doğrular. Atamayı kaydeder ve diğer davetleri kapatır. İkinci istek güncel durumu görür ve `409 Conflict` alır. Kaybeden adayın ekranından talep kaldırılır. Aynı rezervasyon için ikinci tahsilat başlatılmaz.

<a id="durum"></a>

## 04 · Rezervasyon yaşam döngüsü

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Accepted : Kabul ve provizyon doğrulaması
    Pending --> Rejected : Planlı talep reddi
    Pending --> Expired : Yanıt süresi doldu
    Pending --> Cancelled : Sahip vazgeçti
    Accepted --> Cancelled : Başlamadan iptal
    Accepted --> NoShow : Gezdirici bekleme süresinde gelmedi
    Accepted --> InProgress : Köpek teslim alındı
    InProgress --> Completed : Köpek geri verildi
    InProgress --> Interrupted : Yürüyüş yarıda kesildi
```

| Durum | Kullanıcıya gösterilen bilgi | Sunucunun sorumluluğu |
| --- | --- | --- |
| `Pending` | Yanıt bekleniyor | Teklifi sakla, davetleri ve süre sonunu izle |
| `Accepted` | Gezdirici ve buluşma bilgileri | Takvimi ayır, adres erişimini sınırla |
| `InProgress` | Geçen süre, son konum ve aktiviteler | Başlangıç zamanını kaydet, canlı olayları kabul et |
| `Completed` | Özet, değerlendirme ve ödeme durumu | Takibi kapat, hakedişi hesapla |
| `Rejected` | Alternatif gezdiriciler | Planlı daveti kapat |
| `Expired` | Yeniden arama seçenekleri | Geç gelen kabulleri reddet |
| `Cancelled` | İptal gerekçesi ve varsa iade durumu | Takvimi serbest bırak, ödeme işlemini izle |
| `NoShow` | Gezdiricinin gelmediği, tam iade ve yeniden arama seçeneği | Provizyonu kaldır veya iade et, gezdirici kaydına işle, takvimi serbest bırak |
| `Interrupted` | Kesilme nedeni, son konum ve açılan olay kaydı | Takibi kapat, hakedişi incelemeye al, operasyon kaydı aç |

**İstisnalar**

- Gezdirici gecikirse taraflar sohbetten iletişim kurabilir. Teslim gerçekleşmeden yürüyüş başlamaz.
- Planlanan başlangıçtan sonra bekleme süresi dolduğunda gezdirici hâlâ teslim almadıysa sahip "Gezdirici gelmedi" bildirebilir. Sahip bildirmezse arka plan işi rezervasyonu kendiliğinden `NoShow` durumuna alır. Bekleme süresi pilot öncesinde belirlenecek.
- Köpek kaçarsa, yaralanırsa ya da yürüyüş başka bir nedenle sürdürülemezse gezdirici veya operasyon görevlisi yürüyüşü gerekçeyle sonlandırır. Rezervasyon `Interrupted` durumuna geçer, konum yayını durur ve otomatik olarak bir olay kaydı açılır. Ödeme ve hakediş kararı bu kayıt üzerinden verilir.
- Planlanan süre dolduğunda köpek henüz teslim edilmediyse sayaç uyarı verir. Sistem yürüyüşü otomatik tamamlamaz.
- Devam eden yürüyüşte sorun çıkarsa ayrı bir olay kaydı açılır. SOS tek başına takibi durdurmaz. Yürüyüş ancak açıkça sonlandırılırsa `Interrupted` olur.
- Tamamlanan yürüyüşe itiraz edilebilir. Yürüyüş geçmişi korunur, ilgili hakediş incelemeye alınır.
- Her taraf tamamlanan bir yürüyüş için karşı tarafa bir kez 1–5 puan verebilir. İptal edilmiş işler puanlamaya kapalıdır.

[İş kurallarının kısa başvuru belgesi →](docs/FEATURES.md)

<a id="odeme"></a>

## 05 · Ödeme ve hakediş

Türkiye pilotu için hedef entegrasyon **iyzico Pazaryeri**. Tahsilat zamanı, provizyon, iade ve aktarım koşulları sağlayıcıyla doğrulanacak. Buradaki hesaplar ürün tasarımını örnekler.

### Tekliften ödemeye

1. Sunucu köpek, süre, bölge ve talep türüne bağlı bir teklif oluşturur. Sahip toplam tutarı ve iptal koşullarını görür.
2. Onaylanan ücret, para birimi ve komisyon oranı rezervasyona kaydedilir. Gezdiricinin sonraki fiyat değişikliği eski teklifi etkilemez.
3. **Provizyon talep anında alınır.** Sahip teklifi onaylayıp talebi gönderdiğinde (`POST /bookings`) tutar kartta bloke edilir. Provizyon başarısız olursa rezervasyon oluşturulmaz ve sahip ödeme ekranında kalır. Sağlayıcı yanıtı gecikirse talep gezdiricilere gönderilmez, işlem beklemede kalır.
4. Gezdiriciye yalnız provizyonu başarılı talepler gider. Böylece Hemen Gezdir'de kabul anında sahibin uygulamada olması gerekmez. Kabulde sunucu provizyonun hâlâ geçerli olduğunu doğrular. Geçerli değilse kabul `409` ile reddedilir, talep kapanır ve sahibe yeniden ödeme sunulur.
5. Talep reddedilir, süresi dolar, iptal edilir veya `NoShow` olursa provizyon kaldırılır. Tahsilat yalnız `Completed` sonrasında kesinleşir. `Interrupted` durumundaki tutar olay kaydının sonucuna göre işlenir.
6. Geri teslimle hakediş hesaplanır. Açık itiraz varsa dağıtım incelemeye alınır.
7. Sağlayıcı sonucu doğrulanınca gezdiricinin kazanç ekranı güncellenir. Kazanılan, bekleyen ve ödenen tutarlar ayrı gösterilir.

Provizyonun geçerlilik süresi planlı yürüyüşlerde önemlidir. Birkaç gün sonrası için açılan taleplerde provizyonun yürüyüşe kadar geçerli kalıp kalmayacağı ve gerekirse yenilenmesi iyzico ile doğrulanacak.

<a id="odeme-kaydi"></a>

### Gezdiricinin ödeme kaydı

iyzico Pazaryeri modelinde her gezdirici bir **alt üye işyeri** olarak tanımlanır. Hakediş aktarımı bu kayıt olmadan yapılamaz.

- Bireysel gezdirici için ad soyad, T.C. kimlik numarası, iletişim bilgileri, adres ve kendi adına kayıtlı IBAN gerekir. Şahıs şirketi veya şirket olarak çalışan gezdiriciden ayrıca vergi dairesi ve vergi numarası istenir.
- Gezdiricinin elde ettiği gelirin vergilendirilmesi kendi sorumluluğundadır. Platform, kazanç dökümünü ve dönemsel özetleri sağlar. Platformun komisyon gelirine kesilecek fatura ayrıca planlanır.
- Kimlik ve IBAN bilgileri sağlayıcıya iletilir, Patiyol sunucusunda yalnız sağlayıcı referansı ve gerekli son haneler saklanır.
- Gerekli alanlar ve bireysel alt üye işyeri koşulları sağlayıcıyla doğrulanacak.

### 45 dakikalık örnek hesap

Saatlik ücretin süreyle orantılı olduğu ve ek kesinti bulunmadığı varsayılmıştır. **%15 örnek orandır.** Pilot komisyonu henüz seçilmedi.

| Kalem | Hesap | Tutar |
| --- | --- | ---: |
| Saatlik ücret | Profil fiyatı | 400 TL |
| Sahibin ödeyeceği tutar | 400 × 45 / 60 | 300 TL |
| Platform komisyonu | 300 × %15 | 45 TL |
| Gezdirici payı | 300 − 45 | 255 TL |

Tutarlar kuruş cinsinden tam sayı olarak saklanır. Örnekte 30.000 kuruş, 4.500 kuruş komisyon ve 25.500 kuruş gezdirici payına ayrılır.

### İptal ve ödeme hataları

| Olay | Beklenen davranış |
| --- | --- |
| Davet reddedildi veya süresi doldu | Ödeme aşamasına göre provizyon kaldırma veya iade sürecini izle |
| Sahip kabulden sonra iptal etmek istiyor | Onaydan önce tahmini iade ve kesintiyi göster |
| Gezdirici iptal etti | Sahibe yeniden arama sun, yeni rezervasyon için ayrıca onay al |
| Sağlayıcı yanıtı gelmedi | Mevcut referansı sorgula, sonucu bilmeden yeniden çekim yapma |
| Aynı bildirim tekrar geldi | Benzersiz olay kimliğiyle önceki sonucu kullan |
| İade başarısız oldu | Operasyon kaydı aç, sahibin ekranında iade bekliyor göster |

[Ödeme ve hakediş tasarımı →](docs/PAYMENTS.md)

<a id="mimari"></a>

## 06 · Sistem mimarisi

**Kararlaştırılan temel** React Native, Node.js ve PostgreSQL. İlk sürüm için tek Node.js servisi, coğrafi sorgularda PostGIS ve canlı iletişimde WebSocket öneriliyor. Bu yapı, rezervasyon ile takvim değişikliklerinin aynı veritabanı işlemi içinde yapılmasına imkân verir.

```mermaid
flowchart TD
    M["React Native · iOS ve Android"] -->|REST ve WebSocket| A["Node.js API"]
    W["Web yönetim paneli"] -->|REST| A
    A --> D["PostgreSQL ve PostGIS"]
    A --> F["Özel dosya deposu"]
    A --> P["iyzico Pazaryeri"]
    P -->|Ödeme bildirimi| A
    D --> J["Arka plan işleri"]
    J --> N["Mobil bildirimler"]
```

### Modül sınırları

| Modül | Sorumluluk | Kritik kural |
| --- | --- | --- |
| Kimlik | Kayıt, oturum yenileme, roller | Mobil istemci yönetici yetkisi veremez |
| Profil | Köpekler, başvurular, belge erişimi | Arama yanıtı özel belge içermez |
| Arama | Mesafe, müsaitlik ve fiyat teklifi | Teklif sahibine ve seçilen koşullara bağlıdır |
| Rezervasyon | Davetler, süre sonu ve geçişler | Bir talebe en fazla bir gezdirici atanır |
| Takip | Konum, aktivite, fotoğraf ve sohbet | Her olayda katılımcı ve durum kontrolü yapılır |
| Finans | Ödeme, iade, komisyon, hakediş | Aynı işlem iki kez muhasebeleştirilmez |
| Operasyon | SOS, itiraz, başvuru ve denetim | Kararı veren kişi ve gerekçe kaydedilir |

**Arka plan işleri** yanıt süresi dolan davetleri kapatır, bekleyen bildirimleri yollar ve sonucu belirsiz ödeme işlemlerini sorgular. Önerilen tasarımda rezervasyon değişikliği ve bildirim işi birlikte kaydedilir. Ağ çağrıları veritabanı kilidi bırakıldıktan sonra yapılır. Bildirim ulaşmasa bile kullanıcı uygulamayı açtığında güncel durumu API'den alır.

[Mimari ve modül yerleşimi →](docs/ARCHITECTURE.md)

<a id="veri"></a>

## 07 · Veri modeli

Aşağıdaki diyagram temel ilişkileri gösterir. Aşama 1 tabloları [0001_foundation.sql](apps/api/migrations/0001_foundation.sql), Aşama 2 tabloları (`quotes`, `bookings`, `invitations`, `booking_transitions`, `payments`, `idempotency_keys`) [0002_scheduled_bookings.sql](apps/api/migrations/0002_scheduled_bookings.sql) ile oluşturuldu. Hemen Gezdir için [0003_instant_walks.sql](apps/api/migrations/0003_instant_walks.sql) gezdiriciye çevrimiçi durum ekler ve anlık teklifte gezdiriciyi boş bırakır. Aşama 4 tabloları (`booking_events`, `messages`, `files`, `cases`, `notifications`, `push_tokens`) [0004_walks.sql](apps/api/migrations/0004_walks.sql) ile oluşturuldu. Değerlendirme ve hakediş tabloları hâlâ öneridir.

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

| Tablo grubu | Önemli alanlar | Veri bütünlüğü |
| --- | --- | --- |
| `users`, `user_roles` | Hesap, rol, etkinlik durumu | Aynı hesap ve rol çifti tekil |
| `dogs`, `walkers` | Sahip, bakım notları, ücret, merkez, yarıçap, onay | Hesap başına en fazla bir gezdirici profili |
| `availabilities` | Gün, başlangıç, bitiş, saat dilimi | Başlangıç ve bitiş sırası denetlenir |
| `bookings` | Köpek, sahip, tür, atanan kişi, zaman aralığı, ücret | Atama öncesi gezdirici alanı boş olabilir |
| `invitations` | Rezervasyon, aday, yanıt, son geçerlilik zamanı | Rezervasyon ve aday çifti tekil |
| `booking_events`, `messages` | Olay kimliği, sıra, gönderen, zaman | Tekrar gönderilen olay ikinci kez yazılmaz |
| `reviews`, `cases` | Yazar, puan, olay türü, sorumlu, çözüm | Rezervasyon ve değerlendirme yazarı çifti tekil |
| `payments`, `payouts`, `payout_items` | Dış referans, tutar, dönem, durum | Her hakediş kalemi ilgili rezervasyona kadar izlenebilir |

### Üç önemli veri kuralı

- **Konum** — Önerilen PostGIS tasarımında hizmet merkezi `geography(Point,4326)` olarak tutulur. `ST_DWithin` sorgusunda kilometre cinsinden hizmet yarıçapı metreye çevrilir. GiST indeksi konumsal aramayı destekler.
- **Zaman** — Gerçekleşen işler ve planlanan başlangıçlar `timestamptz` olarak saklanır. Haftalık müsaitlik yerel saat dilimiyle yorumlanır. Zaman aralıklarında başlangıç dahil, bitiş hariç tutulur.
- **Çakışma** — Kabul edilmiş ve devam eden işler için köpek ve gezdirici bazında ayrı PostgreSQL dışlama kısıtları önerilir. Geciken aktif teslim, planlanan bitiş geçmiş olsa bile yeni yürüyüşün başlamasını engeller.

[Veri modeli başvuru belgesi →](docs/DATABASE.md)

<a id="api"></a>

## 08 · REST sözleşmesi

Ortak yol `/api/v1`. Kimlik, köpek, başvuru, yönetici kararı ve arama uç noktaları Aşama 1'de, teklif ve rezervasyon uç noktaları (`/quotes`, `/bookings`, `/bookings/{id}`, `accept`, `reject`, `cancel`) Aşama 2'de, yürüyüş uç noktaları (başlatma, teslim, gelmedi, sonlandırma, olaylar, fotoğraf, sohbet, olay kayıtları, bildirim anahtarı) Aşama 4'te uygulandı. Değerlendirme, kazanç ve ödeme bildirimi taslaktır. Kullanıcı kimliği doğrulanmış oturumdan, teklif tutarı sunucudaki kayıttan alınır.

| Yöntem | Yol | İşlem |
| --- | --- | --- |
| POST | `/auth/register`, `/auth/login`, `/auth/refresh` | Hesap oluştur, oturum aç veya yenile |
| GET / POST | `/dogs` | Köpekleri listele veya yeni profil ekle |
| GET | `/dogs/{id}` | Köpek profilini getir (yalnız sahibi) |
| POST | `/walkers/applications` | Gezdirici başvurusu yap veya reddedilen başvuruyu yeniden gönder |
| GET | `/walkers/me` | Kendi gezdirici profilini, durumunu ve son karar gerekçesini getir |
| PUT | `/walkers/me/availability` | Takvimi güncelle |
| PUT | `/walkers/me/presence` | Hemen Gezdir için çevrimiçi ol veya çık |
| GET | `/admin/applications?status=`, `/admin/applications/{id}` | Başvuruları ve karar geçmişini listele |
| PATCH | `/admin/applications/{id}` | Başvuruya gerekçeli karar ver (`approve`, `reject`, `suspend`) |
| GET | `/walkers/nearby` | Konum, başlangıç ve süreye göre ara |
| POST | `/quotes` | Geçerlilik süresi olan planlı veya anlık teklif al |
| POST | `/bookings` | Teklifi onaylayarak talep oluştur |
| GET | `/bookings?role=owner\|walker`, `/bookings/{id}` | Rezervasyonları listele, rol ve duruma göre özeti getir |
| POST | `/bookings/{id}/accept`, `/bookings/{id}/reject` | Daveti yanıtla |
| POST | `/bookings/{id}/cancel` | İptal gerekçesini kaydet |
| POST | `/bookings/{id}/start`, `/bookings/{id}/complete` | Teslim alma ve teslim etme |
| POST | `/bookings/{id}/no-show`, `/bookings/{id}/interrupt` | Gezdirici gelmedi bildirimi, yürüyüşü gerekçeyle sonlandırma |
| GET / POST | `/bookings/{id}/events?after=` | Geçmişi sıra numarasından itibaren oku veya konum ve aktivite ekle |
| POST | `/bookings/{id}/photos` | Yürüyüş fotoğrafı yükle (ham görsel gövdesi) |
| GET / POST | `/bookings/{id}/messages?after=` | Rezervasyon sohbeti |
| GET / POST | `/bookings/{id}/cases` | Olay kayıtlarını gör veya SOS aç |
| GET / PATCH | `/admin/cases`, `/admin/cases/{id}` | SOS ve olay kuyruğu, üstlenme ve çözüm |
| GET | `/files/{id}?exp=&sig=` | Süreli imzalı bağlantıyla özel dosya |
| PUT / DELETE | `/me/push-tokens` | Cihazın bildirim anahtarını kaydet veya sil |
| POST | `/bookings/{id}/reviews` | Değerlendirme yap |
| GET | `/walkers/me/earnings` | Kazanç ve aktarım durumlarını listele |
| POST | `/payments/iyzico/webhook` | Ödeme bildirimini doğrula ve işle |

### Örnek istek ve yanıt

Sahip önceden aldığı teklifi onayladığında uygulama `POST /api/v1/bookings` çağrısı yapar. `Idempotency-Key` başlığı zorunludur ve aynı işlemin tekrarlarında aynı anahtar gönderilir. Örnekteki kimlikler temsilidir.

```json
{
  "mode": "scheduled",
  "dogId": "dog_12",
  "quoteId": "quote_84",
  "paymentMethodId": "pm_test_ok"
}
```

Başarılı yanıt · `201 Created` (kısaltılmış)

```json
{
  "id": "booking_27",
  "status": "Pending",
  "mode": "scheduled",
  "viewerRole": "owner",
  "walker": { "id": "walker_5", "displayName": "Ece" },
  "price": { "amountMinor": 30000, "currency": "TRY" },
  "walkerAmountMinor": 25500,
  "payment": { "status": "authorized" }
}
```

Planlı rezervasyonda teklif seçilen gezdiriciyi, zaman aralığını ve buluşma noktasını içerir. Sunucu teklifin bu kullanıcıya ve köpeğe ait olduğunu doğrular. Aşama 5'e kadar ödeme simüle edilir: `pm_test_ok` provizyonu başarılı sayar, `pm_test_declined` kart reddini (`402`) canlandırır. Hemen Gezdir'de (`mode: "instant"`) teklif `walkerId` ve `start` almaz: başlangıcı sunucu belirler, davet yakındaki çevrimiçi adaylara gider.

| Yanıt | Örnek neden | İstemci davranışı |
| --- | --- | --- |
| `401` | Oturum süresi doldu | Oturumu yenile veya giriş ekranına yönlendir |
| `402` | Talep oluşturulurken provizyon alınamadı | Ödeme ekranında kal, başka kart öner |
| `403` | Başkasının rezervasyonuna erişim | Özel içeriği gösterme |
| `409` | Davet kapandı veya saat doldu | Güncel durumu al ve alternatif sun |
| `422` | Geçersiz süre veya eksik alan | Hatalı alanı işaretle |

Bağlantı yanıt gelmeden kesilirse aynı anahtar ve içerikle yeniden deneme önceki sonucu döndürmelidir. Farklı içerikle aynı anahtarın kullanımı reddedilmelidir.

[API sözleşmesi →](docs/API.md)

<a id="canli"></a>

## 09 · Canlı takip ve sohbet

Gezdirici köpeği teslim aldığında yürüyüşü başlatır. Mobil istemci gerekli konum iznini kontrol eder. Sahip haritada rotayı, **son ölçüm zamanını** ve geçen süreyi görür.

| WebSocket olayı | Yön | Kullanım |
| --- | --- | --- |
| `booking.subscribe` | İstemci → sunucu | Rezervasyon kanalına yetkili katılım |
| `walk.location` | Gezdirici → sunucu → sahip | Ölçüm zamanı ve koordinat |
| `chat.message` | Katılımcı → sunucu → diğer katılımcı | Rezervasyona bağlı sohbet |
| `booking.updated` | Sunucu → katılımcılar | Kabul, iptal, başlangıç ve teslim değişiklikleri |

WebSocket `/ws` adresindedir. Bağlantıdan sonraki ilk ileti erişim anahtarını taşıyan `auth` iletisidir. Anahtar adreste gönderilmez, böylece sunucu günlüklerine düşmez. Kanala yalnız sahip, atanan gezdirici ve yönetici katılabilir. Sunucu her iletide oturumu ve rezervasyon durumunu yeniden denetler, konum ve mesajlar REST ile aynı kurallardan geçer. Aktivitelerin yayını `walk.activity` olayıyla yapılır. İlk sürümde kanallar tek sunucu sürecinin belleğinde tutulur. Birden fazla sunucuya geçildiğinde PostgreSQL LISTEN/NOTIFY veya bir mesaj kuyruğu eklenecek.

### Bağlantı koptuğunda

1. Sahip en son 42 numaralı olayı gördüyse haritada o ölçümün zamanı kalır. Eski konum güncelmiş gibi gösterilmez.
2. Bağlantı geri geldiğinde istemci yeniden yetkilendirilir ve `GET /api/v1/bookings/booking_27/events?after=42` ile eksikleri ister.
3. Canlı akış ile geçmişte ortak bulunan olaylar kimliklerine göre birleştirilir. Rota ölçüm zamanı dikkate alınarak çizilir.
4. Rezervasyon tamamlanmışsa istemci özet ekranını açar. Yeni GPS yayını başlatmaz.

Gezdirici su, tuvalet, oyun, not ve fotoğraf ekleyebilir. Bunlar zaman çizelgesinde gösterilir. GPS örnekleme sıklığı, pil tüketimi ve arka plan davranışı gerçek cihaz testlerinde belirlenecek.

<a id="gizlilik"></a>

## 10 · Gizlilik ve erişim

| Veri | Davet aşaması | Kabul ve yürüyüş | Teslim veya iptal sonrası |
| --- | --- | --- | --- |
| Buluşma yeri | Adaya yaklaşık bölge | Atanan gezdiriciye kesin adres | Gezdiricinin adres erişimi kapanır |
| Canlı GPS | Kapalı | Yalnız yürüyüş başladıktan sonra açık | Yayın durur |
| Bakım bilgileri | Karar için gerekli özet | Atanan kişiye yürüyüş notları | Yeni erişim sınırlandırılır |
| Belgeler | Yalnız başvuran ve yetkili inceleyici | Diğer kullanıcılara kapalı | Saklama politikasına göre işlem yapılır |

- Özel dosyalar için süreli erişim önerilir. Herkese açık profil yanıtlarına kimlik belgesi bağlantısı eklenmez.
- Mobil bildirimler açık adres, sağlık notu ve belge içeriği taşımaz. Sohbet için telefon numarası paylaşımı gerekmez.
- Kullanıcı arayüzünde bir düğmenin gizlenmesi yeterli değildir. API ve WebSocket ilgili kayıt için yetkiyi ayrı ayrı denetler.
- Testler sentetik hesaplar ve örnek konumlarla yürütülür. Ham kart bilgileri, erişim anahtarları ve özel belgeler depoya veya uygulama günlüklerine yazılmaz.

### KVKK uyumu

Patiyol, 6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında veri sorumlusu olacaktır. Canlı konum, ev adresi, kimlik belgeleri, IBAN ve sohbetler kişisel veridir. Yayından önce aşağıdakiler tamamlanmalıdır.

| Konu | Yapılacak iş |
| --- | --- |
| Aydınlatma metni | Kayıt ekranında hangi verinin hangi amaçla, ne kadar süre işlendiği ve kimlere aktarıldığı gösterilir |
| Açık rıza | Konum izni ve pazarlama iletileri gibi hizmetin zorunlu parçası olmayan işlemler için ayrı ve geri alınabilir rıza alınır |
| VERBİS | Kayıt yükümlülüğü değerlendirilir, gerekiyorsa pilot öncesinde kayıt yapılır |
| Yurt dışına aktarım | Bulut, harita, bildirim ve dosya sağlayıcılarının sunucu konumu belirlenir. Veri yurt dışına çıkıyorsa kanunun aktarım şartları karşılanır |
| Saklama ve imha | Rota, sohbet, belge ve fotoğraflar için saklama süreleri ve imha süreci kişisel veri saklama ve imha politikasında yazılır |
| İlgili kişi başvuruları | Kullanıcının verisine erişim, düzeltme ve silme talepleri için uygulama içi yol ve yanıt süreci tanımlanır |
| Veri ihlali | İhlal durumunda Kurul'a ve ilgili kişilere bildirim süreci ve sorumlusu belirlenir |

Köpeğe ait sağlık notları kişisel veri değildir. Ancak bu notlar sahibin iletişim bilgileriyle birlikte tutulduğu için aynı erişim kurallarına tabidir. Metinler ve süreçler yayından önce hukuki danışmanla gözden geçirilecek.

[Gizlilik kontrolleri ve kabul testleri →](docs/SECURITY.md)

<a id="yonetim"></a>

## 11 · Yönetim paneli ve acil durumlar

Yönetim paneli mobil rollerden ayrı bir web uygulaması olarak geliştiriliyor (React, Vite). Aşama 1 ile başvuru kuyruğu çalışıyor. SOS ve olay kuyruğu Aşama 4'te eklendi: liste 15 saniyede bir yenilenir, açık kayıt sayısı üst barda görünür, yönetici kaydı üstlenir, çözüm notuyla kapatır ve gerekirse yürüyüşü sonlandırır. İtiraz ve ödeme kuyrukları Aşama 5'te gelecek. Açık SOS bildirimleri öncelikli gösterilir. Her kaydın bir sorumlusu, son işlem zamanı ve çözüm notu bulunur.

| İş kuyruğu | İncelenen bilgi | Beklenen sonuç |
| --- | --- | --- |
| Gezdirici başvurusu | Profil, hizmet alanı, gerekli belgeler | Gerekçeli onay veya düzeltme talebi |
| SOS | Rezervasyon, bildiren kişi, son bilinen konum ve zamanı | Sorumlu atama, iletişim kaydı ve sonuç |
| İtiraz | İlgili teslim zamanları, aktivite ve ödeme geçmişi | Karar, taraflara bildirim ve varsa iade takibi |
| Ödeme sorunu | Sağlayıcı referansı ve son doğrulanmış durum | İşlem sonucunu doğrulama veya takip kaydı |

### SOS akışı

1. Aktif yürüyüş ekranından her iki taraf da SOS kaydı açabilir. Ekranda kayıtlı acil kişi ve yakın veteriner seçenekleri yer alır.
2. Konum izni yoksa kullanıcı elle bölge seçebilir. Konum eskiyse ölçüm zamanı açıkça gösterilir.
3. Sunucu kaydı doğruladığında uygulama kayıt numarasını gösterir. Operasyon görevlisinin kaydı üstlenmesi ayrı bir durumdur.
4. Bağlantı yoksa kullanıcıya bildirimin iletilmediği belirtilir. Yeniden deneme ve acil kişiyi arama seçenekleri sunulur.

<a id="baslangic"></a>

## 12 · Geliştirmeye başlangıç

### Bugün depoda ne var?

| Yol | İçerik | Durum |
| --- | --- | --- |
| [apps/api](apps/api) | Node.js API (Fastify), WebSocket, sürümlü SQL migration dosyaları, entegrasyon testleri | Aşama 1–4 uç noktaları çalışıyor |
| [packages/contracts](packages/contracts) | API istek ve yanıt şemaları (zod), istemcilerle paylaşılır | Aşama 1–4 şemaları ve WebSocket iletileri |
| [apps/admin](apps/admin) | Web yönetim paneli (React, Vite) | Başvuru kuyruğu ile SOS ve olay kuyruğu çalışıyor |
| [apps/mobile](apps/mobile) | React Native uygulaması (Expo SDK 58) | Oturum, köpek profili, başvuru, takvim, arama, rezervasyon, Hemen Gezdir ve yürüyüş ekranları |
| [docs/](docs/) | Sekiz konuya ayrılmış kısa başvuru belgeleri | — |
| [AGENTS.md](AGENTS.md) | Kod, test ve dokümantasyon değişiklikleri için kurallar | — |

### Yerel kurulum

Gerekenler: Node.js 22.18 veya üzeri ([.nvmrc](.nvmrc)), pnpm 10 ve PostGIS eklentili PostgreSQL 16. Veritabanı için Docker kullanılabilir.

```bash
git clone https://github.com/alibarantc/dogwalk-.git
cd dogwalk-
pnpm install
docker compose up -d db          # PostgreSQL 16 + PostGIS, test veritabanı da oluşturulur

cp apps/api/.env.example apps/api/.env
export $(grep -v '^#' apps/api/.env | xargs)
pnpm --filter @patiyol/api migrate
pnpm --filter @patiyol/api seed  # sentetik hesaplar, şifre: patiyol-demo-123
pnpm --filter @patiyol/api dev   # http://localhost:3000
pnpm --filter @patiyol/admin dev # yönetim paneli: http://localhost:5173
```

Mobil uygulama için [Expo Go](https://expo.dev/go) veya bir emülatör gerekir. Telefon API'ye bilgisayarın yerel ağ adresiyle ulaşır:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 pnpm --filter @patiyol/mobile start
```

Android emülatöründe adres `http://10.0.2.2:3000`, iOS simülatöründe `http://localhost:3000` olur.

Panel geliştirmede `/api` isteklerini `http://localhost:3000` adresine yönlendirir. Örnek veride yönetici hesabı `admin@example.com` adresidir.

Yönetici yetkisi uygulamadan verilemez. Kayıtlı bir hesaba sunucu tarafında verilir:

```bash
pnpm --filter @patiyol/api grant-admin kisi@example.com
```

Kontroller:

```bash
pnpm lint        # Biome
pnpm typecheck   # TypeScript
pnpm test        # API: gerçek PostgreSQL üzerinde entegrasyon testleri, panel ve mobil: birim testleri
pnpm --filter @patiyol/mobile bundle:check  # Android JavaScript paketini derler
```

Testler `TEST_DATABASE_URL` ile gösterilen veritabanının şemasını her çalıştırmada sıfırlar. Varsayılan `postgres://patiyol:patiyol@localhost:5432/patiyol_test` adresidir. Aynı kontroller her PR'da [GitHub Actions](.github/workflows/ci.yml) ile çalışır.

### Aşama 1 ilerlemesi

**İlk çalışır senaryo** bir gezdirici başvurusunun yönetim panelinden onaylanması ve mobil aramada görünmesidir.

- [x] Node.js sürümünü ve paket yöneticisini seçip sabitle (Node.js 22, pnpm 10).
- [x] Mobil geliştirme ortamını seç ve sürümleri sabitle (Expo SDK 58, React Native 0.88).
- [x] Yerel PostgreSQL ortamını, ilk migration dosyasını ve sentetik test verilerini hazırla.
- [x] Sahip, gezdirici ve yönetici için ayrı test oturumları oluştur.
- [x] Bekleyen profilin arama sonuçlarında görünmediğini doğrula (API testi).
- [x] Panelde başvuruyu onayla. Uygun bölgedeki aramada profilin göründüğünü doğrula (API testi ve panelde elle deneme).
- [x] Profili askıya al, aynı aramada görünmediğini kontrol et (API testi). Davet akışı Aşama 3'te eklenecek.
- [x] Temiz bir kopyada bağımlılık kurulumu, migration, başlatma ve test komutlarını çalıştırıp buraya ekle.
- [x] Yönetim panelinde başvuru listesi, durum filtresi, gerekçeli karar ve karar geçmişi.
- [x] Mobil uygulamada oturum, mod seçimi, köpek profili, başvuru, takvim ve arama. Android paketi derleniyor ve ekranlar tarayıcı derlemesinde uçtan uca denendi. Gerçek cihaz testi yapılmadı.

### Aşama 1'de verilen uygulama kararları

- **Kimlik** — Kısa ömürlü erişim anahtarı (15 dakika, JWT) ve tek kullanımlık yenileme anahtarı (30 gün). Kullanılmış bir yenileme anahtarı tekrar gelirse hesabın tüm yenileme anahtarları kapatılır. Rol ve hesap durumu her istekte veritabanından okunur.
- **Roller** — Her hesap köpek sahibi olarak açılır. Gezdirici modu bir rol değil, başvuru durumudur (`pending`, `approved`, `rejected`, `suspended`). Yönetici rolü yalnız sunucu betiğiyle verilir. Yönetici kendi başvurusuna karar veremez.
- **Başvuru kararları** — Her karar gerekçe ister ve kimin verdiğiyle `walker_decisions` tablosuna yazılır. Reddedilen başvuru düzeltilip yeniden gönderilebilir. Askıya alınan profil yeniden onaylanabilir.
- **Müsaitlik** — Haftalık aralıklar gezdiricinin saat diliminde yorumlanır. Başlangıç dahil, bitiş hariçtir. Gece yarısına kadar süren aralık `24:00` ile yazılır. Gece yarısını aşan aralık iki güne bölünerek tanımlanır.
- **Mobil uygulama** — Tek hesap, üstteki seçiciyle Köpek sahibi ve Gezdirici modları arasında geçer. Oturum anahtarları cihazın güvenli deposunda (`expo-secure-store`) tutulur. Harita ve konum izni Aşama 2'de eklenecek, o zamana kadar buluşma noktası ve hizmet merkezi koordinatla girilir. Takvim ekranı seçili günlere tek saat aralığı uygular.
- **Arama sonucu** — Gezdiricinin merkezi yerine 0,5 km'ye yuvarlanmış yaklaşık mesafe döner. Sıralama şimdilik yalnız mesafeye göredir, değerlendirme ölçütleri Aşama 6'da eklenecek. Rezervasyon çakışması kontrolü Aşama 2'de rezervasyon tablosuyla eklenecek.

### Aşama 2 ilerlemesi

**Kapanış gösterimi** aynı gezdiriciye çakışan ikinci işin atanamamasıdır. Entegrasyon testi iki çakışan talepten ikincisinin kabulünün `409` aldığını, eşzamanlı iki kabulden yalnız birinin geçtiğini gösterir.

- [x] Teklif: sunucuda hesaplanır, sahibe, köpeğe, gezdiriciye, zamana ve buluşma noktasına bağlanır, 10 dakika geçerlidir.
- [x] Talep: `Idempotency-Key` zorunlu, provizyon (simüle) başarılı olmadan rezervasyon ve davet oluşmaz (T06, T14).
- [x] Kabul: kilit altında durum, davet süresi, provizyon, gezdirici onayı, hizmet alanı ve müsaitlik yeniden denetlenir. Çakışma gezdirici ve köpek için PostgreSQL dışlama kısıtıyla da engellenir.
- [x] Ret, iptal (gerekçe zorunlu) ve süre sonu provizyonu kaldırır ve takvimi serbest bırakır.
- [x] Adres gizliliği: aday yaklaşık bölgeyi görür, kesin adres yalnız kabulden sonra atanan gezdiriciye açılır, iptalde kapanır (T07).
- [x] Mobil: aramadan talep oluşturma, fiyat teklifi, test kartıyla onay, Rezervasyonlarım, gezdirici için Talepler (kabul, ret, iptal).
- [ ] Haritadan buluşma noktası ve hizmet merkezi seçimi. Harita sağlayıcısı henüz seçilmedi.

### Aşama 2'de verilen uygulama kararları

Aşağıdaki değerler pilot öncesinde kesinleşecek, şimdilik [yapılandırmada](apps/api/src/config.ts) örnek değer olarak duruyor.

- **Komisyon** — %15 (README'deki örnek oran), `COMMISSION_BPS` ile değiştirilebilir. Tutarlar en yakın kuruşa yuvarlanır.
- **Süreler** — Teklif 10 dakika geçerli. Planlı davetin yanıt süresi 2 saat, ancak yürüyüş başlangıcını geçemez. Planlı yürüyüş en erken 60 dakika sonrası için açılabilir. Süresi dolan davetleri 30 saniyede bir çalışan arka plan işi kapatır, geç gelen kabul de ayrıca reddedilir.
- **İptal** — Sahip bekleyen veya kabul edilmiş talebi, atanan gezdirici kabul ettiği işi başlangıç saatinden önce iptal edebilir. İptal kesintileri belirlenmediği için provizyonun tamamı kaldırılır.
- **Ödeme** — Sağlayıcı arayüzü ([payments.ts](apps/api/src/lib/payments.ts)) iyzico uygulamasının yerine geçecek şekilde ayrıldı. Provizyon çağrısı veritabanı kilidi dışında yapılır, rezervasyon kaydedilemezse provizyon bırakılır. Gezdiricinin alt üye işyeri kaydı denetimi Aşama 5'te eklenecek.
- **Durum geçmişi** — Her geçiş kimin yaptığı ve gerekçesiyle `booking_transitions` tablosuna yazılır.

### Aşama 3 ilerlemesi

**Kapanış gösterimi** eşzamanlı iki kabulden yalnız birinin başarılı olmasıdır (T04). Entegrasyon testi iki adayın aynı anda kabul ettiğinde birinin `200`, diğerinin `409` aldığını, kaybeden adayın talebi artık göremediğini ve tek provizyon bulunduğunu gösterir.

- [x] Gezdirici mobil uygulamadan çevrimiçi olur veya çıkar. Çevrimiçi durum 15 dakika geçerlidir, uygulama açık kaldıkça yenilenir.
- [x] Anlık teklif: yakındaki çevrimiçi, onaylı ve boştaki adaylardan ortak saatlik ücret hesaplanır. Aday yoksa teklif verilmez.
- [x] Anlık talep: provizyondan önce adaylar yeniden bulunur. Davet yalnız ortak ücreti kabul edebilecek en fazla 5 adaya gider.
- [x] İlk geçerli kabul kazanır, diğer davetler kapanır. Ret yalnız o daveti kapatır (T05). Son aday da reddederse veya süre dolarsa talep `Expired` olur ve tekrar açılamaz.
- [x] Mobil: Hemen Gezdir kartı, gezdirici için çevrimiçi anahtarı. Davetler mevcut Talepler listesinde kabul veya reddedilir.
- [ ] Mobil bildirim: davetler şimdilik uygulama açıkken listede görünür. Anlık bildirim sağlayıcısı Aşama 4'te bağlanacak.

### Aşama 3'te verilen uygulama kararları

Aşağıdaki değerler [yapılandırmada](apps/api/src/config.ts) örnek değer olarak duruyor ve pilot öncesinde kesinleşecek.

- **Ortak ücret** — En yakın 5 çevrimiçi adayın saatlik ücretlerinin üst medyanı, tam liraya yukarı yuvarlanır. Ücreti bunun üzerinde olan adaylara davet gitmez. Kabul eden gezdirici kendi ücretinden yüksekse ortak ücret üzerinden kazanır.
- **Süreler** — Yürüyüş talepten 30 dakika sonra başlar. Anlık teklif 3 dakika, davetler 5 dakika geçerlidir.
- **Uygunluk** — Hemen Gezdir haftalık takvime bakmaz. Gezdiricinin çevrimiçi olması o an müsait olduğu anlamına gelir. Hizmet alanı ve çakışan iş kontrolleri planlı taleplerle aynıdır.

### Aşama 4 ilerlemesi

**Kapanış gösterimi** kesinti sonrası rotanın tamamlanması ve teslimde takibin durmasıdır. Entegrasyon testleri geri bağlanan sahibin `after` ile yalnız eksik olayları aldığını ve tekrar gönderilen olayların ikinci kez yazılmadığını (T08), teslimden sonra REST veya WebSocket ile gelen konumun reddedildiğini (T09) gösterir.

- [x] Başlatma, teslim, gelmedi ve gerekçeli sonlandırma. Bir gezdiricinin ve bir köpeğin aynı anda tek süren yürüyüşü olabilir.
- [x] Gelmedi: bekleme süresinden sonra sahip bildirir, bildirmezse arka plan işi `NoShow` yapar ve provizyonu kaldırır (T15).
- [x] Sonlandırma: konum yayını durur, son bilinen konumla olay kaydı açılır, yöneticilere bildirilir (T16).
- [x] Konum ve aktiviteler (su, tuvalet, oyun, not): toplu gönderim, istemci olay kimliğiyle tekrar koruması, sunucu sıra numarası.
- [x] Fotoğraf: görsel türü dosya içeriğinden denetlenir, dosya yerel depoda saklanır, süreli imzalı bağlantıyla okunur.
- [x] Sohbet: yalnız kabul edilmiş ve süren yürüyüşte yazılır. Telefon veya IBAN'a benzeyen içerikte kullanıcı uyarılır.
- [x] SOS: iki taraf da açabilir, `Idempotency-Key` ile tekrar denenebilir, takibi durdurmaz. Yönetici üstlenir ve çözüm notuyla kapatır.
- [x] Bildirim kuyruğu: durum değişikliğiyle aynı işlemde yazılır, Expo Push ile gönderilir, hata alınca yeniden denenir. İçerik adres, sağlık notu veya mesaj metni taşımaz.
- [x] WebSocket: `auth`, `booking.subscribe`, `walk.location`, `chat.message`, `booking.updated`.
- [x] Mobil yürüyüş ekranı: başlatma ve teslim, ön planda konum paylaşımı, su, tuvalet, oyun ve not, kamera veya galeriden fotoğraf, sohbet, gelmedi bildirimi, gerekçeli sonlandırma. Bağlantı kopunca kayıtlar cihazda bekler ve toplu gönderilir. Sahip ekranında son ölçüm zamanı ve eski konum uyarısı.
- [x] Mobil SOS: sunucu kaydı doğrulamadan başarı gösterilmez. İletilemezse yeniden deneme, 112'yi arama ve yakındaki veterinerleri haritada açma seçenekleri sunulur (T12 için arayüz hazır, cihazda ağ kesintisiyle denenmedi).
- [x] Bildirim izni ve cihaz anahtarının kaydı. Çıkışta anahtar silinir.
- [x] Yönetim panelinde SOS ve olay kuyruğu.
- [x] Uçtan uca deneme (tarayıcı derlemesinde): gezdiricinin aktivitesi ve sahibin mesajı karşı tarafa canlı ulaştı, sahibin SOS'u paneldeki kuyruğa düştü ve üstlenildi.
- [ ] Haritada rota çizimi. Harita sağlayıcısı seçilmediği için rota ölçüm sayısı, yaklaşık uzunluk ve son konum bağlantısıyla gösteriliyor.
- [ ] Arka planda konum, pil tüketimi ve örnekleme aralığı için gerçek cihaz testleri. Konum şimdilik yalnız uygulama ön plandayken paylaşılıyor.
- [ ] Kayıtlı acil kişi. Kullanıcı profiline telefon alanı eklenince SOS ekranına bağlanacak.

### Aşama 4'te verilen uygulama kararları

Aşağıdaki değerler [yapılandırmada](apps/api/src/config.ts) örnek değer olarak duruyor ve pilot öncesinde kesinleşecek.

- **Süreler** — Gezdirici yürüyüşü planlanan başlangıçtan en çok 30 dakika önce başlatabilir. Sahip başlangıçtan 15 dakika sonra "Gezdirici gelmedi" bildirebilir. Başlangıçtan 30 dakika sonra teslim hâlâ yoksa arka plan işi rezervasyonu `NoShow` yapar.
- **Ödeme** — `Completed` durumunda provizyon şimdilik olduğu gibi kalır. Tahsilat ve hakediş Aşama 5'te bağlanacak. `Interrupted` tutarı açılan olay kaydının sonucuna bırakılır.
- **Olaylar** — Ölçüm zamanı yürüyüş başlangıcından önce veya sunucu saatinden 2 dakikadan fazla ileride olamaz. Bir istekte en çok 100 olay gönderilir.
- **Dosyalar** — Fotoğraf en çok 5 MB, JPEG, PNG veya WebP olabilir. Bağlantılar 15 dakika geçerlidir. Yerel disk deposu (`STORAGE_DIR`) geliştirme içindir, pilot öncesinde yurt içi bir nesne deposu seçilecek.
- **Bildirimler** — Geliştirmede bildirimler yalnız günlüğe yazılır (`PUSH_PROVIDER=log`). `PUSH_PROVIDER=expo` Expo Push servisine gönderir. Cihazı kayıtlı olmayan kullanıcının bildirimi atlanmış olarak işaretlenir. Mobil uygulama cihaz anahtarını almak için Expo proje kimliğine (`EXPO_PUBLIC_EAS_PROJECT_ID`) ihtiyaç duyar. Tanımlı değilse bildirim kaydı atlanır, listeler uygulama açıkken yenilenmeye devam eder.
- **Mobil gönderim** — Konum ve aktiviteler 10 saniyede bir REST ile toplu gönderilir, sahip tarafına WebSocket ile yayınlanır. Bağlantı kopunca uygulama yeniden bağlanır ve kaçırdığı olayları `after` ile ister.

<a id="test"></a>

## 13 · Kabul testleri

T02–T09 ve T14–T16 API entegrasyon testleriyle otomatik sınanıyor. Diğer senaryolar planlanan testlerdir, geçen test sonucu olarak yorumlanmamalıdır.

| Kimlik | Senaryo | Başarı ölçütü |
| --- | --- | --- |
| T01 | Sahip gezdirici moduna geçer | Köpek profilleri korunur, onay bekleyen hesaba iş atanmaz |
| T02 | Adayın mahallesi yakın, teslim noktası yarıçap dışında | Aday sonuçta yer almaz |
| T03 | Talebin son 15 dakikası müsaitlik dışında | Rezervasyon kabul edilmez |
| T04 | İki gezdirici eşzamanlı kabul eder | Tek atama gerçekleşir, diğer kabul 409 alır |
| T05 | Anlık daveti bir kişi reddeder | Diğer uygun davetler açık kalır |
| T06 | Uygulama aynı talebi yeniden gönderir | Aynı anahtar ve içerikle tek rezervasyon oluşur |
| T07 | Atanmayan aday kesin adresi ister | Yanıtta adres ve hassas koordinat bulunmaz |
| T08 | Sahip çevrimdışı kalıp geri bağlanır | Eksik olaylar tamamlanır, çift aktivite oluşmaz |
| T09 | Teslim sonrası istemci GPS göndermeye devam eder | Sunucu yeni konumu reddeder |
| T10 | Ödeme bildirimi iki kez ulaşır | Tek finansal işlem oluşur |
| T11 | İade sağlayıcıda başarısız olur | İade tamamlandı görünmez, takip kaydı açılır |
| T12 | SOS gönderilirken ağ kesilir | Başarı gösterilmez, alternatif iletişim sunulur |
| T13 | Aynı kişi ikinci kez puan verir | İkinci değerlendirme oluşturulmaz |
| T14 | Sahibin kartında provizyon başarısız olur | Rezervasyon oluşmaz, gezdiricilere davet gitmez |
| T15 | Gezdirici bekleme süresi dolana kadar gelmez | Rezervasyon `NoShow` olur, provizyon kaldırılır |
| T16 | Yürüyüş köpek kaçtığı için sonlandırılır | Rezervasyon `Interrupted` olur, konum yayını durur, olay kaydı açılır |

Fiyat ve durum kuralları birim testleriyle, çakışma ve tekrar gönderim senaryoları gerçek PostgreSQL üzerinde entegrasyon testleriyle sınanacak. Konum izinleri, ekran kilidi, arka planda takip ve ağ geçişleri iOS ve Android cihazlarda ayrıca denenecek.

<a id="plan"></a>

## 14 · Yol haritası

| Aşama | Teslim edilecek iş | Aşamayı kapatan gösterim |
| --- | --- | --- |
| 1 · Temel | Hesaplar, köpek profili, başvuru ve panel | Onaylanan profil aramada görünür |
| 2 · Planlı rezervasyon | Harita, takvim, teklif ve yanıt | Çakışan ikinci rezervasyon engellenir |
| 3 · Hemen Gezdir | Yakın adaylara davet ve süre sonu | Eşzamanlı kabulde tek gezdirici atanır |
| 4 · Yürüyüş | Canlı rota, sohbet, fotoğraf, bildirim, SOS | Kesinti sonrası rota tamamlanır, teslimde takip durur |
| 5 · Finans | iyzico test entegrasyonu, hakediş ve itiraz | Tekrarlanan bildirim ve başarısız iade doğru işlenir |
| 6 · Pilot | Değerlendirme, izinler, operasyon ve cihaz testleri | İki mobil platformda uçtan uca yürüyüş tamamlanır |

Ödeme entegrasyonuna kadar geliştirme ortamında simüle edilmiş ödeme sonuçları kullanılacak. Gerçek ödeme almadan önce sağlayıcı koşulları ve operasyon süreçleri ayrıca doğrulanacak.

[İşaretlenebilir aşama listesi →](docs/ROADMAP.md)

<a id="kararlar"></a>

## 15 · Pilot ölçütleri ve açık kararlar

Planlı ve anlık yürüyüşlerin bekleme süreleri farklı olabileceği için sonuçlar talep türüne göre ayrı raporlanacak.

| Ölçüt | Hesaplama | Yanıtladığı soru |
| --- | --- | --- |
| Eşleşme oranı | Kabul edilen benzersiz talepler / oluşturulan talepler | Yeterli sayıda uygun gezdirici var mı? |
| Eşleşme süresi | Kabul zamanı ile talep zamanı arasındaki sürenin medyanı | Sahip ne kadar bekliyor? |
| Tamamlama oranı | Tamamlanan yürüyüşler / kabul edilmiş ve zamanı gelmiş işler | Atanan yürüyüşler teslimle sonuçlanıyor mu? |
| Kabul sonrası iptal | Kabulden sonra iptal edilenler / kabul edilenler | Hangi taraf, hangi nedenle vazgeçiyor? |
| İade süresi | İade talebinden doğrulanmış sonuca kadar geçen süre | Finans ekibi nerede gecikiyor? |

### Pilot öncesinde karara bağlanacaklar

- **Ticari koşullar** — Komisyon oranı, minimum ücret, anlık fiyat formülü, yuvarlama, iptal kesintileri ve aktarım takvimi.
- **Eşleştirme** — Davet süresi, aday sayısı, yürüyüşler arası ulaşım payı, `NoShow` bekleme süresi ve pilot hizmet bölgesi.
- **Operasyon** — Başvuru belgeleri, değerlendirme ölçütleri, destek saatleri, acil bildirim sorumluları ve itiraz süresi.
- **Sigorta ve sorumluluk** — Köpeğin kaçması, yaralanması veya üçüncü kişiye ya da başka bir hayvana zarar vermesi durumunda sorumluluğun sahip, gezdirici ve platform arasında nasıl paylaşılacağı. Platform genelinde bir sorumluluk sigortası mı yapılacağı yoksa gezdiriciden kendi sigortası mı isteneceği. Veteriner masraflarının kim tarafından ve hangi üst sınırla karşılanacağı. Bu kurallar kullanım koşullarına yazılmalı ve kayıtta onaylatılmalıdır.
- **Gezdiricinin yasal durumu** — Bireysel alt üye işyeri kaydının pilot için yeterli olup olmadığı, gezdiricilere vergi yükümlülükleri konusunda nasıl bilgi verileceği ve komisyon faturalandırması.
- **Veri yönetimi** — KVKK aydınlatma ve rıza metinleri, VERBİS kaydı, yurt dışına aktarım, rota, sohbet, belge ve fotoğrafların saklama süreleri, silme işlemleri ve yetkili erişim kayıtları.
- **Ürün adı** — Ürün adı Patiyol olarak seçildi (önceki çalışma adı PawWalk). Uygulamalardaki ad [brand.ts](packages/contracts/src/brand.ts) içinde tek yerde tutulur. Yayından önce marka tescili ve alan adı uygunluğu kontrol edilecek. GitHub deposunun adı (`dogwalk-`) henüz değişmedi.
- **Teknik seçimler** — Harita ve dosya depolama sağlayıcıları, mobil konum örnekleme aralığı. Bildirimler geliştirmede Expo Push ile gönderiliyor, pilot için sunucu konumu ve KVKK aktarım şartları doğrulanacak.

<a id="belgeler"></a>

## Belge dizini

**Tek kaynak bu README'dir.** docs/ altındaki belgeler, ilgili konuda çalışırken hızlı başvuru için kısa özetlerdir. Bir kural değiştiğinde önce README, ardından ilgili belge güncellenir. İkisi çelişirse README geçerlidir.

| Belge | Ne zaman kullanılmalı? |
| --- | --- |
| [Özellikler](docs/FEATURES.md) | Talep türleri ve izin verilen durum geçişleri değiştiğinde |
| [Ekran akışları](docs/UI-UX.md) | Mobil ve yönetim ekranlarını tasarlarken |
| [Mimari](docs/ARCHITECTURE.md) | Servis ve istemci sorumluluklarını belirlerken |
| [Veritabanı](docs/DATABASE.md) | Şema, indeks ve tutarlılık kurallarını hazırlarken |
| [API](docs/API.md) | İstemci ve sunucu sözleşmelerini geliştirirken |
| [Ödemeler](docs/PAYMENTS.md) | İade, komisyon ve hakediş senaryolarını sınarken |
| [Güvenlik](docs/SECURITY.md) | Erişim kontrolleri ve veri paylaşımını incelerken |
| [Yol haritası](docs/ROADMAP.md) | Tamamlanan aşamaları izlerken |
| [Geliştirme kuralları](AGENTS.md) | Depoda değişiklik yapmadan önce |
