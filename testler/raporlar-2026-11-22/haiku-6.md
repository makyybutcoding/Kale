# haiku-6 — Personel — Telefon arayüzü (390×844, deviceScaleFactor 2)

## Özet: 17 test, 14 geçti, 3 kaldı, 5 sorun (1 yüksek, 2 orta, 2 düşük)

Ekran görüntüleri: /home/user/kale-test/ajanlar/haiku-6/

## Testler

| # | Test | Beklenen | Sonuç | Durum |
|---|------|----------|-------|-------|
| 1 | Tanıtım sayfası yatay taşma (tüm sayfa, 390px) | scrollWidth ≤ 390 | 390 | GEÇTİ |
| 2 | Tanıtım üst menüsü (Nasıl çalışır / Paneller / Güvenlik / Fiyat / Sorular) | Telefonda erişilebilir menü | Bağlantılar gizli, menü düğmesi yok | KALDI |
| 3 | Başlık, tabela (ticker) animasyonu, hero | Düzgün görünüm | Düzgün | GEÇTİ |
| 4 | "Personelin gördüğü / Sunucunun gördüğü" geçişi | Sunucu görünümü açılır | Açılıyor, taşma yok | GEÇTİ |
| 5 | Fiyat kartları (Aylık / Yıllık) | Sığar, düğmeler okunur | Sığıyor | GEÇTİ |
| 6 | Sorular (SSS) açılır kapanır | Soru açılıp kapanır | Görsel olarak düzgün; kapanma davranışı tam doğrulanmadı | GEÇTİ (kısmi) |
| 7 | Alt bilgi (footer) | Bağlantılar ve telif | Düzgün; Paneller/Güvenlik/Fiyat var, Nasıl çalışır/Sorular yok | GEÇTİ |
| 8 | Giriş sayfası (yazılar, 6 haneli kutular) | Sığar, kutular düzgün | Sığıyor, 6 kutu düzgün, davet anahtarı kaydı görünüyor | GEÇTİ |
| 9 | Kayıt sayfası (Şirket hesabı aç) | Sığar | Sığıyor, taşma yok (kayıt gönderilmedi) | GEÇTİ |
| 10 | Panel alt sekmeleri: Genel, Duyurular, Toplantı, Veriler | Her biri doğru sayfayı açar | Dört sekme doğru sayfayı açıyor | GEÇTİ |
| 11 | Panel "Veriler" sayfası yatay taşma | scrollWidth ≤ 390 | 502 488 px; sayfa sığmıyor | KALDI |
| 12 | "Diğer" sekmesi yan menüyü açar (ilk kez) | Menü açılır | Açılıyor | GEÇTİ |
| 13 | Karartılmış alana dokununca menü kapanır | Kapanır | Kapanıyor | GEÇTİ |
| 14 | Veriler açıldıktan sonra "Diğer" sekmesine dokunmak | Menü açılır | Alt sekme çubuğu içerik tarafından kapatılıyor, dokunulamıyor | KALDI (sorun 11'in sonucu) |
| 15 | Okunmamış rozet (sekme ve yan menü) | Aynı ve doğru sayı | 5 ile başladı, bir duyuru okununca 4 oldu; sekme ve yan menü aynı | GEÇTİ |
| 16 | Duyuru okuma penceresi (alttan kart) ve kapatma | Alttan açılır, kapatılır | Alttan açılıyor, X ve "Kapat" düğmeleri çalışıyor | GEÇTİ |
| 17 | Koyu tema (giriş, panel, tanıtım) | Okunur, çizgiler görünür | Okunuyor, çizgiler ve rozetler görünüyor | GEÇTİ |

Dokunma hedefleri (ölçüm, yükseklik): alt sekmeler 58 px, "Personelin gördüğü" 48 px, "14 gün ücretsiz dene" 52 px, "Personel girişi" 52 px, "Hesap aç" 36 px, tema düğmesi 40 px, okuyucu kapatma (X) 40 px, "Yönetici girişi" bağlantısı 18 px.

## Bulunan sorunlar

### 1. [yüksek] Panel "Veriler" sayfasında yatay taşma, alt menü erişilemez oluyor
- Adımlar: Telefonda (390×844) panele gir, alt sekmeden "Veriler"e dokun. Veri kayıtlarından bazıları (ör. "S1 Uzun veri", başlığı ve gövdesi kesintisiz uzun "KKKK…"/"VVVV…" dizeleri) içerir.
- Beklenen: Uzun kelimeler kutu içinde kırılır, sayfa 390 px'e sığar, alt sekme çubuğu her zaman kullanılabilir.
- Gerçekleşen: document.documentElement.scrollWidth = 502 488. Görünüm alanı (innerWidth) 1560'a genişliyor, sayfa küçülerek taşıyor. Alt sekme çubuğu ekran dışına düşüyor ve "Diğer" sekmesine dokunulamıyor (Playwright: içerik alanı tıklamayı engelliyor). Kayıtlar kartların dışına taşıyor, "KKKK…" etiketi ve kısıtlı çip "Tümü" satırı da taşıyor.
- Kanıt: /home/user/kale-test/ajanlar/haiku-6/panel-veri.png. Aynı sonuç iki ayrı çalıştırmada üretildi.
- Olası neden (kaynak okuması, değiştirilmedi): /home/user/kale/web/assets/panel.css içinde `.records { grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)) }` ve `.record` için `min-width: 0` / `overflow-wrap` yok; `.chip` çipleri de sarılmıyor. Uzun kesintisiz bir dize grid öğesinin genişliğini zorluyor.
- Not: Bu kayıtlar başka testçilerin (sonnet) verisi; silinmedi.

### 2. [orta] Tanıtım sayfasında telefonda üst menü yok
- Adımlar: http://localhost:8090/ sayfasını 390 px genişlikte aç.
- Beklenen: Menü (Nasıl çalışır, Paneller, Güvenlik, Fiyat, Sorular) bir menü düğmesiyle açılabilir.
- Gerçekleşen: 880 px altında bağlantılar display:none ile gizleniyor (/home/user/kale/web/assets/landing.css, `@media (max-width: 880px) { .nav-links { display: none; } }`), yerine hamburger ya da başka bir düğme eklenmemiş. Alt bilgide Paneller, Güvenlik, Fiyat var; Nasıl çalışır ve Sorular yok. Sayfa kaydırmayla gezilebiliyor, yani kullanılabilirlik kaybı sınırlı.
- Kanıt: /home/user/kale-test/ajanlar/haiku-6/site-1.png, site-12.png (alt bilgi). İki kez ölçüldü: bağlantıların boyutu 0×0.
- Ayrım: Tasarım gereği olabilir, ama açıkça bir menü düğmesi yok; bu yüzden hata sayıyorum.

### 3. [orta] Okuma penceresinin kapatma düğmesi küçük
- Adımlar: Duyuru aç, sağ üstteki X düğmesine bak.
- Beklenen: En az ~44 px dokunma alanı.
- Gerçekleşen: 40×40 px. Alt "Kapat" düğmesi 52 px ve yeterli; ama X düğmesi küçük.
- Kanıt: /home/user/kale-test/ajanlar/haiku-6/okuyucu.png

### 4. [düşük] Bazı dokunma hedefleri küçük
- "Hesap aç" (tanıtım, üst) 36 px yükseklik; "Yönetici girişi" metin bağlantısı 18 px; tema düğmesi 40 px.
- Kanıt: ölçüm (yukarıdaki tablo), /home/user/kale-test/ajanlar/haiku-6/site-1.png, kayit-1.png

### 5. [düşük, kozmetik] Alt sekmede okunmamış rozeti simgenin üstüne biniyor
- Duyurular sekmesindeki kırmızı "5" rozeti megafon simgesinin üzerine biniyor.
- Kanıt: /home/user/kale-test/ajanlar/haiku-6/panel-giris-sonrasi.png

## Öneriler (kısa)
- Kayıt ve yazı kırma: `.record`, `.record h4`, `.record p`, `.chip` için `min-width: 0` ve `overflow-wrap: anywhere` ekle; `.records` grid'inde `minmax(min(260px,100%), 1fr)` kullan. Böylece tek bir uzun kayıt sayfayı bozmaz.
- Tanıtım: 880 px altında bir menü düğmesi (hamburger) ekle ya da en azından Nasıl çalışır ve Sorular bağlantılarını alt bilgiye ekle.
- Okuma penceresinin X düğmesini en az 44×44 yap.
- Dokunma hedeflerini 44 px'e çıkar ("Hesap aç", "Yönetici girişi").
- Rozeti simgenin köşesine hizala (konumlandırma).
