# Ajan 06: davet bağlantısı ve uçtan uca şifreleme

## Özet
Yönetici olarak "A06 Sifreleme 36775" şirketi açıldı, "Gizli maaş bilgisi 12345" içerikli bir duyuru ve bir mesaj eklendi. Sunucuya giden 296 isteğin (URL, gövde, başlık) ve API yanıtlarının hiçbirinde düz metin yok; personel davet bağlantısı olmadan içeriği göremiyor, bağlantıyla görebiliyor. Asıl sorun test kapısında: `#davet=` anahtarı, kapı yönlendirmesi sırasında `kilit.html?r=` sorgu parametresiyle sunucuya gidiyor. Ayrıca bozuk anahtar doğrudan bağlantıyla kaydediliyor ve arayüz bu durumu yanıltıcı gösteriyor.

## Bulunan hatalar

### [Yüksek] Test kapısı davet anahtarını sunucuya gönderiyor
- Adımlar: 1. Yeni tarayıcı bağlamında (kapı çerezi yok) `http://localhost:8600/giris.html#davet=...` adresini aç. 2. Ağ isteklerini izle.
- Beklenen: `#davet=` kısmı HTTP isteğine hiç girmemeli (`web/assets/crypto.js` yorumundaki tasarım).
- Olan: Kapı, sayfayı `kilit.html?r=<yol + hash>` ile yönlendiriyor. Hash `encodeURIComponent` ile sorguya kopyalanıyor ve GET isteğinin URL'sinde tam anahtar gidiyor:
  `GET /kilit.html?r=%2Fgiris.html%23davet%3DQTA2IFNpZnJlbGVtZSAzNjc3NQ.2Qi5j0PjCZByOd3z1cH0SEZ6G3n9tokGUQi7U7oCFME`
  Anahtar (DK) bu nedenle sunucu erişim günlüklerine ve ara katmanlara düşebilir. Aynı URL'deki anahtarla içerik çözülebilir.
- Kod: `web/assets/common.js:17` (`location.hash` ekleniyor) ve `web/assets/kapi.js:5`.
- Kanıt: `log-personel-davetli.json` ilk navigasyon isteği; `analiz-sonuc.json` (dk_istek).
- Not: Sunucu `Referrer-Policy: no-referrer` gönderdiği için bu ortamda Referer başlığı hiç gitmedi, Referer üzerinden sızıntı gözlenemedi. Sunucu günlüğünün gerçekten kaydedildiği doğrulanamadı (günlüğe erişim yok). Kapı yalnızca test kopyasında mı, canlı sitede de var mı, doğrulanamadı; ortak koddan geldiği için canlıda da olabilir.

### [Orta] Bozuk anahtar doğrudan bağlantıyla kaydediliyor, arayüz yanıltıcı mesaj veriyor
- Adımlar: 1. Yönetici bağlantısının DK kısmındaki 1 karakteri değiştir (`#davet=...2Qi5...` → `3Qi5...`). 2. Bu bağlantıyı aç, personel olarak gir. 3. Panelde içerikleri kontrol et.
- Beklenen: Anahtar doğrulanmadan saklanmamalı ya da açık bir uyarı verilmeli; "tüm duyurular okundu" gibi yanlış bir durum gösterilmemeli.
- Olan: `giris.js` `handleInvite` anahtarı doğrulamadan `kale.dk.<şirket>` altına kaydediyor. Panelde "1 içerik çözülemedi" uyarısı çıkıyor, ama aynı ekranda "Tüm duyurular okundu" ve "Henüz duyuru yok" yazıyor. Duyuru gizlenmiş, kullanıcıya gösterilmiyor.
- Kanıt: `log-bozuk-baglanti.json`; `analiz-sonuc.json`; ekran görüntüsü `p3-bozuk-personel.png`.
- Karşılaştırma: Anahtarı panelin "Anahtarı ekle" formuna yapıştırmak (`panel.js` key-form) bozuk anahtarı doğru reddediyor, hiçbir şey kaydedilmiyor (`yapistir_keys: []`).

### [Orta] Personel, anahtar parmak izini panelde doğrulayamıyor
- Adımlar: 1. Davet bağlantısıyla personel olarak giriş yap. 2. Panelde parmak izini ara.
- Beklenen: Personel, kendi anahtarının parmak izini (yöneticiyle karşılaştırmak için) panelde görebilmeli.
- Olan: Parmak izi yalnızca `giris.html` davet şeridinde (`#invite-fp`) gösteriliyor ve giriş sonrası kayboluyor. Personel panelinde `.fp` ya da parmak izi alanı yok (`davetli_fp_panel: null`). Yönetici tarafında iki yerde (Erişim kartı, Ayarlar) gösteriliyor.
- Kanıt: `p2-personel-davetli.png`; `analiz-sonuc.json`.

## Çalışan şeyler
- Düz metin kontrolü: Beş oturumda toplam 296 sunucu isteği (URL, gövde, başlıklar) tarandı. "12345", "Gizli", "maaş", "Maaş" ve yönetici parolası (`Yonetici-A06-Parola`, düz ve URL-kodlu biçimleriyle) hiçbirinde yok. Duyuru başlığı da ("Maaş duyurusu") şifreli gidiyor.
- `POST /api/items` ve `POST /api/messages` gövdeleri `iv` + `ct` (AES-GCM) biçiminde; `GET /api/items` ve `/api/messages` yanıtlarında düz metin yok (`ct` alanları).
- `#davet=` anahtarı: owner'ın DK değeri hiçbir `/api/` isteğinde ya da yanıtında yok. Sadece davetli oturumdaki kapı URL'sinde görüldü.
- Davetsiz personel: giriş yapıyor, ama içerik DOM'a gelmiyor ("1 şifreli içerik sizi bekliyor", "Bu cihazda şifreleme anahtarı yok"), `localStorage` anahtarı yok.
- Davetli personel: anahtar bağlantıdan alınıyor, `#` adres çubuğundan temizleniyor (`giris.html`), içerik ve mesaj çözülüp gösteriliyor ("Gizli maaş bilgisi 12345" görünüyor).
- Parmak izi eşleşmesi: Yönetici Erişim kartı ve Ayarlar `BD06-5A66-0B5C`; personel davet şeridi `BD06-5A66-0B5C`. Eşleşiyor.
- Bozuk anahtar parmak izi `6FA8-848A-5788` olarak farklı çıkıyor; yani parmak izi bozulmayı yakalıyor.
- Panelden bozuk anahtar yapıştırma reddediliyor (bkz. yukarıdaki Orta bulgu).

## Öneriler (hata olmayan iyileştirmeler)
- `kilit.html?r=` yönlendirmesinde `location.hash` kopyalanmamalı; kapıdan geçtikten sonra hash'i ayrıca (`sessionStorage` gibi) tutup geri yüklemek yeterli.
- `handleInvite` anahtarı kaydetmeden önce `/api/items` ile bir kayıt çözmeyi denesin (panel key-form'daki gibi); çözülemezse kaydetmesin.
- Personel panelinde (ve "çözülemedi" uyarısında) parmak izini göster ki yöneticiyle karşılaştırılabilsin.
- DK `localStorage`'da düz base64 olarak duruyor; XSS durumunda anahtar okunabilir. Oturum bazlı saklama ya da `CryptoKey` (extractable: false) değerlendirilebilir.
- Duyuru ve mesaj yanıtlarında "Yönetim" dışında yazar bilgisi ve zaman damgası düz metin (`author_role`, `created_at`). Metadata olarak kabul edilebilir, ama tasarımda belgelenmeli.

## Test notları
- Betikler, durum ve ekran görüntüleri: `/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-06/` (`p1-yonetici.js`, `p2-personel.js`, `p3-bozuk.js`, `analiz.js`, `analiz-sonuc.json`, `state.json`).
- Test şirketi: "A06 Sifreleme 36775". Şirket adı, plan ve kimlik doğrulama değerleri (auth_key, kdf_salt) düz metin gider; bunlar şifreleme kapsamı dışı, beklenen davranış.
- Kapı parolası istek gövdesinde düz metin (`/api/test-kapisi`); test kapısının kendi tasarımı, içerik kapsamında değil.
