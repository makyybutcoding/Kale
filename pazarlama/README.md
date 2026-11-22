# Tanıtım videoları

İki video, tarayıcıda kare kare çizilip `ffmpeg` ile MP4'e çevrilir (1080×1920, 30 fps, Reels/Hikâye formatı).

## Reels: "Kale nedir?" (`reels/`, 17 sn)
Animasyonun tamamı `reel.html` içinde, yalnızca zamana bağlı `render(t)` fonksiyonuyla çizilir.

```bash
cd pazarlama/reels && mkdir -p frames && node rec.js
ffmpeg -framerate 30 -i frames/f%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 17 -movflags +faststart kale-reels.mp4
```

## Site turu (`site-turu/`, 36 sn)
Gerçek site, telefon boyutunda gezdirilip her adım kaydedilir; sonra kareler markalı telefon çerçevesine yerleştirilir.

```bash
demo/build.sh /tmp/kale-demo && (cd /tmp/kale-demo && python3 -m http.server 8092 &)
cd pazarlama/site-turu && mkdir -p f && node capture.js        # f/*.jpg + timeline.json
# tour.html'deki d="LOGO" yerine brand/olustur.py'deki çizimi ve window.TIMELINE'ı ekleyip tour-built.html üretin
node render.js video && ffmpeg -framerate 30 -i out/o%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 18 -movflags +faststart kale-site-turu.mp4
```

Gereken: Node.js + Playwright (Chromium), ffmpeg. Videolar sessizdir; müzik Instagram'da eklenir.
