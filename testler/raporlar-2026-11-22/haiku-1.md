# haiku-1 — Personel — Personel giriş akışı
## Özet: 17 test, 17 geçti, 1 sorun (düşük/orta)

## Testler

| # | Test | Beklenen | Sonuç | Durum |
|---|------|----------|-------|-------|
| 1 | Davet bağlantısını aç | "Davet anahtarı bu cihaza kaydedildi" bildirimi, parmak izi (D4AC-C69F-30E3), şirket adı "Test A.Ş." otomatik dolsun, adres çubuğunda #davet silinsin | Hepsi gerçekleşti. URL `giris.html` oldu, anahtar kaldırıldı | GEÇTİ |
| 2 | Ad + 6 hane (tek tek yazma) | 6. haneden sonra otomatik giriş, panel açılsın | 6. haneden sonra `panel.html`'e geçti, "Haiku Personel Bir" görünüyor | GEÇTİ |
| 3a | Şifreyi tek seferde yapıştırma (Ctrl+V) | Yapıştırma çalışsın | Kod yapıştırıldı, giriş yapıldı, panel açıldı | GEÇTİ |
| 3b | Geri silme ile önceki kutuya dönüş | Boş kutuda Backspace önceki kutuya dönsün ve temizlesin | Kutu 2 → 1 → 0 sırasıyla döndü, değerler temizlendi | GEÇTİ |
| 3c | Harf yazma | Harf kabul edilmesin | "a" ve "x" yazıldı, kutular boş kaldı | GEÇTİ |
| 4a | Ad boş | Anlamlı Türkçe hata | "Lütfen adınızı ve soyadınızı girin." | GEÇTİ |
| 4b | Ad tek harf ("H") | Anlamlı Türkçe hata | "Lütfen adınızı ve soyadınızı girin." | GEÇTİ |
| 4c | Şirket adı boş | Anlamlı Türkçe hata | "Lütfen şirket adını girin." | GEÇTİ |
| 4d | 5 haneli şifre | Anlamlı Türkçe hata | "Şirket şifresi 6 haneli olmalıdır." | GEÇTİ |
| 5a | "Yok Böyle Şirket", 1. deneme | "hatalı" mesajı | "Şirket adı veya şirket şifresi hatalı." | GEÇTİ |
| 5b | Aynı sahte şirket, 6 deneme daha (toplam 7) | "Çok fazla deneme" mesajı | 7. denemede "Çok fazla hatalı deneme. Birkaç dakika sonra tekrar deneyin." (HTTP 429) | GEÇTİ |
| 6a | Şirket "test a.ş." + doğru şifre | Giriş çalışsın | Panel açıldı | GEÇTİ |
| 6b | Şirket "  Test   A.Ş. " + doğru şifre | Giriş çalışsın | Panel açıldı | GEÇTİ |
| 7a | Çıkış yap | Giriş ekranına dönsün | `giris.html`'e döndü (`#logout` düğmesi, panelde) | GEÇTİ |
| 7b | Tekrar girişte şirket ve ad hatırlanması | Alanlar dolu gelsin | Ad: "Haiku Personel Bir". Şirket: "Test   A.Ş." (aşağıdaki sorun) | GEÇTİ |
| 7c | Davet anahtarı cihazda kalması | Yeniden girişte içerikler okunsun | Panel açıldı, duyurular çözüldü ("S1 Normal duyuru ğüşıöçİ"), "çözülemedi" uyarısı yok. localStorage'da `kale.dk.test a.ş.` anahtarı duruyor | GEÇTİ |

## Bulunan sorunlar

### 1. Hatırlanan şirket adı ham girdiyi saklıyor — önem: düşük/orta
- **Adımlar:** Test 6b'de şirket "  Test   A.Ş. " olarak girildi ve giriş yapıldı. Çıkış yapılınca şirket alanı "Test   A.Ş." (iç boşluklar üç katına çıkmış hâlde) gösteriyor.
- **Beklenen:** Hatırlanan şirket adı normalize edilmiş, kanonik hâliyle ("Test A.Ş.") görünmeli. Ya da en azından kayıtlı değer giriş ekranında temiz görünmeli.
- **Gerçekleşen:** `kale.lastCompany` ham girdiyi saklıyor. Giriş sunucu tarafında normalize edildiği için işlev bozulmuyor; sorun yalnızca görünüm ve veri tutarlılığı.
- **Kanıt:** Test 7 çıktısı: `hatirlananSirket: "Test   A.Ş."`. Ekran görüntüsü: `/home/user/kale-test/ajanlar/haiku-1/07a-cikis-sonrasi-giris.png`.

## Notlar (hata değil)
- Yanlış şirket denemelerinde konsolda 401 ve son denemede 429 hata kayıtları oluşuyor. Beklenen davranış.
- Davet bildirimi ve parmak izi yalnızca davet bağlantısıyla açıldığında görünüyor; sayfa yeniden yüklendiğinde veya çıkış sonrası görünmüyor. Anahtar yerelde kaldığı için içerikler okunuyor. Tasarım gereği olabilir.
- `Ayarlar` menüsü personelde gizli (`owner-only`). Doğru davranış.
- Test A.Ş.'de hatalı şifre denemesi yapılmadı. Sahte şirket dışında deneme yapılmadı. Doğrulama testleri de "Doğrulama Yok A.Ş." adıyla yapıldı.

## Ekran görüntüleri (`/home/user/kale-test/ajanlar/haiku-1/`)
01-davet-acildi.png, 02-personel-girisi.png, 03a-giris-ekrani.png, 03b-geri-sil-sonrasi.png, 03c-yapistirma-sonrasi.png, 04a-ad-bos.png, 04b-ad-tek-harf.png, 04c-sirket-bos.png, 04d-bes-hane.png, 05a-sahte-sirket-1-deneme.png, 05b-sahte-sirket-7-deneme.png, 06-kucuk-giris.png, 06-bosluklu-giris.png, 07a-cikis-sonrasi-giris.png, 07b-yeniden-giris-icerik.png
(07a-cikis-sonrasi.png bir hata ayıklama denemesinden kalan, işlevsel olmayan bir ara kayıttır.)

## Öneriler
- Şirket adını kaydetmeden önce boşlukları daraltıp kırparak normalize et (`"  Test   A.Ş. "` → `"Test A.Ş."`).
- Hatırlanan şirket adını giriş ekranında da normalize edilmiş biçimde göster.
