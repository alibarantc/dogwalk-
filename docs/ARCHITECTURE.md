# Sistem mimarisi

İlk sürüm için tek Node.js servisi öneriliyor. Rezervasyon, takvim ve ücret kaydı aynı PostgreSQL işlemi içinde tutarlı kalabilir. Mobil ve web istemcileri aynı yetki kurallarını kullanır.

```mermaid
flowchart TD
  M["React Native"] -->|REST ve WebSocket| A["Node.js API"]
  W["Web yönetim paneli"] -->|REST| A
  A --> D["PostgreSQL ve PostGIS"]
  A --> S["Özel dosya deposu"]
  A --> P["iyzico Pazaryeri"]
  P -->|Ödeme bildirimi| A
  D --> J["Arka plan işleri"]
  J --> N["Mobil bildirimler"]
```

## Önerilen dizinler

| Yol | Sorumluluk |
| --- | --- |
| `apps/mobile` | İki kullanıcı modu, harita, kamera ve konum izinleri |
| `apps/admin` | Başvuru inceleme, itiraz ve operasyon ekranları |
| `apps/api` | Kimlik, profil, arama, rezervasyon, takip ve ödeme modülleri |
| `packages/contracts` | Paylaşılan istek, yanıt ve olay tanımları |

## Kabul ve canlı takip

1. API, ödeme koşulunu ve aday yetkisini doğrular. Veritabanı işleminde talebi kilitler, durum ve zaman çakışmasını denetler.
2. Atama ile bildirim işini birlikte kaydeder. İşlem tamamlanınca çalışan süreç diğer adaylara talebin kapandığını bildirir. Harici servis çağrıları kilit dışında yapılır.
3. Yürüyüşte sunucu konum olaylarını kaydeder ve yalnız yetkili abonelere iletir. Yeniden bağlanan istemci eksik olayları son sıra numarasından itibaren ister.

Yönetim paneli React ve Vite ile yazıldı, ayrı bir arayüz kütüphanesi kullanılmıyor. Harita, bildirim ve özel depolama sağlayıcıları henüz seçilmedi.
