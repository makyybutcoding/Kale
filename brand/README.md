# Kale logosu

İşaret: üç mazgallı kale burcu; kapısı anahtar deliği. "Kapalı kale" ve "kilit" fikrini tek şekilde taşır.
Yazı: "kale", Bricolage Grotesque 800, vektöre çevrilmiş (font yüklü olmasa da aynı görünür).

| Dosya | Ne için |
|---|---|
| `kale-logo.svg` / `.png` | Açık zemin (varsayılan) |
| `kale-logo-beyaz.svg` / `.png` | Mavi veya koyu zemin |
| `kale-logo-damga.svg` | Damga gölgeli, sitedeki buton diliyle |
| `kale-isaret.svg`, `kale-isaret-512.png` | Yalnız işaret, uygulama simgesi |
| `kale-isaret-tek-renk.svg` | Tek renk baskı (mühür, damga, faks) |
| `kale-profil.svg`, `kale-profil-1080.png` | Instagram / WhatsApp profil fotoğrafı (daire kırpmaya güvenli) |
| `favicon.svg` | Tarayıcı sekmesi |

Renkler: kobalt `#2238B8`, mürekkep `#15181D`, kâğıt `#FBFBF8`, kireçtaşı `#ECEEE8`, turkuaz `#3FC7B8`.

Yeniden üretmek: `python3 brand/olustur.py && node brand/png.js` (fontTools, brotli, Playwright gerekir).
