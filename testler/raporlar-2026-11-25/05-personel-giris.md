# Ajan 05: Personel girişi

## Özet
Personel girişini iki şirket üzerinden test ettim (A05 Personel Test Ltd, A05 Kaba Kuvvet Ltd). Yönetici tarafında şirket açıldı, 6 haneli şifre ve davet bağlantısı alındı. Personel tarafında davet olmadan kilit ekranı, davet bağlantısıyla giriş, klavye/yapıştırma/Backspace girişi, eksik ve yanlış şifre, 4 yanlışta engel, uzun ad ve aynı adla iki tarayıcıdan giriş denendi. Temel giriş akışı çalışıyor. En önemli sorunlar: davet bağlantısının sayfa zaten açıkken işlenmemesi, aynı ada sahip oturumların yönetici listesinde ayırt edilememesi ve ilk yanlış denemede kalan hak bilgisinin gösterilmemesi.

## Bulunan hatalar

### [Orta] Davet bağlantısı, giriş sayfası zaten açıkken işlenmiyor
- Adımlar: 1. Aynı tarayıcıda `http://localhost:8600/giris.html` açık (kapıdan geçilmiş). 2. Adres çubuğuna / bağlantıya yalnızca `#davet=...` eklenen davet bağlantısını aç (yalnızca fragment değişir, sayfa yeniden yüklenmez). 3. Bant ve şirket alanına bak.
- Beklenen: Davet anahtarı kaydedilir, "Davet anahtarı bu cihaza kaydedildi" bandı görünür, şirket adı dolar, anahtar adres çubuğundan silinir.
- Olan: Bant gizli kaldı, şirket alanı boş, adres çubuğunda `#davet=...` kaldı. Yeni bir yükleme (`kayit.html` üzerinden geçip davet bağlantısını açma) ile aynı bağlantı doğru çalıştı. Hata, sayfa içi fragment değişiminde (hashchange) davetin işlenmemesinden kaynaklanıyor olabilir; kod incelemesi yapılmadı, doğrulanamadı.
- Kanıt: İlk deneme çıktısı `A1 davet bandi: gizli`, `A1 sirket alani: (boş) | url hash: KALDI`; ekran görüntüsü `/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-05/20-davet-acik.png` (bu ekran görüntüsü ilk denemeden; sonraki denemede bant görünüyor).

### [Orta] Aynı ada sahip birden çok oturum yönetici listesinde ayırt edilemiyor
- Adımlar: 1. "Ayşe Yılmaz" adıyla üç ayrı tarayıcıdan giriş yap (davetsiz, davetli, davetsiz). 2. "Mehmet Ali ..." adıyla iki kez giriş yap. 3. Yönetici olarak Erişim sayfasını aç.
- Beklenen: Her oturum ayırt edilebilir (cihaz/giriş zamanı gibi bir bilgiyle) ya da aynı adla yeni giriş için uyarı verilir.
- Olan: "AKTİF OTURUMLAR (5)" listesinde Ayşe Yılmaz 3 kez, Mehmet Ali ... 2 kez, hepsi "Personel / Çevrimiçi" ve aynı işlem düğmeleriyle görünüyor. Hangi satırın hangi cihaza ait olduğu anlaşılmıyor; "Çıkar" veya "Engelle" tek bir cihazı mı, kişinin tüm oturumlarını mı etkiler, doğrulanamadı. Personel girişinde aynı adla başka oturum açık olduğuna dair bir uyarı görülmedi.
- Kanıt: Erişim sayfası metni (`erisim.js` çıktısı); ekran görüntüsü `/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-05/40-yonetici-erisim-son.png`.

### [Orta] İlk yanlış şifrede kalan hak bilgisi gösterilmiyor
- Adımlar: 1. Davetsiz bir personel olarak doğru ad ile yanlış 6 haneli şifre gir (ör. 000000). 2. Hata mesajını oku. 3. Sırayla 3 yanlış daha dene.
- Beklenen: İlk yanlışta "3 deneme hakkınız kaldı" benzeri bir bilgi (2. ve 3. yanlışlarda olduğu gibi).
- Olan: İlk yanlışta yalnızca "Şirket adı veya şirket şifresi hatalı." görünüyor. 2. yanlışta "2 deneme hakkınız kaldı", 3. yanlışta "1 deneme hakkınız kaldı", 4. yanlışta "Bu hesap 30 dakika süreyle engellendi." Yani 2. ve 3. yanlışlar tutarlı, yalnızca ilk yanlış eksik.
- Kanıt: `brute-log.txt`: `bf1 ... hata: Şirket adı veya şirket şifresi hatalı.` / `bf2 ... 2 deneme hakkınız kaldı` / `bf3 ... 1 deneme hakkınız kaldı` / `bf4 ... Bu hesap 30 dakika süreyle engellendi.`

### [Düşük] Engel mesajı kalan süreyi ve ne yapılacağını söylemiyor
- Adımlar: 1. 4 yanlış şifre ile engeli tetikle. 2. Engel sırasında doğru şifreyi gir.
- Beklenen: Kalan süre (ör. "yaklaşık 30 dakika sonra tekrar deneyin") ve gerekirse yöneticiye başvuru bilgisi.
- Olan: "Bu hesap 30 dakika süreyle engellendi." Doğru şifre de reddediliyor (bu doğru davranış). Kalan süre gösterilmiyor.
- Kanıt: `brute-log.txt`: `bf-ban-dogru ... hata: Bu hesap 30 dakika süreyle engellendi.`, `bf-ban-dogru2` aynı.

### [Düşük] Uzun ad kenar çubuğu kartından taşıyor, ad uzunluğu sınırlı değil
- Adımlar: 1. Ad alanına 66 karakterlik bir ad yaz (ör. "Mehmet Ali Yılmaz Çelik Kaya Aydın Öztürk Şahin Demirtaş Bey Hanım"). 2. Doğru şifreyle gir. 3. Panelin sol alt kartına bak (1366 px genişlik).
- Beklenen: Ad kartın içinde kısaltılır (ör. "..." ile) ya da giriş formunda bir üst sınır uygulanır ve kullanıcı uyarılır.
- Olan: Giriş formunda uzunluk sınırı yok (`#s-name` için maxlength tanımlı değil), 66 karakter kabul edildi. Kenar çubuğundaki kart metni sarmadan taşıyor ve kartın sağ kenarı kenar çubuğunun (yaklaşık 271 px) dışına çıkıyor; sunucu adı ayrıca kısaltmadan kayıt ediyor.
- Kanıt: `/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-05/22-uzun-ad.png`

## Çalışan şeyler
- Davetsiz cihazda panel kilitli: "Bu cihazda şifreleme anahtarı yok" kartı, ne yapılacağını söylüyor (davet bağlantısını bu cihazda açın ya da yapıştırın) ve yapıştırma alanı var. Genel, Duyurular, Toplantılar, Şirket verileri ve Mesajlar bölümleri aynı kartı gösteriyor.
- Davet bağlantısı ayrı bir tarayıcıda (taze yüklemeyle) açıldığında bant, şirket adı, parmak izi gösteriliyor ve anahtar adres çubuğundan siliniyor. Davetli personel tüm bölümleri (Genel, Duyurular, Toplantılar, Şirket verileri, Mesajlar) açabiliyor.
- Boş formda "Lütfen şirket adını girin." hatası; şirket dolu, ad boşken "Lütfen adınızı ve soyadınızı girin." hatası.
- Tek harfli ad ("A") sunucuya gitmeden reddediliyor, kod alanı korunuyor.
- Harf ve işaretler kod hanelerinde yok sayılıyor ("a" yazınca boş kalıyor, "x-9" yazınca yalnızca 9 kalıyor).
- Yapıştırma: "06-36 96" metni yalnızca rakamları alıyor ve 6 haneye yayılıyor. Ad boşken otomatik gönderilmiyor.
- 5 hane ile gönderimde "Şirket şifresi 6 haneli olmalıdır." hatası ve hane alanı hata durumuna geçiyor.
- Backspace: dolu haneyi siler, boş hanedeyken bir önceki haneye geri döner ve onu siler.
- 4 yanlış şifre: 2. ve 3. yanlışta kalan hak sayısı doğru azalıyor, 4. yanlışta 30 dakika engel geliyor. Engel sırasında doğru şifre de reddediliyor.
- 66 karakterlik ad ile giriş kabul edildi, uzun adlı kişi panelde oturum açtı.
- Aynı ad ile ikinci tarayıcıdan giriş hatasız çalıştı; ilk oturum da açık kaldı.

## Öneriler (hata olmayan iyileştirmeler)
- Erişim listesinde her oturuma bir kısa cihaz etiketi (giriş saati, tarayıcı) eklenmesi, aynı adla birden çok satırı ayırt etmeyi kolaylaştırır.
- Personel adı için makul bir üst sınır (ör. 64 karakter) ve bu sınırın giriş formunda göstergesi.
- Engel mesajına kalan süre eklenmesi ("yaklaşık 30 dakika sonra tekrar deneyin").
- Yanlış şifre sayacının ilk denemeden itibaren gösterilmesi (ör. "3 deneme hakkınız kaldı").

## Test notu
- Betik: `/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-05/` (staff1.js, ek.js, brute.js, admin.js, admin2.js).
- Davet anahtarı ve şirket şifresi rapora yazılmadı.
- Bulunan hatalardan biri (davet işlenmemesi) test betiğinin ilk denemesinde ortaya çıktı; betik taze yüklemeyle düzeltildikten sonra davet doğru çalıştı. Hata bu yüzden yalnızca sayfa zaten açıkken geçerli olarak raporlandı.
