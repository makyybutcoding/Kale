# Ajan 09: Şirket verileri (veri)

## Özet
Şirket verileri bölümünü yönetici ve personel olarak masaüstü genişliğinde (1366 px) test ettim: kayıt ekleme (kategorili, kategorisiz, farklı yazımlı kategori, 400 karakterlik boşluksuz kelime, çok satırlı metin), arama (Türkçe büyük/küçük harf, ı/i), kategori çipleri, kategorisiz kayıtların aranması, kopyalama, okuma penceresi ve silme. Temel işlevler çalışıyor; asıl sorun kategori yazımının normalize edilmemesi ve aramanın ı/i ayrımını yapmaması. Telefon genişliği (375 px) testi tamamlanamadı (aşağıda).

Test şirketi: "A09 Veri Test Ltd". Test kapısı hız sınırına takıldığı için 375 px testi doğrulanamadı.

## Bulunan hatalar
### [Orta] Kategori yazımı normalize edilmiyor: "İK", "ik", "Ik" üç ayrı kategori
- Adımlar: 1. Yönetici olarak kategori "İK" ile kayıt ekle. 2. Kategori "ik" ile kayıt ekle. 3. Kategori "Ik" ile kayıt ekle. 4. Kategori çiplerine bak; "ik" çipine tıkla.
- Beklenen: Harf büyüklüğü farkı tek kategori olmalı (tek çip, tek filtre); ya da en azından filtre kayıtların hepsini göstermeli.
- Olan: Çip satırında "Ik", "ik" ve "İK" ayrı çipler olarak duruyor. "ik" çipi yalnızca "Bordro takvimi" kaydını, "İK" çipi yalnızca "İZİN prosedürü" kaydını gösteriyor. Aynı tutarsızlık personel tarafında da var (çipler: Tümü, Güvenlik, Teknik, ik, Genel, İletişim, İK; "Ik" kaydı silinince çipi de kayboldu).
- Kanıt: Yönetici çip filtreleri: `İK => ["İZİN prosedürü"]`, `ik => ["Bordro takvimi"]`, `Ik => ["Ik farklı yazım"]`. Ekran görüntüsü: /tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-09/veri-liste-yonetici.png

### [Orta] Arama ı/i ayrımı yapmıyor: "ızın" ile "izin" kayıtları bulunuyor
- Adımlar: 1. Arama kutusuna "ızın" yaz (noktasız ı). 2. Sonuçlara bak.
- Beklenen: "ızın" kelimesi "izin" ile eşleşmemeli (Türkçe'de farklı harf ve farklı kelime); sonuç boş ya da yalnızca gerçek eşleşmeler.
- Olan: Yönetici ve personel aramasında "ızın" → "Genel duyuru notu" ve "İZİN prosedürü" döndü (yanlış eşleşme).
- Kanıt: Arama çıktısı `ızın => ["Genel duyuru notu","İZİN prosedürü"]` (yönetici ve personel aynı).
- Not: Büyük/küçük harf eşleşmesi doğru çalışıyor: "izin", "İZİN", "İzin", "IZIN" aynı sonucu veriyor.

### [Düşük] Arama ş/s katlaması yapıyor: "isik" ile "IŞIK" bulunuyor
- Adımlar: 1. Arama kutusuna "isik" yaz.
- Beklenen: Aksan/harf katlaması bilinçli bir tercihse bu kabul edilebilir; değilse "ışık" ile "isik" ayrı tutulmalı. Tasarım kararı olarak not düşüldü, hata olduğu kesin değil.
- Olan: "isik" → "IŞIK kuralları" ve "Çok satırlı metin" (içinde "ışık" geçen) döndü.
- Kanıt: `isik => ["IŞIK kuralları","Çok satırlı metin"]`.

### [Düşük] Kart alt satırında kilit ikonu hizasız
- Adımlar: 1. Yönetici olarak kayıt listesini (1366 px) aç. 2. Kartların alt satırına bak.
- Beklenen: Kilit ikonu kartın sağ alt köşesinde, sil düğmesiyle aynı hizada.
- Olan: Kilit ikonu kartlarda ortaya yakın duruyor; kartlar arasında hizası tutarsız.
- Kanıt: /tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-09/veri-liste-yonetici.png (doğrulanmadı: yalnızca ekran görüntüsünden gözlendi).

### [Düşük] Üst üste iki "Veri şifrelenerek yayınlandı" bildirimi
- Adımlar: 1. Yönetici olarak arka arkaya iki kayıt ekle (hızlı yayınla).
- Beklenen: Tek bildirim ya da kuyruğa alınmış bildirimler.
- Olan: Aynı bildirim iki kez üst üste göründü (ekran görüntüsünde iki kutu). Kısa süreli, işlevi etkilemiyor.
- Kanıt: veri-liste-yonetici.png.

## Çalışan şeyler
- Yönetici kayıt ekleme: kategorili ("İK", "İletişim", "Güvenlik", "Teknik"), kategorisiz, küçük harf/farklı yazımlı kategori, 400 karakterlik boşluksuz kelime (kart ve okuma penceresinde taşmadan kırılıyor), çok satırlı metin (satır sonları ve girintiler korunuyor). Hepsi kaydedildi ve listelendi.
- Arama: büyük/küçük harf Türkçe'ye uygun ("izin", "İZİN", "İzin", "IZIN" aynı sonuç); "0212" gibi rakam aramaları; kategori adına göre arama (kategori metni de aranıyor); kategorisiz kayıt içeriğine göre aranabiliyor ("kategorisiz" → "Genel duyuru notu"); eşleşme yoksa boş sonuç ("zzz").
- Kategori çipleri: "Tümü", her kategori için filtre doğru çalışıyor; kategorisiz kayıt "Genel" çipi altında.
- Çip + arama kombinasyonu: "İK" + "izin" → yalnızca "İZİN prosedürü"; "Genel" + "izin" → yalnızca "Genel duyuru notu".
- Kopyala: yönetici ve personel için kopyalanan metin satır sonlarını ve boş satırları birebir koruyor ("Çok satırlı metin" kaydı tam olarak kopyalandı; "Kopyalandı" bildirimi çıktı).
- Okuma penceresi: başlık, kategori, zaman, tam metin, Kopyala / Sil / Kapat düğmeleri çalışıyor. 400 karakterlik kelime pencerede taşmadan kırılıyor.
- Silme: çöp kutusu düğmesi ve okuma penceresindeki Sil düğmesi onay penceresi açıyor ("... silinsin mi? Herkes için kalıcı olarak kaldırılır, geri alınamaz."). Onaylanınca kayıt listeden kalktı.
- Personel görünümü: "Yeni oluştur" ve "Yeni kayıt" düğmeleri gizli, kartlarda silme düğmesi yok; arama, çipler, kopyala ve okuma penceresi çalışıyor. Personel kayıtları davet bağlantısı açıldıktan sonra görebildi.
- Masaüstünde (1366 px) yatay kaydırma taşması yok (documentElement scrollWidth = clientWidth = 1366).
- Konsolda JS hatası (pageerror) gözlenmedi.

## Doğrulanamadı
- 375 px telefon genişliğinde kart taşması ve yatay kaydırma: test kapısı "Çok fazla deneme" hız sınırına takıldı (aynı IP ile bu oturumda çok sayıda kapı geçişi yapıldı; kapı hatası 375 px denemesi sırasında oluştu, veri bölümüne ulaşılamadı). Tekrar denenmeli.
- "Genel" adında gerçek bir kategori oluşturulup kategorisiz kayıtlarla çakışıp çakışmadığı test edilmedi.

## Öneriler (hata olmayan iyileştirmeler)
- Kategori girişinde (yazılırken ya da kaydedilirken) mevcut kategorilerle harf büyüklüğüne göre eşleştirme yapılıp mevcut yazım kullanılabilir ("ik" yazıldığında "İK" önerilmeli).
- Kategorisiz kayıtlar için "Genel" etiketi yerine "Kategorisiz" gibi ayrı bir etiket kullanılırsa gerçek "Genel" kategorisiyle karışmaz.
- Çip satırı çok kategori olduğunda yatay kaydırılabilir olmalı (şu an 7-8 çip sığıyor; daha fazlası için kontrol edilmeli).
- Aramada ı/i ayrımı ve ş/s katlaması için Türkçe'ye özgü bir karar verilip sonucu kullanıcıya açıklanmalı.

## Test ortamı ve kanıtlar
- Betikler: /tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-09/
- Ekran görüntüleri (aynı klasörde): veri-liste-yonetici.png, veri-form.png, okuma-uzun.png, kopyala-sonrasi.png, sil-onay.png, staff-veri-1366.png, staff-okuma-1366.png
