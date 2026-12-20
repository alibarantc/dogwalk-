# Ödeme ve hakediş

Türkiye pilotunda hedef sağlayıcı iyzico Pazaryeri. Aşağıdaki akış ürün tasarımıdır. Tahsilat zamanı, alt üye işyeri koşulları, iade ve dağıtım işlemleri entegrasyon testlerinde doğrulanacak.

1. Onaylı gezdiricinin alt üye işyeri kaydı tamamlanır. Sağlayıcı referansı olmadan ücretli iş kabul edilemez.
2. Sahip toplam fiyatı ve iptal koşullarını onaylar. Sunucu teklifi ve komisyon oranını rezervasyona kaydeder.
3. Talep gönderilirken tutar provizyona alınır. Provizyon başarısızsa rezervasyon oluşmaz ve davet gönderilmez.
4. Kabulde provizyonun geçerliliği yeniden doğrulanır. Ret, süre sonu, iptal veya `NoShow` durumunda provizyon kaldırılır. Tahsilat yalnız `Completed` sonrasında kesinleşir. `Interrupted` tutarı olay kaydının sonucuna göre işlenir.
5. Teslimde hakediş hesaplanır. Açık itiraz varsa dağıtım incelemeye alınır. Sağlayıcı doğrulaması gelmeden ödeme yapıldı gösterilmez.

## Gezdiricinin alt üye işyeri kaydı

Bireysel gezdiriciden ad soyad, T.C. kimlik numarası, adres, iletişim bilgisi ve kendi adına kayıtlı IBAN, şirket olarak çalışandan ayrıca vergi bilgileri alınır. Bu bilgiler sağlayıcıya iletilir. Sunucuda yalnız sağlayıcı referansı saklanır. Gelirin vergilendirilmesi gezdiricinin sorumluluğundadır. Gerekli alanlar iyzico ile doğrulanacak.

## Örnek hesap

README'deki örnekle aynıdır: saatlik ücreti 400 TL olan gezdiriciyle 45 dakikalık yürüyüş.

| Brüt ücret | Örnek oran | Komisyon | Gezdirici payı |
| --- | --- | --- | --- |
| 300 TL (400 × 45 / 60) | %15 | 45 TL | 255 TL |

Bu örnekte ek kesinti yoktur. Komisyon oranı, sağlayıcı masrafının paylaşımı, iptal eşikleri ve ödeme takvimi henüz kesinleşmedi. Premium üyelik ve ücretli öne çıkarma ilk sürümün dışında.

## Hata senaryoları

- Aynı bildirim iki kez gelirse benzersiz sağlayıcı olay anahtarı ikinci kaydı engeller.
- Yanıt gecikirse işlem beklemede kalır. Yeniden tahsilat öncesinde mevcut işlem sorgulanır.
- İade başarısız olursa yönetim panelinde takip kaydı açılır. Rezervasyon iptali tek başına iade kanıtı sayılmaz.
