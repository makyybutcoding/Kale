# haiku-7 — Personel — oturum yaşam döngüsü, tanıtım sitesi, masaüstü genel kontrol

## Özet: 21 test, 20 geçti, 1 sorun (kaldı)
Ek olarak 3 düşük önemde not ve 1 tasarım notu var. Test A.Ş.'de yönetici işlemleri (kişi çıkarma, şifre yenileme, süre ayarı) yapılmadı; hatalı şifre denemesi yapılmadı.

## Testler

| # | Test | Beklenen | Sonuç | Durum |
|---|------|----------|-------|-------|
| 1 | Davet bağlantısıyla açma, ad girişi | Giriş formu açılır, "Haiku Personel Yedi" ile girilir | Form açıldı, ad kabul edildi | GEÇTİ |
| 2 | Güncel 6 haneli şifreyle giriş | Altıncı hanede otomatik gönderim, panele yönlenme | Otomatik gönderim çalıştı, panel.html açıldı | GEÇTİ |
| 3 | Oturum satırı rolü | role = staff | role = staff | GEÇTİ |
| 4 | Oturum süresi | expires_at ≈ oluşturma + 12 sa | expires_at - created_at = 43200 sn | GEÇTİ |
| 5 | Çıkış yapınca satır silinmesi | Aynı created_at'li satır kalkar | Satır sayısı 0 | GEÇTİ |
| 6 | Çıkıştan sonra panel.html | giris.html'e yönlenir | giris.html'e yönlendi | GEÇTİ |
| 7 | Aynı adla ikinci cihaz | İki oturum da açık ve çalışır | İki panel de açık; A, B girişinden sonra da açık kaldı | GEÇTİ |
| 8 | Okundu bilgisinin ikinci cihaza yansıması | A'da okunan duyuru B'de okundu görünür | Yenilemeden hemen değil; B'de arka plan kontrolüyle (30 sn) okundu göründü | GEÇTİ (gecikmeli) |
| 9 | Menü bağlantıları (Nasıl çalışır, Paneller, Güvenlik, Fiyat, Sorular) | Doğru bölüme gider | Beş bağlantı da doğru bölüme gitti (Fiyat ve Sorular sayfa sonunda olduğu için tam üste gelemiyor, beklenen) | GEÇTİ |
| 10 | "14 gün ücretsiz dene" | kayit.html | kayit.html | GEÇTİ |
| 11 | "Personel girişi" | giris.html | giris.html | GEÇTİ |
| 12 | "Aylık başla" | kayit.html?plan=aylik, aylık seçili | URL doğru, plan=aylik işaretli | GEÇTİ |
| 13 | "Yıllık başla" | kayit.html?plan=yillik, yıllık seçili | URL doğru, yillik işaretli (ama bkz. Not 1) | GEÇTİ |
| 14 | Önizleme sekmeleri ("Personelin / Sunucunun gördüğü") | Metin değişir, hızlı geçişte doğru duruma döner | Değişti; 4 hızlı geçişten sonra "Personelin gördüğü" doğru | GEÇTİ |
| 15 | Kırık bağlantı / kaynak (href, src) | Hiçbiri 4xx/5xx değil | 18 benzersiz kaynak, kırık yok | GEÇTİ |
| 16 | Dış alan adına istek | Yok | Tüm istekler localhost:8090 (index.html'de 13 istek) | GEÇTİ |
| 17 | Adı olmayan düğme/bağlantı, img alt | Hepsinde ad / alt var | Adsız öğe yok, alt'sız img yok; tema düğmesi "Koyu temaya geç" (koyu modda "Açık temaya geç") | GEÇTİ |
| 18 | Sayfa başlıkları, dil | Anlamlı başlık, lang=tr | "Kale — Şirketinizin kapalı kanalı", "Giriş — Kale", "Şirket hesabı aç — Kale"; lang=tr | GEÇTİ |
| 19 | Klavye odağı görünürlüğü | Tab ile gezinirken odak görünür | İlk 12 Tab adımının hepsinde 2px outline | GEÇTİ |
| 20 | Sayfa hızı (index.html, yerel) | Bilgi amaçlı | 13 istek, ~271 KB sıkıştırılmamış gövde (en büyük: Bricolage font 75 KB), load ~106 ms (yerel, ağ gecikmesi yok) | GEÇTİ (bilgi) |
| 21 | Türkçe harfli adlarda okundu kimliği tutarlılığı | Aynı kişi farklı yazımla aynı okuyucu sayılır | "İki" ve "iki" farklı anahtar üretiyor (bkz. Sorun 1) | KALDI |

## Bulunan sorunlar

### 1. ORTA — Türkçe büyük/küçük harf: okundu kimliği bölünüyor
- **Adımlar:** Okundu kimliği `name_key` ile üretiliyor. Bu fonksiyon Rust'ın `to_lowercase()` çağrısını kullanıyor; "İ" harfi "i̇" (i + birleşik nokta) oluyor.
- **Beklenen:** "Haiku Personel İki" ve "Haiku Personel iki" aynı kişi olarak sayılsın; okundu durumu ve "kişi okudu" sayısı bölünmesin.
- **Gerçekleşen:** Anahtarlar farklı. Python'un Unicode küçük harf dönüşümüyle aynı sonuç: `'Haiku Personel İki' -> 'haiku personel i̇ki'`, `'Haiku Personel iki' -> 'haiku personel iki'`. Aynı durum "Işıl" / "ISIL" için de geçerli (`işıl` / `isil`). Canlı veritabanında da `acks` tablosunda `haiku personel i̇ki` anahtarı görülüyor (başka testçilerin kaydı).
- **Kanıt:** `acks` sorgusu çıktısı (reader = 'haiku personel i̇ki'); kod: `/home/user/kale/src/main.rs` satır 123-125 (`name_key`), satır 769 (`INSERT OR IGNORE INTO acks`). Canlı olarak yeniden üretilmedi: başka testçinin adıyla yeni oturum açmamak için, yukarıdaki veri ve kod okuması ile doğrulandı.
- **Etki:** Türkçe adı büyük harfle yazan personel aynı duyuruyu yeniden "okunmamış" görebilir ve "kişi okudu" sayacı yanlış sayılır.

### 2. DÜŞÜK — Yıllık plan ön seçimi tesadüfen çalışıyor
- `kayit.js` yalnızca `?plan=aylik` için ön seçim yapıyor (`/home/user/kale/web/assets/kayit.js` satır 10). `?plan=yillik` doğru seçiliyor çünkü yıllık radyo düğmesi HTML'de `checked` (`/home/user/kale/web/kayit.html` satır 76). Varsayılan değişirse bu bağlantı bozulur.
- Kanıt: DOM kontrolü: `?plan=yillik` → yillik=true; boş → yillik=true; `?plan=aylik` → aylik=true.

### 3. DÜŞÜK — Önizleme sekmeleri erişilebilirlik ilişkisi eksik
- Sekmeler `role="tab"` ve `aria-selected` kullanıyor, ama `aria-controls` ve bir `role="tabpanel"` yok (`/home/user/kale/web/index.html` satır 168-177, `#lens-card`).

### 4. DÜŞÜK — Test ortamı gözlemi (kesin değil)
- Playwright ekran görüntüsü, giriş formunun altıncı hanesinden sonra iki kez 60 sn'ye kadar takıldı (giriş/yönlendirme sırasında). Panel açıldıktan sonra alınan görüntüler sorunsuz çalıştı, tekrar üretilemedi. Ürün hatası olup olmadığı belirsiz; izlemeye değer.

## Tasarım notu (hata olarak değil, dikkat)
- **Okundu kimliği isme bağlı ve kimlik doğrulanmıyor.** Aynı adı kullanan farklı kişiler aynı okundu durumunu paylaşır, "kişi okudu" sayısı yanlış çıkar. Herhangi bir personel başka birinin adını yazarak onun adına okundu kaydı üretebilir. Ayrıca aynı kişinin açtığı her cihaz ayrı oturum sayılır: testte aynı ad için birden fazla aktif oturum oluştu; bunlar 12 saat boyunca açık kalıyor (ürün tasarımına uygun).
- Okundu sayısı canlı değil; diğer cihazda görünmesi arka plan kontrolüne (30 sn) bağlı.

## Öneriler
- `name_key` için Türkçe-duyarlı küçük harf dönüşümü yapın (örneğin "İ"→"i", "I"→"ı" eşlemesi) veya okundu kimliğini isimden bağımsız, oturuma/cihaza bağlı bir kimlik ile tutun; önce karar verilmeli.
- `kayit.js`'e `yillik` için de açık ön seçim ekleyin (veya HTML'deki varsayılanın bilinçli olduğunu yorumla belgeleyin).
- Önizleme sekmelerine `aria-controls` ve `role="tabpanel"` ekleyin.
- Okundu sayacı için kısa aralıklı yenileme veya oturumlar arası canlı güncelleme düşünülebilir.

## Ekran görüntüleri (/home/user/kale-test/ajanlar/haiku-7/)
- `01-davet.png`: davet bağlantısıyla açılan giriş sayfası
- `02-giris-formu.png`: giriş formu, şifre kutuları doldurulmuş hâlde
- `04-panel-personel.png`: personel paneli (giriş sonrası)
- `06-tanitim-ust.png`: tanıtım sitesi üst bölüm (1366 px)
- `07-onizleme-sunucu.png`: "Sunucunun gördüğü" önizleme

Not: Plan kutuları kayıt formunun ikinci adımında olduğu için plan seçimi ekran görüntüsüyle değil DOM kontrolüyle doğrulandı.
