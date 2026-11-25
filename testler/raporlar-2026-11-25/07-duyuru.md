# Ajan 07: duyuru

## Özet
Yönetici olarak duyuru ekleme (normal, "önemli", 300 karakter başlık, 500 karakterlik boşluksuz kelime, emoji, satır sonları, boş başlık), liste ve okuma penceresi, silme (vazgeç / sil) test edildi. Personel olarak davet bağlantısıyla girilip okundu sayımı ve okunmamış göstergesi test edildi. Ana akış çalışıyor; okundu sayımı tekrar açmada artmıyor. Tek bulgu, başlık alanının 140 karakterde sessizce kesilmesi (sunucu 300 karakteri kabul ediyor).

Test şirketi: "A07 Duyuru Test 63446". Tüm kayıtlar bu şirkette.

## Bulunan hatalar
### [Düşük] Başlık alanı 140 karakterde sessizce kesiyor, sunucu 300 karakteri kabul ediyor
- Adımlar: 1. Yönetici olarak Duyurular > Yeni duyuru. 2. Başlığa 300 karakter yazın (ör. "A07 " + 296 "L"). 3. Yayınla.
- Beklenen: Ya 300 karakter kabul edilir ya da alan sınırı açıkça gösterilir (ör. sayaç veya uyarı).
- Olan: `#f-title` üzerinde `maxlength="140"` var. Klavye ve `fill` ile giriş 140 karakterde kesiliyor, uyarı yok. Alanın değeri JS ile doğrudan 300 karaktere ayarlanıp yayınlandığında duyuru 300 karakter başlıkla kaydedildi ve listede görünüyor. Yani sınır yalnızca arayüzde ve sessiz.
- Kanıt: `/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-07/liste-tam.png` (140 karakterlik "U" başlık), `.../ajan-07/personel-liste-1.png` (300 karakterlik "L" başlık, personel tarafında da görünüyor).

## Çalışan şeyler
- Normal duyuru oluşturma: başlık ve çok satırlı gövde kaydedildi, Türkçe karakterler (ğüşıöç ÇĞ) doğru.
- "Önemli" işaretli duyuru: listede "Önemli" etiketi ve okuma penceresinde işaret görünüyor.
- Emoji (🚀🔐✅ 😀🎉) başlıkta ve gövdede doğru görüntüleniyor. CRLF ve boş satırlar içeren gövde kaydedildi.
- 500 karakterlik boşluksuz gövde kaydedildi; listede satır kırılıp taşmadan kısaltılarak gösteriliyor.
- Boş başlık: tarayıcının zorunlu alan uyarısı çıkıyor, diyalog açık kalıyor, kayıt oluşmuyor.
- Liste: en yeni üstte, "önemli" etiketi, zaman, "Yönetim" ve "N kişi okudu" bilgisi görünüyor.
- Okuma penceresi (`#reader`): başlık, tarih, okundu sayısı, "Bu cihazda çözüldü" bilgisi, Sil ve Kapat düğmeleri çalışıyor. Konsolda sayfa hatası (JS HATASI) gözlenmedi.
- Silme: "Vazgeç" kayıtı silmiyor; "Sil" onayından sonra duyuru listeden kalkıyor. Onay metni "Herkes için kalıcı olarak kaldırılır, geri alınamaz." şeklinde.
- Okundu sayımı (yönetici tarafı): personel "A07 Normal duyuru"yu üç kez açtı; yöneticide "1 kişi okudu" görünüyor. Önemli duyuru personel tarafından açılmadığı için "0 kişi okudu".
- Okunmamış göstergesi: personel girişinde "Duyurular" menüsünde 6 rozeti ve "6 okunmamış duyuru" yazısı çıktı. Normal duyuru bir kez açılınca rozet 5'e düştü.
- Aynı personelin aynı duyuruyu tekrar açması (aynı oturumda ve sayfa yenilemesinden sonra) sayıyı artırmıyor; personel tarafında rozet 5'te kaldı.

## Doğrulanamadı
- Personel tarafında "Önemli" etiketinin görünümü ve "Önemli" duyurunun okundu olarak işaretlenmesi: personel bu duyuruyu açmadı, o yüzden test edilmedi.
- Birden fazla personelin aynı duyuruyu açtığında sayının her kişi için bir kez artması: tek personel ile test edildi (2+ kişi test edilmedi).
- Silinen duyurunun personel tarafında listeden kalkması: yönetici tarafında doğrulandı, personel tarafında kontrol edilmedi.

## Öneriler (hata olmayan iyileştirmeler)
- Başlık alanına karakter sayacı ekleyin (ör. "42/140"); sınır aşıldığında sessiz kesme yerine uyarı verin.
- Personel "Genel bakış" ekranındaki "Son duyurular" yalnızca birkaç kaydı gösteriyor; "Tümü" bağlantısı olduğu için sorun değil, ama önemli duyurular bu listede öne çıkarılabilir.
- Gövde metninde satır sonları liste önizlemesinde tek satıra düşüyor; önizlemede ilk satır ya da kısaltılmış metin tercih edilebilir.
- Rehberdeki kapı parolası satırı depoda kaldırılmış (görev mesajına yönlendiriyor). Bu test kapı parolasını daha önce rehberden okuyarak kullandı.
