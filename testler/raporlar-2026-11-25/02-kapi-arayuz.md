# Ajan 02: Test kapısı arayüzü (kilit.html)

## Özet
Test kapısı sayfası (http://localhost:8600/kilit.html) 320, 375, 414, 768 ve 1366 px genişliklerde, açık ve koyu temada, tr-TR / en-GB / de-DE / es-ES dillerinde, dil seçiciyle ve yalnızca klavyeyle test edildi. Yatay taşma hiçbir genişlikte yok ve dört dil de çevrilmiş görünüyor. Kritik ya da yüksek öncelikli hata bulunmadı; bulunan üç sorun düşük öncelikli.

## Bulunan hatalar
### [Düşük] 320 px'de parola alanı gerçek parolayı göstermiyor
- Adımlar: 1. 320 px genişlikte kilit.html'i aç. 2. Parola alanına `[test parolası]` yaz.
- Beklenen: Parolanın tamamı görünür ya da en azından placeholder tam görünür.
- Olan: Alan 240 px, metin alanı 173 px (içerik 209 px). Placeholder `Kale-xxxx-xxxx-xxxx-` olarak kesiliyor; yazılan metin göz düğmesinin altına kayıyor. Sayfa yatayda taşmıyor (docOverflow = 0). 375 px'de sorun yok.
- Kanıt: /tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-02/tr-320-light.png, .../pw-filled-320.png (ölçüm: `narrow.js`)

### [Düşük] Tema düğmesinin ikonu açık mavi zeminde zayıf görünüyor (kontrast ölçülmedi)
- Adımlar: 1. 1366 px, açık tema, üst sağdaki ay/güneş düğmesine bak.
- Beklenen: Düğme ikonu zeminden net ayrılsın.
- Olan: Düğme arka planı mavi zeminle neredeyse karışıyor. Bu yalnızca görsel gözlem; WCAG kontrast oranı ölçülmedi, bu yüzden kesin ihlal olduğu doğrulanamadı.
- Kanıt: /tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-02/tr-1366-light.png

### [Düşük] Ara durum metinleri yakalanamadı (doğrulanamadı)
- "Kontrol ediliyor…" (gönderim sırasındaki düğme metni) ve "Kapı açıldı" (başarı) ekran görüntüsü alınacak kadar uzun görünmedi; Enter ile gönderimden 60 ms sonra düğme metni hâlâ "Open the gate" ve `disabled=false` idi. Bu yüzden spinner metninin çevirisi ve düğmenin gönderim sırasında kilitlenmesi doğrulanamadı.
- Kanıt: kb-wrong ölçümü, `keys.js` çıktısı.

## Çalışan şeyler
- Yatay taşma yok: 320, 375, 414, 768, 1366 px'de scrollWidth = viewport genişliği; görünür öğelerin hiçbiri viewport dışına taşmıyor.
- Koyu tema (colorScheme: dark) doğru uygulanıyor: kart, metin ve düğme renkleri koyu temaya geçiyor (tr-375-dark.png).
- Dört dil: en-GB, de-DE, es-ES tarayıcı diline göre otomatik seçiliyor; başlık, metinler, alt bilgi, placeholder, göster/gizle etiketi ve mühür yazısı çevrilmiş. Dil seçici (tr/en/de/es) sayfayı yeniden yüklemeden çeviriyor ve seçim yenilemeden sonra kalıyor.
- Klavye: Parola alanına otomatik odak; Tab sırası parola → göster/gizle → Kapıyı aç. Odak halkası görünür (focus-visible). Göster/gizle Enter ile çalışıyor (type text/password, etiket "Show password"/"Hide password").
- Boş gönderim: "Enter the test password." hatası çevrilmiş görünüyor.
- Yanlış parola (tek deneme): "Wrong test password." hatası çevrilmiş, `shake` sınıfı ekleniyor (titreme), parola alanı seçili kalıyor, düğme tekrar aktif oluyor.
- Doğru parola: kart `open` oluyor, ana sayfaya (`/`) yönlendiriliyor; `kale_test` ve `kale_test_ok` çerezleri yazılıyor (Path=/, SameSite=Lax).
- Konsolda JS hatası yok (pageerror / console error boş).

## Öneriler (hata olmayan iyileştirmeler)
- 320 px için parola alanının yazı boyutunu veya dolgusunu biraz küçültmek, ya da placeholder'ı kısaltmak.
- Dil seçici ve tema düğmesi sayfanın başında olduğu için Tab sırası parola alanından başlıyor; bu iki denetime yalnızca Shift+Tab ile ulaşılıyor. Erişilebilirlik için kabul edilebilir, ama bir "atla" bağlantısı ya da başlıkta odak sırası düşünülebilir.
- Dil seçicinin "Türkçe" kutusunda açılır ok görünmüyor (1366 px); seçicinin kullanılabilir olduğu biliniyor ama görsel ipucu eklenebilir.
- Tema düğmesinin zemin kontrastını ölçüp gerekirse ikon rengini ayarlamak.

## Kapsam notu
- 414 ve 768 px için yalnızca ölçüm (taşma, görünür öğe kontrolü) yapıldı; ekran görüntüleri alındı ama görsel olarak tek tek incelenmedi.
- Yanlış parola yalnızca bir kez denendi (sınır içinde kaldı). Hiçbir sunucu isteği sayfa dışına gönderilmedi.
