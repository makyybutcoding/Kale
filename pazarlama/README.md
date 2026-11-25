# Tanıtım videoları

Videolar tarayıcıda kare kare çizilip `ffmpeg` ile MP4'e çevrilir (1080×1920, 30 fps, Reels/Hikâye formatı).

## Reels: "Kale nedir?" (`reels/`, 17 sn)
Animasyonun tamamı `reel.html` içinde, yalnızca zamana bağlı `render(t)` fonksiyonuyla çizilir.

```bash
cd pazarlama/reels && node rec.js reel.html frames
ffmpeg -framerate 30 -i frames/f%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 17 -movflags +faststart kale-reels.mp4
```

## Reels: "Yenilikler" (`reels/reel-yenilikler.html`, 21 sn, test sürümü)
Mesajlar, "şifre sızdı" düğmesi, kişiye özel engel ve 4 dil. Domain göstermez; köşede "TEST SÜRÜMÜ" etiketi.

```bash
cd pazarlama/reels && node rec.js reel-yenilikler.html frames-yeni
ffmpeg -framerate 30 -i frames-yeni/f%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 17 -movflags +faststart kale-reels-yenilikler.mp4
```
`rec.js` hangi dosyayı çizeceğini ve kare klasörünü argüman olarak alır; `--kareler 1.5,6.2` yalnızca o anların karelerini çıkarır.

## Site turu (`site-turu/`, 36 sn)
Gerçek site, telefon boyutunda gezdirilip her adım kaydedilir; sonra kareler markalı telefon çerçevesine yerleştirilir.

```bash
demo/build.sh /tmp/kale-demo && (cd /tmp/kale-demo && python3 -m http.server 8092 &)
cd pazarlama/site-turu && mkdir -p f && node capture.js        # f/*.jpg + timeline.json
# tour.html'deki d="LOGO" yerine brand/olustur.py'deki çizimi ve window.TIMELINE'ı ekleyip tour-built.html üretin
node render.js video && ffmpeg -framerate 30 -i out/o%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 18 -movflags +faststart kale-site-turu.mp4
```

Gereken: Node.js + Playwright (Chromium), ffmpeg. Videolar sessizdir; müzik Instagram'da eklenir.
