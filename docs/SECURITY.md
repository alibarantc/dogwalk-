# Güvenlik ve gizlilik tasarımı

| Veri | Erişim sınırı | Kabul testi |
| --- | --- | --- |
| Teslim adresi | Kabulden teslim veya iptale kadar yalnız atanmış gezdirici ve sahip | Reddedilen adayın API yanıtında tam adres ve kesin koordinat bulunmaz |
| Canlı konum | Yalnız aktif yürüyüşün tarafları | Teslimden sonra açık bağlantıdan gelen konum reddedilir |
| Başvuru belgeleri | Başvuran ve yetkili inceleyici için süreli erişim | Süresi dolmuş bağlantı çalışmaz |
| Sohbet | Rezervasyonun tarafları, gerekçeli incelemede yetkili görevli | Başka hesaptan abonelik reddedilir |
| Ödeme | Sağlayıcı referansları ve gerekli işlem bilgileri | Ham kart bilgileri uygulama kayıtlarına girmez |

## Yayın öncesi kontroller

- Rol değişiminde ve her kaynak erişiminde sunucu yetkiyi yeniden denetler. Kullanıcı kendine yönetici rolü atayamaz.
- Oturum yenileme anahtarları çıkışta iptal edilir. Yönetici kararları ve hassas verilere erişimler denetim kaydına yazılır.
- Belge türü, toplama amacı, saklama süresi ve silme süreci yayından önce kararlaştırılır. Geliştirme ve demoda sentetik veri kullanılır.
- KVKK aydınlatma metni, konum için ayrı açık rıza, VERBİS değerlendirmesi, yurt dışına aktarım şartları ve veri ihlali bildirim süreci yayından önce tamamlanır. Ayrıntılar README'deki [KVKK uyumu](../README.md#kvkk-uyumu) bölümündedir.
- Mesajlarda telefon veya IBAN paylaşımı için uyarı tasarlanır. Bildirim önizlemelerinde adres, belge ve sağlık bilgileri gösterilmez.
- SOS isteği yönetim paneline ulaşmadıysa uygulama başarı göstermemeli. Kullanıcıya tekrar deneme ve kayıtlı acil kişiyi arama seçenekleri sunulmalı.
