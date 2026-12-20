# PawWalk geliştirme kuralları

- Önce [README](README.md) ve [yol haritasını](docs/ROADMAP.md) oku. Planlanan özellikleri çalışan işlevler olarak sunma.
- Mobilde React Native, sunucuda Node.js ve veritabanında PostgreSQL kullan. İki kullanıcı modu aynı mobil uygulamada kalmalı. Yönetim paneli ayrı bir web istemcisidir.
- İş kurallarını sunucuda uygula. Rolün yanında ilgili rezervasyona erişimi de doğrula. API veya olay değişikliklerinde [sözleşmeyi](docs/API.md) güncelle.
- Şema değişikliklerini sürümlü migration ile yap. Çakışan rezervasyonlar, eşzamanlı kabul ve mükerrer ödeme bildirimleri için entegrasyon testleri ekle.
- Gerçek kimlik belgesi, koordinat, kart verisi veya erişim anahtarı commit etme. Testlerde sentetik kayıt ve ödeme sağlayıcısının test ortamını kullan.
- İlgili projenin tanımlı test ve kod denetim komutlarını çalıştır. Doküman değişikliklerinde göreli bağlantıları kontrol et. Çalıştırılamayan kontrolleri belirt.
- Kullanıcıya yönelik belgeleri Türkçe tut. Kurulum komutlarını yalnız doğruladıktan sonra ekle.
- README tek kaynaktır. Bir kuralı değiştirirken önce README'yi, ardından docs/ altındaki ilgili özeti aynı commit'te güncelle.
