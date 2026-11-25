# haiku-3 — Personel — Şirket verileri (bilgi bankası)
## Özet: 16 test, 13 geçti, 2 sorun (kart/mobil taşma), 1 doğrulanamadı, 1 atlandı, 1 not

Notlar: Test A.Ş.'de yalnızca personel olarak okuma/arama yapıldı; hatalı şifre, personel çıkarma, şifre yenileme ve süre ayarı denenmedi. Test sırasında iki kayıt vardı ("S1 Uzun veri", "S1 Telefon listesi"); yaklaşık 8 dakika boyunca yeni kayıt eklenmedi, iki kez yenileyip bakıldı.

## Testler

| # | Test | Beklenen | Sonuç | Durum |
|---|------|----------|-------|-------|
| 1 | Giriş (davet + ad + 6 hane) | Panel açılır | Altıncı hane girilince otomatik gönderildi, `panel.html` açıldı | GEÇTİ |
| 2 | Şirket verileri: kart ve kategori etiketleri | Kartlar ve etiketler görünür | 2 kart, "İletişim" ve uzun "K…" etiketi görünüyor | GEÇTİ |
| 3 | Arama "İLETİŞİM" (büyük harf, Türkçe İ) | "iletişim" kaydı bulunur | "S1 Telefon listesi" bulundu | GEÇTİ |
| 4 | Arama "TELEFON" / "telefon" | Kayıt bulunur | Bulundu | GEÇTİ |
| 5 | Kısmi kelime "tel" | Kayıt bulunur | "S1 Telefon listesi" bulundu | GEÇTİ |
| 6 | Arama "ILETISIM" (ş yerine s) | Tasarıma bağlı (not, aşağıya bak) | Sonuç yok | NOT |
| 7 | Arama "ı / I" farkı | "ı" içeren kayıtta eşleşir | Testte ı içeren veri kaydı yok; kod (tr-TR) doğru görünüyor | DOĞRULANAMADI |
| 8 | Yazarken odak ve imleç (harf harf "Ahmet", ortaya "e" ekleme) | Odak ve imleç yerinde kalır | Odak korundu, değer doğru, imleç yerinde | GEÇTİ |
| 9 | Kategori çipleri (Tümü / KKKK… / İletişim) | Her çip doğru kaydı gösterir | Doğru filtrelendi | GEÇTİ |
| 10 | Arama + kategori birlikte ("telefon" + İletişim) | Kesişim | "S1 Telefon listesi" | GEÇTİ |
| 11 | Sonuç yok ("xyzqw") | "Sonuç bulunamadı" mesajı | Mesaj görünüyor | GEÇTİ |
| 12 | Kayıt detayı: satır sonları | Satır sonları korunur | "Ahmet: 0555 111 / Şule: 0555 222" iki satır, pre-wrap | GEÇTİ |
| 13 | Kopyala düğmesi | Pano: "başlık\n\nİçerik" | Pano: "S1 Telefon listesi\n\nAhmet: 0555 111\nŞule: 0555 222" | GEÇTİ |
| 14 | Personel: POST /api/items | 403 | 403 "Bu işlem yalnızca yöneticilere açıktır." | GEÇTİ |
| 15 | Personel: DELETE /api/items/999999 | 403 (var olmayan kimlik, veriye dokunulmadı) | 403 | GEÇTİ |
| 16 | Boş durum ("Henüz kayıt yok") | Kayıt yokken görünür | Başlangıçta kayıtlar vardı, test edilemedi | ATLANDI |

Ek kontrol: Uzun kategori ve içerik kartlarda taşıyor (aşağıdaki sorun 1 ve 2). Okuyucu penceresinde metin düzgün kırılıyor.

## Bulunan sorunlar

**1. Kart içeriği kart kutusunu taşıyor — orta**
- Adımlar: Şirket verileri > "S1 Uzun veri" kartı (kategori: 40 karakterlik kesintisiz metin, içerik: uzun kesintisiz dizi). Masaüstü 1366px.
- Beklenen: Etiket ve metin kart içinde kalır (kesilir veya kırılır).
- Gerçekleşen: Etiket kart kenarını aşıyor ve kesiliyor. Ölçüm iki kez tekrarlandı: kart genişliği 333px, içerik genişliği 370px.
- Kanıt: /home/user/kale-test/ajanlar/haiku-3/04-veriler.png

**2. Telefon genişliğinde yatay kaydırma — orta**
- Adımlar: 390px genişlikte panel, Şirket verileri.
- Beklenen: Yatay kaydırma olmaz (16px kenar boşluğu, taşma yok).
- Gerçekleşen: Sayfa yatay kayıyor (ölçüm: taşma 500 bin px). Kategori çipleri ve kartlar ekranın dışına taşıyor; "Uzun veri" kartının içeriğine kaydırmadan ulaşılamıyor.
- Kanıt: /home/user/kale-test/ajanlar/haiku-3/08-mobil-veriler.png
- Kök neden (kod, panel.css/panel.js): `.records` grid öğeleri ve çip satırı `min-width:0` ve `overflow-wrap` almıyor; kesintisiz uzun metinler kutuyu genişletiyor.

**3. Kategori araması "Genel" etiketi bulmuyor — düşük (kod incelemesi, canlı doğrulanmadı)**
- Kategorisi olmayan kayıt "Genel" etiketiyle görünür ve kategori filtresinde "Genel" sayılır (panel.js viewVeri), ama metin araması `${title} ${body} ${category}` ile yapılıyor; "genel" araması bu kaydı bulmaz.
- Canlı doğrulanmadı: Test A.Ş.'de kategorisiz kayıt yok ve yönetici kayıt eklemedi.

## Öneriler (kısa)
- Kart ve çip CSS'ine `overflow-wrap:anywhere`, `min-width:0`, etiket için `max-width` ekleyin (sorun 1 ve 2).
- Arama metnine kategori varsayılanını ("Genel") dahil edin (sorun 3).
- Türkçe karaktersiz arama ("iletisim" → "İletişim") isteğe bağlı: ürün kararı olarak not düşüldü, hata sayılmadı (madde 6).
- "Ekran görüntüsü zaman aşımı" yaşandı; kök neden test tarafında: altıncı hane girilince giriş otomatik gönderiliyor ve sayfa geçişi ekran görüntüsüyle çakışıyor. Ürün hatası değil, ancak altı hane sonrası otomatik gönderim beklenmedik olabilir.

## Ekran görüntüleri (/home/user/kale-test/ajanlar/haiku-3/)
- 01-davet.png (davet sayfası)
- 04-veriler.png (kartlar, taşma)
- 05-sonuc-yok.png ("Sonuç bulunamadı")
- 06-okuyucu.png (kayıt detayı, satır sonları)
- 07-uzun-okuyucu.png (uzun kayıt detayı)
- 08-mobil-veriler.png (390px yatay taşma)
