# Ödeme ve hakediş

Türkiye pilotunda hedef sağlayıcı iyzico Pazaryeri. Aşağıdaki akış ürün tasarımıdır. Tahsilat zamanı, alt üye işyeri koşulları, iade ve dağıtım işlemleri entegrasyon testlerinde doğrulanacak.

1. Onaylı gezdiricinin ödeme kaydı tamamlanır. Sağlayıcı referansı olmadan ücretli iş kabul edilemez.
2. Sahip toplam fiyatı ve iptal koşullarını onaylar. Sunucu teklifi ve komisyon oranını rezervasyona kaydeder.
3. Ödeme kontrolü başarılı olmadan eşleşme kesinleşmez. Ret, zaman aşımı veya iptalde işlemin aşamasına göre provizyon kaldırma ya da iade süreci başlatılır.
4. Teslimde hakediş hesaplanır. Açık itiraz varsa dağıtım incelemeye alınır. Sağlayıcı doğrulaması gelmeden ödeme yapıldı gösterilmez.

## Örnek hesap

| Brüt ücret | Örnek oran | Komisyon | Gezdirici payı |
| --- | --- | --- | --- |
| 400 TL | %15 | 60 TL | 340 TL |

Bu örnekte ek kesinti yoktur. Komisyon oranı, sağlayıcı masrafının paylaşımı, iptal eşikleri ve ödeme takvimi henüz kesinleşmedi. Premium üyelik ve ücretli öne çıkarma ilk sürümün dışında.

## Hata senaryoları

- Aynı bildirim iki kez gelirse benzersiz sağlayıcı olay anahtarı ikinci kaydı engeller.
- Yanıt gecikirse işlem beklemede kalır. Yeniden tahsilat öncesinde mevcut işlem sorgulanır.
- İade başarısız olursa yönetim panelinde takip kaydı açılır. Rezervasyon iptali tek başına iade kanıtı sayılmaz.
