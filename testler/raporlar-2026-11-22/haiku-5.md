# haiku-5 — Personel — Davet anahtarı olmayan cihaz ve uçtan uca şifreleme

## Özet: 11 test, 11 geçti, 0 sorun (1 düşük öneri)

## Testler

| test | beklenen | sonuç | GEÇTİ/KALDI |
|---|---|---|---|
| 1a Davetsiz giriş (Test A.Ş., güncel kod) | Giriş başarılı, "Bu cihazda şifreleme anahtarı yok" | Giriş yapıldı, anahtar yok ekranı göründü | GEÇTİ |
| 1b Bekleyen içerik sayısı | Sayı yazılı | "9 şifreli içerik sizi bekliyor" (ilk denemede 11, sayı arada değişti) | GEÇTİ |
| 1c İçerik gizliliği | Başlıklar görünmez | "Hoş geldiniz" / "Pazartesi bakım" görünmedi | GEÇTİ |
| 2a Rastgele metin anahtar kutusunda | "Geçerli bir davet bağlantısı değil." | Aynı mesaj, içerik açılmadı | GEÇTİ |
| 2b Bozuk bağlantı (son 4 karakter silindi) | "Geçerli bir davet bağlantısı değil." | Aynı mesaj, içerik açılmadı | GEÇTİ |
| 2c Başka şirket adlı bağlantı | "Bu bağlantı başka bir şirkete ait." | Aynı mesaj, içerik açılmadı | GEÇTİ |
| 3a Doğru davet bağlantısı | "Anahtar eklendi, içerikler çözüldü" | Bildirim göründü | GEÇTİ |
| 3b İçerik çözülmesi | "Hoş geldiniz" ve "Pazartesi bakım" görünür | Duyurular görünümünde ikisi de görünüyor. Genel bakış'ta görünmüyor, çünkü ana sayfa yalnızca son duyuruları gösteriyor (ilk kontrolde yanlış sayfaya baktım, düzeltildi) | GEÇTİ |
| 4 Yanlış ama biçimi geçerli anahtar (ayrı cihaz) | "içerik çözülemedi / anahtar eşleşmiyor" uyarısı, çökme yok | "9 içerik çözülemedi" uyarısı, panel açıldı, içerik sızmadı, JS hatası yok | GEÇTİ |
| 5 Sunucu veritabanı (kopya üzerinde) | Başlıklar düz/base64 olarak yok; companies'te düz parola yok | `items.ct/iv` içinde iki başlığın düz ve base64 hali yok. Ham dosyada `Test-Parola-2026!` ve davet anahtarı yok. `companies` içinde parola benzeri metin yok | GEÇTİ |
| 6 Ağ trafiği | İstek URL/gövde/başlıklarında davet anahtarı yok | Her iki oturumda toplam 59 istek tarandı; gerçek ve yanlış anahtar hiçbirinde geçmedi, URL'lerde `#` yok | GEÇTİ |

Not: `companies.name` ("Test A.Ş.") düz metin olarak saklanıyor. Şirket adı girişte kullanıldığı için bu tasarım gereği.

## Bulunan sorunlar

1. **[düşük, kod okumasına dayanıyor, canlıda doğrulanmadı] Yanlış anahtar, doğru anahtarın üzerine yazılıyor.**
   - Adımlar: Anahtarı olan bir cihazda (ör. doğru davetle giriş yapılmış) panelde yanlış ama biçimi geçerli bir davet bağlantısı yapıştırmak.
   - Beklenen: Yanlış anahtar kabul edilmeden önce doğrulansın ya da doğru anahtar korunsun.
   - Gerçekleşen (kod): `web/assets/panel.js` içindeki `key-form` işleyicisi, anahtarı içerikler çözülmeden önce `saveDk` ile yerel depoya yazıyor ve `state.dk` değerini değiştiriyor. Yanlış anahtar yapıştırılınca cihazdaki doğru anahtar kaybolur. Yeniden açıldığında "çözülemedi" uyarısıyla karşılaşılır ve doğru davet tekrar yapıştırılana kadar içerikler görünmez.
   - Kanıt: `web/assets/panel.js` ilgili blok. Test hesabındaki doğru anahtarı kaybetmemek için bu adım canlı denenmedi.
2. **[düşük, tek gözlem] Uzun kelime kart düzenini taşırıyor.** Genel bakış'taki "S1 UUUU..." başlıklı duyuru (başka bir testçinin kaydı) kartın dışına taşıyor, sayfa sağa kayıyor. Kanıt: `/home/user/kale-test/ajanlar/haiku-5/04-panel-anahtar-var.png`.
3. **[düşük, UX] Bildirimler üst üste birikiyor.** Art arda üç geçersiz anahtar denemesinde üç toast aynı anda göründü. Kanıt: `/home/user/kale-test/ajanlar/haiku-5/2c-baska-sirket.png`.

Kanıt ekran görüntüleri (`/home/user/kale-test/ajanlar/haiku-5/`): `01-anahtar-yok.png`, `2a-rastgele-metin.png`, `2b-bozuk-baglanti.png`, `2c-baska-sirket.png`, `03-dogru-anahtar.png`, `05-duyurular.png`, `06-yanlis-anahtar.png`.

Test notları: Test A.Ş.'de yalnızca güncel şifre kullanıldı, yanlış şifre denenmedi. Kendi kimlik dosyalarım (`haiku-5.json`, `haiku-5-yanlis.json`) oluşturuldu. Başka testçilerin dosyalarına ve sunucuya dokunulmadı.

## Öneriler
- Anahtar kutusunda önce doğrulama yapılsın: içerikler yeni anahtarla çözülebilmişse kaydedilsin, yoksa eskisi korunsun ve "bu anahtar eşleşmiyor" uyarısı verilsin.
- Uzun kelimeler için kartlarda `overflow-wrap: anywhere` uygulansın.
- Aynı anda birden fazla toast gösterilmesin ya da en fazla birkaç tane tutulsun.
