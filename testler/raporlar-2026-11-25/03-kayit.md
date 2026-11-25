# Ajan 03: kayit (şirket hesabı açma)

## Özet
`/kayit.html` akışı (2 adım, X-Forwarded-For: 10.0.0.3, şirket adları "A03 " ile başlıyor) uçtan uca test edildi: adım 1 doğrulamaları, ad kuralları (uzunluk, Türkçe karakterler, büyük/küçük ve I/ı/İ/i varyantları), parola kuralları, plan parametresi, geri dönüş, onay kutusu, çift tıklama ve kayıt sonrası panel/rol kontrolü. Genel durum iyi: kayıt akışı beklenen şekilde çalışıyor ve ad eşleşme kuralı büyük/küçük ve I/ı/İ/i varyantlarını yakalıyor. Bununla birlikte Unicode normalizasyonu eksik olduğu için görsel olarak aynı iki şirket açılabiliyor (aşağıdaki Orta bulgu).

## Bulunan hatalar
### [Orta] Aynı görünümlü şirket adı NFC/NFD farkıyla iki kez kaydedilebiliyor
- Adımlar: 1. Şirket adı "A03 Şölen Ltd" (ö, ş NFC biçiminde) ile hesap aç, başarılı. 2. Yeni tarayıcı bağlamında, "Ş" harfi NFD biçiminde (S + U+0327 birleşik cedilla) "A03 Şölen Ltd" yaz ve aç.
- Beklenen: İkinci kayıt "Bu isimde bir şirket zaten kayıtlı." ile reddedilmeli; iki ad görsel olarak aynı.
- Olan: İkinci kayıt da başarılı oldu (`/api/me` ikisi için de `company: "A03 Şölen Ltd"` döndü, panele yönlendi). Sunucudaki `name_key` (src/lib.rs, `name_key`) yalnızca boşluk ve büyük/küçük harf/I-İ-ı eşlemesi yapıyor; Unicode normalizasyonu (NFC) uygulamıyor.
- Kanıt: `c2.js` çıktısı: "C2 NFC ... url:panel.html#genel" ve "C3 NFD ... url:panel.html#genel". Not: Birleşik karakterlerle "İ" (I + U+0307) gibi biçimler de aynı yoldan eşleşmez; bu varyant test edilmedi (doğrulanamadı).

### [Düşük] 2–64 karakter ihlali adım 2'de gösteriliyor, kullanıcı adım 1'e dönmüyor
- Adımlar: 1. Adım 1'de şirket adını 74 karakter yap (`fill` maxlength'i uyguladığı için UI ile yazılamaz; değer programatik olarak atanır). 2. "Devam et", ardından onay kutusunu işaretle ve "Şirket hesabını oluştur".
- Beklenen: Sunucu hatası ("Şirket adı 2–64 karakter olmalıdır.") alanın bulunduğu 1. adımda, ad alanına odaklanarak gösterilmeli (409 çakışmada olduğu gibi).
- Olan: Hata 2. adımdaki `#err2` alanında gösteriliyor; kullanıcı 2. adımda kalıyor ve ad alanına ulaşmak için elle "Geri" demek zorunda.
- Kanıt: `b.js` çıktısı: "B1 gönderilen ad uzunluğu: 74", "B1 74 kar. ad gönderim err2: Şirket adı 2–64 karakter olmalıdır. | url: kayit.html". Hata metni için betik çıktısı esas alındı; ekran görüntüsü (/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-03/b-uzun-ad.png) bu adımda hata yerine panel gösterdiği için bu bulguyu desteklemez (önceki, `fill` ile yapılan denemeye ait).

## Çalışan şeyler
- Adım 1 doğrulamaları: boş ad, 1 karakter ve yalnızca boşluk → "en az 2 karakter"; 9 karakterlik parola → "en az 10 karakter"; eşleşmeyen parolalar → "Parolalar birbiriyle eşleşmiyor."; boş parola → parola hatası. Hiçbiri 2. adıma geçirmiyor.
- Ad uzunluğu: UI alanı 64 karakterde durdu (yazarak girişte). Sunucu API'de 65 ve 1 karakterlik adları 400 ile reddetti; 64 karakterlik ad kabul edildi.
- Onay kutusu işaretlenmeden gönderim engelleniyor ("Devam etmek için onay kutusunu işaretleyin."), sunucuya POST gitmiyor.
- Geri dönüş: 2. adımdan "Geri" ile 1. adıma dönülüyor; ad alanı korunuyor (parola alanı da dolu kalıyor).
- Plan: `?plan=aylik` aylık planı seçili açıyor ve kayıt `plan: "aylik"` olarak kaydediliyor; `?plan=yillik` yıllık seçili; geçersiz `?plan=bozuk` varsayılan olan yıllığa düşüyor. Varsayılan yıllık, periyot 30 dk varsayılanı; 60 dk seçimi `period: 3600` olarak kaydediliyor.
- Türkçe karakterli ad ("A03 Çağlar Öğretmen Şirketi İÖ Ltd") olduğu gibi kaydediliyor ve panelde görünüyor.
- Büyük/küçük ve I/ı/İ/i varyantları: ilk kayıt "A03 İKİ LTD"; sonra "a03 iki ltd", "A03 IKI LTD", "a03 ıkı ltd" ve "  A03   İKİ   LTD  " (fazla boşluk) hepsi "Bu isimde bir şirket zaten kayıtlı." ile reddedildi; 409 sonrası kullanıcı 1. adıma dönüyor, hata ad alanının üstünde ve POST sayısı 1 (yalnızca ilk kayıt).
- Çift tıklama: "Şirket hesabını oluştur" düğmesine çift tıklamada sunucuya tek POST gitti; düğme gönderim sırasında devre dışı kalıyor.
- Kayıt sonrası: `panel.html#hosgeldin` açılıyor ("Şirket hesabınız hazır!" bildirimi). `/api/me` → `role: "owner"`, `display_name: "Yönetim"`; panelin alt kısmında "Ana yönetici" etiketi görünüyor; `.owner-only` menü öğeleri görünür.
- Konsolda beklenmeyen JS hatası yok (400 yanıtları yalnızca reddedilen API isteklerinde).

## Öneriler (hata olmayan iyileştirmeler)
- Ad eşleştirmesinde `name_key` içinde NFC normalizasyonu (ör. `unicode-normalization` crate'i) uygulanırsa, görsel olarak aynı adların çakışması engellenir; mevcut kayıtlar için `migrate_name_keys` ile birlikte çalıştırılmalı.
- İstemci tarafında ad uzunluğu üst sınırı ve sunucunun döndürdüğü "2–64" hatası, ilgili alanın olduğu adıma (1. adım) yönlendirilmeli.
- Parola alanında 10 karakter kuralı istemcide `minlength` ile var; sunucu tarafında parola uzunluğu kontrolü `auth_key` (istemci türetimi) üzerinden dolaylı; bu test edilmedi.

## Test notları (test verisi)
- Test sırasında oluşturulan şirketler (kendi ad kuralıma uygun, "A03 " ile başlıyor): "A03 " + 60×X (64 karakter), "A03 bbb…" (64 karakter), "A03 Çağlar Öğretmen Şirketi İÖ Ltd", "A03 İKİ LTD", "A03 Çift Tık Ltd", "A03 Aylik Plan Ltd", "A03 Aylik Kontrol Ltd", "A03 Şölen Ltd" (NFC) ve "A03 Şölen Ltd" (NFD).
- Doğrulanamadı: aynı anda iki eşzamanlı isteğin yarış koşulu (sunucuda unique ihlali yakalanıyor gibi görünüyor, ama test edilmedi); `/api/settings` GET yanıtı boş döndü, neden olduğu incelenmedi.
- Sunucu, depo dosyaları ve yapılandırma değiştirilmedi; yalnızca test betikleri ve ekran görüntüleri ajan-03 klasöründe.
