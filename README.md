# 🐾 PawWalk

PawWalk, köpek sahiplerini yakınlarındaki onaylı gezdiricilerle buluşturmayı hedefleyen bir mobil pazaryeri. Köpek sahibi yarın sabah için belirli bir gezdiriciden randevu alabilir veya **Hemen Gezdir** ile o anda müsait olan gezdiricilere talep gönderebilir.

> **Proje durumu — Tasarım aşaması.** Bu depo ürün kararlarını ve teknik taslakları içeriyor. Henüz çalıştırılabilir uygulama yok. İlk geliştirme adımları [yol haritasında](docs/ROADMAP.md).

## Bir yürüyüş nasıl işleyecek?

1. **Köpek sahibi** köpeğini, buluşma bölgesini ve süreyi seçer. Planlı rezervasyonda gezdiriciyi ve saati de belirler.
2. **Gezdirici** yaklaşık konumu, bakım notlarını ve kazanacağı tutarı görür. Talebi kabul edip eşleşme kesinleşince teslim adresine erişir.
3. **Yürüyüş sırasında** köpek sahibi rotayı canlı izler. Gezdirici fotoğraf ve aktivite paylaşabilir. İki taraf uygulamadan mesajlaşabilir.
4. **Teslimden sonra** yürüyüş özeti açılır. Taraflar birbirini değerlendirir. Ödeme süreci ve gezdiricinin hakedişi ayrı izlenir.

## İlk sürüm

| Bileşen | Karar |
| --- | --- |
| Mobil | React Native ile iOS ve Android için tek uygulama. Sahip ve gezdirici modları arasında geçiş |
| Sunucu | Node.js üzerinde REST API ve canlı konum ile sohbet için WebSocket |
| Veri | PostgreSQL ve yakınlık sorguları için önerilen PostGIS eklentisi |
| Operasyon | Başvuru, itiraz, SOS ve ödeme takibi için ayrı web yönetim paneli |
| Gelir | Türkiye'de iyzico Pazaryeri üzerinden tamamlanan yürüyüşlerden komisyon |

Gelişmiş MVP'ye doğrulama, harita, rezervasyon, canlı GPS, sohbet, bildirim, ödeme, değerlendirme ve acil veteriner desteği dahil. Premium üyelik ve ücretli profil öne çıkarma sonraki sürümlerde ele alınacak.

## Dokümantasyon

| Ürün ve operasyon | Yazılım ve geliştirme |
| --- | --- |
| [Özellikler ve rezervasyon kuralları](docs/FEATURES.md) | [Sistem mimarisi](docs/ARCHITECTURE.md) |
| [Ekranlar ve kullanıcı akışları](docs/UI-UX.md) | [Veritabanı ve ilişki diyagramı](docs/DATABASE.md) |
| [Ödeme ve hakediş](docs/PAYMENTS.md) | [REST ve WebSocket taslağı](docs/API.md) |
| [Güvenlik ve gizlilik](docs/SECURITY.md) | [Geliştirme kuralları](AGENTS.md) |

## Nereden başlamalı?

İlk hedef, örnek bir gezdirici başvurusunu yönetim panelinde onaylamak ve onaylanan profili mobil aramada göstermek. [Yol haritası](docs/ROADMAP.md) her aşamanın nasıl sınanacağını tanımlar. Kurulum komutları ilgili projeler oluşturulup temiz bir ortamda denendikten sonra buraya eklenecek.
