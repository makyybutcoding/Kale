# haiku-2 — Personel — duyuru ve toplantı okuma
## Özet: 15 test, 11 geçti, 2 kaldı, 2 belirsiz/atlandı; 2 sorun (1 yüksek, 1 orta)

Not: Test sırasında yanlış bir düğmeye (Çıkış yap) bir kez tıkladım, oturum kapandı; yeniden giriş yapıldı. Hatalı şifre denemesi yapılmadı.

## Testler

| # | Test | Beklenen | Sonuç | Durum |
|---|------|----------|-------|-------|
| 1 | Selamlama saate göre | Saat dilimine uygun (Günaydın / İyi günler / İyi akşamlar...) | Tarayıcı saati 21:xx UTC iken "İyi akşamlar" | GEÇTİ (saat tarayıcıdan alınıyor, bkz. öneriler) |
| 2 | Okunmamış duyuru sayısı | Sayı görünür, okuyunca azalır | 5 göründü; 1 duyuru okununca 4 oldu | GEÇTİ |
| 3 | Sıradaki toplantı etiketi | Yaklaşan toplantı görünür | "Sıradaki: 15 Aralık Salı 14:30" | GEÇTİ |
| 4 | Okunmamış duyurular işaretli | Okunmamışlar belli | Sol mavi çizgi + "unread" sınıfı, sayı eşleşiyor | GEÇTİ |
| 5 | "Önemli" etiketi | "S1 ÖNEMLİ duyuru" üzerinde görünür | "Önemli" etiketi var | GEÇTİ |
| 6 | Okuma penceresi | Başlık, yazar, tarih, kapat | Etiket "Duyuru", yazar "Yönetim", tarih "22 Kasım 2026 21:08", "Bu cihazda çözüldü", Kapat | GEÇTİ |
| 7 | Kapatınca sayaç ve kalıcılık | Sayı 1 azalır, yenilemeden sonra da azalmış kalır | 5 → 4, yenileme sonrası 4 | GEÇTİ |
| 8 | Personel için yönetim öğeleri gizli | Silme, "Yeni oluştur", "Personel ve erişim", "Ayarlar" görünmez | "Yeni oluştur" ve "Ayarlar" display:none; "Personel ve erişim" `manager-only` grubunda display:none (DOM'da var, görünmez); silme düğmesi yok | GEÇTİ |
| 9 | Toplantılar tarih sırası | Yaklaşanlar tarihe göre | Tek toplantı var, sıralama tek kayıtla doğrulanamadı | GEÇTİ (kısmi) |
| 10 | Geçmiş toplantılar ayrı bölüm | Gelecek toplantı geçmişte görünmez | 15 Aralık toplantısı hem yaklaşanda hem "GEÇMİŞ TOPLANTILAR" bölümünde (2 kez tekrarlandı) | KALDI |
| 11 | "Bugün"/"Yarın" etiketleri | Doğru etiket | Bugün/yarın toplantı yok, test edilemedi | ATLANDI |
| 12 | Canlı güncelleme (3 dk, yenilemeden) | Yeni içerik sayfa yenilenmeden gelir | 3 dakika boyunca duyuru/toplantı sayısı 5'te kaldı. Yönetici (sonnet-1) yeni içerik eklediğini doğrulayamadım | BELİRSİZ |
| 13 | Tema değiştirme ve hatırlama | Açık/koyu geçer, yenilemede korunur | Koyu temaya geçildi (arka plan rgb(14,17,22)), yenileme sonrası korundu | GEÇTİ |
| 14 | Koyu temada okunabilirlik | Metin kontrastı WCAG AA (4.5:1) | Zaman/yazar gibi ikincil metin (--text-3 #737983) yüzeyde 3.98:1 | KALDI |
| 15 | JS hataları | Yok | Oturum açıkken `hatalar` boş; oturum yokken beklenen 401 | GEÇTİ |

## Bulunan sorunlar

### 1. Geçmiş toplantılar bölümünde gelecek toplantılar çıkıyor — yüksek
- Adımlar: Personel olarak giriş yap, "Toplantılar" sayfasını aç.
- Beklenen: 15 Aralık Salı 14:30 toplantısı yalnızca "Yaklaşan" alanında olmalı.
- Gerçekleşen: Aynı toplantı "GEÇMİŞ TOPLANTILAR" başlığı altında da tekrar listeleniyor. Yenilemeyle iki kez doğrulandı.
- Kök neden (salt okunur inceleme): `web/assets/panel.js` 60–68 ve 254–255. `meetings()` her çağrıda `{...m}` ile yeni nesneler üretiyor; `upcoming()` bunu tekrar çağırıyor; `past = all.filter((m) => !up.includes(m))` nesne eşitliğine (referans) baktığı için her zaman `true` dönüyor. Yaklaşan her toplantı geçmişte de çıkar.
- Kanıt: `/home/user/kale-test/ajanlar/haiku-2/06-toplantilar.png`

### 2. Koyu temada ikincil metin kontrastı yetersiz — orta
- Adımlar: Koyu temaya geç, Duyurular sayfasını aç.
- Beklenen: Küçük metin (zaman damgası, gönderen) için en az 4.5:1 kontrast.
- Gerçekleşen: `--text-3: #737983` rengi `--surface: #161a21` üzerinde 3.98:1, `--surface-2` üzerinde 3.68:1, `--surface-3` üzerinde 3.24:1. Küçük metin için AA altında. Ana metin ve başlıklar yeterli (14.9:1 ve üzeri).
- Kanıt: `/home/user/kale-test/ajanlar/haiku-2/07-koyu-tema.png`; renk tanımları `/home/user/kale/web/assets/style.css` (koyu tema bloğu).

### 3. Tam sayfa ekran görüntüsü aşırı geniş — düşük (kullanıcıya yansımıyor)
- Ana sayfada "Son duyurular" bölümünde dekoratif bir flap/tabela metni (U, L harfleri dizisi) var. Tam sayfa ekran görüntüsü 156409 px genişlikte çıktı; görünüm alanında `scrollWidth` 1366 ile yatay kaydırma yok. Taşma kırpılmış görünüyor; gerçek bir kullanıcı sorunu değil ama tam sayfa yakalama ve yazdırmada etkili olabilir.

### 4. Okunmamış sayısı ilk girişte 6, sonra 5 — düşük (tekrar üretilemedi)
- İlk girişte selamlama "6 okunmamış duyuru" dedi; hiçbir duyuru açmadan sonraki açılışta 5 oldu. Nedeni anlaşılamadı; tekrar üretmek için ayrıntılı izleme gerekir.

## Öneriler
- Toplantı bölümlemesinde `upcoming()` sonucunu id ile karşılaştırın (`up.map(m => m.id)` gibi) ya da `meetings()`ı bir kez çağırıp aynı nesneleri kullanın.
- Koyu temada `--text-3` rengini en az ~#8a909a'ya (yüzeyde 4.5:1 civarı) çekin veya küçük metin için ayrı bir token tanımlayın.
- Selamlamada saat dilimi: şu an tarayıcının yerel saati kullanılıyor. Şirketin saat dilimini (Türkiye) baz almak isteniyorsa ayrıca ele alınmalı; bu tasarım kararı olabilir.
- Canlı güncelleme testi için yöneticinin yeni içerik eklediği bir zaman penceresi belirlenirse (sonnet-1 ile koordinasyon) 12. test tekrarlanmalı.

## Ekran görüntüleri (`/home/user/kale-test/ajanlar/haiku-2/`)
- `01-davet.png`, `02-giris-sonrasi.png`, `03-panel-ilk.png`: giriş ve panel
- `04-duyurular.png`, `05-duyuru-okuma.png`: duyuru listesi ve okuma penceresi
- `06-toplantilar.png`: çift listelenen toplantı (sorun 1)
- `07-koyu-tema.png`: koyu tema (sorun 2)
- `08-canli-sonra.png`: 3 dk canlı güncelleme sonrası durum
