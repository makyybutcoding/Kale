# Ajan 08: Toplantılar

## Özet
Yönetici olarak "A08 Saat Testi 4949" şirketini açıp 8 toplantı planladım (yarın, bugün +1 sa, bugün -1 sa (60 ve 120 dk), geçen hafta, gelecek yıl, gece yarısı, tarih/saat boş). Yaklaşan/Geçmiş ayrımı, genel bakıştaki sayaç ve liste, sıralama, süre/yer alanları, silme ve yeniden yükleme sonrası kalıcılık çalışıyor. Ancak toplantılar saat dilimi bilgisi saklanmadan yerel saat olarak kaydedildiği için, aynı toplantı farklı saat dilimindeki tarayıcılarda farklı kategoriye düşüyor (Europe/Istanbul'da Geçmiş, America/New_York'ta Yaklaşan). Ayrıca yıl bilgisi gösterilmiyor.

Test ortamı: http://localhost:8600, X-Forwarded-For 10.0.0.8, tarayıcı saati Europe/Istanbul (18:55 civarı) ve America/New_York (10:56 civarı, aynı anda).

## Bulunan hatalar
### [Yüksek] Toplantının Yaklaşan/Geçmiş durumu saat dilimine göre değişiyor (saat dilimi saklanmıyor)
- Adımlar: 1. Europe/Istanbul bağlamında yönetici olarak giriş yap. 2. Bugün 17:55 (1 saat önce, 60 dk) toplantı oluştur. 3. Toplantılar sayfasına bak (Geçmiş'te, "Geçti" etiketiyle). 4. Aynı hesabı America/New_York bağlamında aç ve toplantılar sayfasına bak.
- Beklenen: Toplantı mutlak bir an olarak kaydedilmeli; her iki tarayıcıda da aynı şekilde (Geçmiş) görünmeli. Ya da en azından kullanıcıya zaman dilimi uyarısı gösterilmeli.
- Olan: Istanbul'da M3 "Geçti" (Geçmiş). New York'ta M3 "Bugün" etiketiyle Yaklaşan listesinde ve genel bakıştaki sayaç 5'ten 6'ya çıktı. Toplantı duvar saati olarak "17:55" kaydedildiği için New York tarayıcısı bunu kendi yerel saatinde 17:55 sayıyor (Istanbul'da 17:55 olan an, NY'de ~05:55'ti). Görünen saat her iki tarafta da aynı (17:55), bu yüzden kullanıcı tutarsızlığı fark etmiyor.
- Kanıt: Istanbul genel bakış sayacı "5 Yaklaşan toplantı"; NY "6 Yaklaşan toplantı". Liste çıktısı: Istanbul `M3 ... past:true "Geçti"`, NY `M3 ... past:false "Bugün"`. Kaynak: `web/assets/panel.js` `meetingTime()` (`new Date("YYYY-MM-DDTHH:MM")` yerel saat olarak yorumlanıyor) ve `upcoming()`/`meetingEntry()`. Ekran görüntüleri: `/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-08/s3-toplanti-ist.png`, `.../s3-toplanti-ny.png`.

### [Orta] Yıl gösterilmiyor; gelecek yılki toplantı bu yılki gibi görünüyor
- Adımlar: 1. Europe/Istanbul bağlamında 2027-11-25 09:00 toplantısı oluştur. 2. Toplantılar sayfasını aç.
- Beklenen: Tarih yılı ile birlikte (ör. "25 Kasım 2027 Perşembe") gösterilmeli.
- Olan: Tarih kutusunda "KAS 25" ve meta satırında "25 Kasım Perşembe 09:00 · 240 dk" yazıyor; yıl yok. Aynı biçim okuyucu penceresinde (`fmtDate`) de kullanılıyor. Bugünkü 25 Kasım ile karışabilir.
- Kanıt: `s3-toplanti-ist.png`; DOM metni `LISTE` çıktısı, "M6 Gelecek yıl" satırı. Kaynak: `web/assets/panel.js` `fmtDate()` ve `relDay()` (yıl parametresi yok).

### [Düşük] Tarih/saat boşken gönderimde mesaj İngilizce ve tutarsız
- Adımlar: 1. Toplantı planla'yı aç. 2. Başlığı gir, tarih alanını boşalt, "Yayınla"ya bas.
- Beklenen: Türkçe, uygulamanın dilinde bir uyarı ("Lütfen tarih ve saat seçin.").
- Olan: Tarayıcının kendi doğrulama balonu çıkıyor: "Please fill out this field." Form kapanmıyor (doğru) ama mesaj İngilizce. Uygulamanın kendi Türkçe uyarısı (`Lütfen tarih ve saat seçin.`) yalnızca native doğrulama atlatılınca görünüyor, yani normal akışta hiç gösterilmiyor.
- Kanıt: `validationMessage` = "Please fill out this field."; `compose` dialog açık kaldı. `required` özniteliği nedeniyle `novalidate` olmadan JS kontrolü çalışmıyor. Doğrulandı.

## Çalışan şeyler
- Yarın 10:00, bugün +1 sa, bugün -1 sa, geçen hafta, gelecek yıl (2027), gece yarısı 00:00 tarihleri doğru kaydedildi ve doğru etiketlendi ("Yarın", "Bugün", "Geçti", "Yarın 00:00").
- Yaklaşan listesi zamana göre artan sıralı (M4, M2, M7, M1, M6); Geçmiş listesi ters kronolojik (M3, M5).
- Devam eden toplantı (120 dk, 1 saat önce başladı) Yaklaşan'da "Bugün" etiketiyle görünüyor.
- Süre (15/30/60/120/240 dk) ve yer alanları doğru gösteriliyor; yer boşsa satır boş kalıyor; gündem okuyucu penceresinde ve kart üstünde görünüyor (M4 "Gündem satırı").
- Genel bakış sayacı ve "Yaklaşan toplantılar" bölümü, Toplantılar sayfasındaki Yaklaşan listesiyle aynı sayıyı/sırayı gösteriyor (5 kayıt, Istanbul).
- Tarih/saat boş gönderim sunucuya gitmiyor; M8 oluşmadı.
- Silme: "Sil" düğmesi onay penceresi açıyor ("... Herkes için kalıcı olarak kaldırılır, geri alınamaz."), onaydan sonra liste güncelleniyor ve sayfa yenilendikten sonra da silinmiş kalıyor (M5 silindi).
- JS hatası (pageerror) gözlenmedi.

## Öneriler (hata olmayan iyileştirmeler)
- Toplantı kaydına saat dilimi (ör. Europe/Istanbul) eklenip "Tarih/saat X saat diliminde" notu gösterilmesi; yerel saat farkını kullanıcıya belli etmek.
- Native doğrulama yerine `novalidate` ile uygulama içi Türkçe hata mesajı göstermek.
- Geçmiş toplantılarda `past.slice(0, 20)` ile 20 kayıtta kesilme var; "Daha fazla" bağlantısı eklenebilir (kesilme davranışı bu testte doğrulanmadı, yalnızca koddan okundu).
- Yıl bilgisini, bugünkü yıldan farklı olduğunda tarih metnine eklemek.

## Test verisi
Şirket: "A08 Saat Testi 4949" (yönetici parolası test betiklerinde). Toplantılar: M1, M2, M3, M4, M6, M7 kalıcı; M5 silindi; M8 oluşmadı.
Betikler: `/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-08/` (s1-kurulum.js, s2-ekle.js, s3-gozle.js, login.js, common.js).
