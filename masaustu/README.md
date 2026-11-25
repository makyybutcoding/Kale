# Kale masaüstü (Windows)

Kale'yi kendi penceresinde açan küçük bir uygulama ([Tauri 2](https://tauri.app), Rust).
Sunucu, veritabanı (Supabase) ve uçtan uca şifreleme web sürümüyle aynıdır; içerik yine bilgisayarda
şifrelenir/çözülür. Siteye hiçbir yerel yetki verilmez (dosya, komut, sistem erişimi yok).

- `src-tauri/src/main.rs`: pencere, tek örnek (ikinci açılışta var olan pencere öne gelir), pencere boyutunu hatırlama
- `dist/`: açılış ekranı (bağlantı yoksa "Tekrar dene"), sonra Kale sitesine geçer
- `src-tauri/tauri.conf.json`: kurulum dosyası ayarları: **NSIS + LZMA sıkıştırma**, Türkçe/İngilizce sihirbaz,
  kullanıcı başına kurulum (yönetici izni gerekmez), WebView2 yoksa kendiliğinden indirilir

## Kurulum dosyasını üretmek
Windows kurulum dosyası GitHub'ın Windows makinesinde derlenir (`.github/workflows/masaustu.yml`):
`masaustu/` altında bir değişiklik gönderilince kendiliğinden ya da GitHub → **Actions** →
"Masaüstü (Windows kurulum dosyası)" → **Run workflow** ile (isterseniz farklı bir Kale adresiyle).

Bitince siteye koymak için (gh CLI ile):
```bash
masaustu/yayinla.sh          # son başarılı derlemeyi indirir → web/indir/KaleSetup.exe + surum.json
git add web/indir && git commit -m "Masaüstü: yeni sürüm" && git push
```
Site `indir.html` sayfasında sürümü, boyutu ve SHA-256 özetini `web/indir/surum.json`'dan gösterir;
dosya yoksa düğme "Yakında" yazar.

## Yerelde (Linux/Mac/Windows)
```bash
cd masaustu && npm ci
npx tauri dev                                   # geliştirme
KALE_URL=https://kaleyonetim.com.tr npx tauri build   # domain alınınca adres
```

## Bilinen
- Uygulama imzalı değil: Windows SmartScreen ilk açılışta "Ek bilgi → Yine de çalıştır" ister.
  Kod imzalama sertifikası alınınca (yıllık ücretli) `tauri.conf.json`'a eklenir.
- Mac/Linux kurulum dosyası yok (Tauri destekler; istenirse iş akışına eklenir).
