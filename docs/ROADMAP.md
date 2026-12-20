# Geliştirme yol haritası

Her aşama, aşağıdaki senaryo test edilince tamamlanır. Aşama 1, 2 ve 3 tamamlandı. Harita seçimi ve mobil bildirimler henüz yok. Mobil uygulama henüz gerçek cihazlarda denenmedi, bu Aşama 6'da yapılacak. Ayrıntılı ilerleme [README'de](../README.md#baslangic).

- [x] **1. Proje temeli ve doğrulama.** React Native, Node.js, PostgreSQL ve web panelini kur. Örnek hesap bir köpek eklesin ve gezdirici başvurusu yapsın. Profil yalnız yönetici onayından sonra aramada görünsün.
- [x] **2. Planlı rezervasyon.** Bölge, takvim, ücret teklifi ve kabul akışını oluştur. Aynı gezdiriciye çakışan iki iş atanamadığını göster.
- [x] **3. Hemen Gezdir.** Yakın adaylara bildirim gönder. Eşzamanlı iki kabulden yalnız biri başarılı olsun. Süresi dolan talep tekrar açılamasın.
- [x] **4. Yürüyüş ve iletişim.** Sohbet, GPS, aktivite, fotoğraf, SOS ve veteriner ekranlarını bağla. Bağlantı kesilip geri geldiğinde rota tamamlansın ve teslimle takip dursun.
- [ ] **5. Ödeme ve operasyon.** Önceki aşamalardaki test ödemesini iyzico test ortamına bağla. İptal, iade, itiraz, mükerrer bildirim ve hakediş senaryolarını doğrula.
- [ ] **6. Pilot.** Değerlendirme, izinler, veri silme ve operasyon akışlarını iOS ve Android üzerinde sına. Ücret politikası ve sağlayıcı koşulları kesinleşince sınırlı pilot başlat.

## Pilot sonrası

Eşleşme süresi, tamamlanma oranı, iptal nedenleri ve tekrar rezervasyonları incele. Premium üyelik, etiketli ücretli öne çıkarma, haftalık paketler ve çoklu köpek desteğini bu sonuçlara göre sırala.
