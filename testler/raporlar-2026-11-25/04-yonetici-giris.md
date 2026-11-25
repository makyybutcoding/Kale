# Ajan 04: yönetici girişi
## Özet
Yönetici sekmesinde (giris.html#yonetici) doğru/yanlış parola, kalan hak uyarısı, 4 yanlış denemede engel, şirket adı varyantları (büyük/küçük harf, fazla boşluk, İ/i), var olmayan ad, /api/companies/salt yanıtları, Enter ile gönderme ve parola göster/gizle test edildi. Genel durum iyi: giriş, engel, hesap varlığı sızıntısı yok, içerikler yeniden girişte çözülüyor. Tek somut hata, ilk yanlış denemede kalan hak uyarısının hiç çıkmaması; ayrıca kilit mekanizmasının kötüye kullanım riski doğrulanmadan not edildi.

Test hesapları: "A04 Deneme Lojistik" (30 dk engelli), "A04 Ikinci Sirket" (30 dk engelli), "A04 Ucuncu Sirket" (açık, içinde "A04 test duyurusu" adlı duyuru var).

## Bulunan hatalar
### [Düşük] İlk yanlış parolada kalan hak uyarısı yok
- Adımlar: 1. Var olan bir şirketin yönetici sekmesinde yanlış parola gir ve gönder. 2. Hata metnini oku. 3. Aynı denemeyi ikinci kez yap.
- Beklenen: 1. yanlıştan sonra "3 deneme hakkınız kaldı" (4 hakkın 1'i kullanıldı) uyarısı, 2. yanlıştan sonra "2 ... kaldı", 3. yanlıştan sonra "1 ... kaldı".
- Olan: 1. yanlışta yalnızca "Şirket adı veya yönetici parolası hatalı." çıkıyor. 2. yanlışta "2 deneme hakkınız kaldı; sonra hesabınız geçici olarak engellenir." ve 3. yanlışta "1 deneme hakkınız kaldı ..." çıkıyor. İki ayrı hesapta (A04 Deneme Lojistik, A04 Ikinci Sirket) aynı sonuç.
- Kanıt: betik `s2.js` ve `s5.js` çıktısı (IKINCI yanlis1 / yanlis2 / yanlis3); ekran görüntüsü `g3-yanlis1.png`, `ikinci-kilit.png`.

### [Orta] Şirket adını bilen herkes, parola bilmeden hesabı 30 dakika kilitleyebiliyor (doğrulanamadı: kademeli kilidin üst aşamaları)
- Adımlar: 1. Var olan bir şirketin adını (ör. "A04 Ikinci Sirket") bil. 2. Yanlış parolayla 4 kez giriş dene. 3. Doğru parolayla girmeyi dene.
- Beklenen: Kilit, hesap sahibini de korur; kötü niyetli kişi adı bilse bile hesabı kalıcı kilitleyemez (ya da bunun bir kurtarma yolu olur).
- Olan: 4. denemeden sonra "Bu hesap 30 dakika süreyle engellendi." Kilitliyken doğru parola da reddediliyor. Kilit, kayıtlı ile hiç kayıtlı olmayan ad için de aynı şekilde çalışıyor. Rehbere göre kilit 30 dk → 1 sa → 3 sa → 1 gün → 1 hafta → kalıcı diye kademeleniyor; 30 dakikanın ötesi test edilemediği için kalıcı kilit riski doğrulanamadı.
- Kanıt: `s3.js` çıktısı (YANLIS4, ENGEL SONRASI DOGRU), `s4.js` ve `s5.js` çıktısı; `g-engel-dogru.png`.

## Çalışan şeyler
- Doğru parola ile giriş çalışıyor; panel açılıyor, şirket adı görünüyor. Çıkış (`#logout`) giriş sayfasına dönüyor.
- Enter tuşu ile gönderme çalışıyor (`#o-pass` alanında Enter).
- Parola göster/gizle düğmesi çalışıyor (type password ↔ text).
- Şirket adı varyantları kabul ediliyor: "A04 DENEME LOJISTIK", "a04 deneme lojistik", "  A04   Deneme   Lojistik  ", "a04  ucuncu  sirket", "A04 UCUNCU SİRKET" (büyük İ) ve "A04 UCUNCU SIRKET". Harf farkı olan ad reddediliyor: "A04 Ucuncu Şirket" (ş) doğru parolayla bile girişe izin vermiyor.
- Yanlış parola mesajı ile var olmayan şirket mesajı aynı metin: "Şirket adı veya yönetici parolası hatalı." Hesap varlığı bu mesajdan sızmıyor.
- /api/companies/salt: var olan ve olmayan ad için aynı biçimde (HTTP 200, `{"kdf_salt": ...}`, 24 karakter base64). Büyük/küçük harf ve boşluk varyantları aynı salt'ı veriyor. Olmayan ad için salt her çağrıda aynı (deterministik); yani salt'a bakarak hesap varlığı anlaşılamıyor.
- Var olmayan şirket adında 4 yanlış denemeden sonra da aynı kilit mesajı çıkıyor (hesap varlığı sızmıyor).
- Kilit mesajı sonrası doğru parola da reddediliyor (kilit uygulanıyor).
- İçerik şifre çözümü: "A04 Ucuncu Sirket" içinde yazılan duyuru, sayfa yenilendikten sonra ve çıkış/yeniden girişten sonra görünüyor.

## Öneriler (hata olmayan iyileştirmeler)
- Kalan hak uyarısını ilk yanlış denemeden itibaren göster (ya da "4 hakkınızdan 3'ü kaldı" gibi her denemede aynı biçimde).
- Kilit mesajına kalan süreyi (dakika/saniye) ekle; "30 dakika" yerine kesin bitiş zamanı kullanıcıya daha yararlı olur.
- Kilit için IP tabanlı ve hesap tabanlı limitleri ayır; böylece adı bilen biri tek başına hesabı kilitleyemesin (kalıcı kilit aşamasında özellikle).
- Kalıcı kilit yerine, sahibinin doğrulanabileceği bir kurtarma yolu (ör. ana yöneticinin e-posta/kurtarma kodu) düşünülebilir.

## Teknik notlar
- Betikler ve ekran görüntüleri: /tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-04/ (s1.js–s7.js, lib.js, *.png)
- Tüm isteklerde X-Forwarded-For: 10.0.0.4 kullanıldı. Kaba kuvvet denemeleri toplam ~17 giriş isteği (30 sınırının altında). Saniyede 5 istek sınırı aşılmadı.
- Konsol 401/429 hataları beklenen yanıtlar (yanlış parola ve kilit); JavaScript sayfa hatası yok.
