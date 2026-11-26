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

Derleme bitince iş akışı dosyayı kendisi siteye koyar: `web/indir/KaleSetup.exe` ve `web/indir/surum.json`
aynı dala kaydedilir, Vercel yayınlar. (Elle almak isterseniz: `masaustu/yayinla.sh`.)

Site `indir.html` sayfasında sürümü, boyutu ve SHA-256 özetini `web/indir/surum.json`'dan gösterir;
dosya yoksa düğme "Yakında" yazar.

## Otomatik güncelleme
Uygulama her açılışta `<KALE_URL>/indir/latest.json`'a bakar. Yeni sürüm varsa indirir, **imzasını doğrular**
(`tauri.conf.json` → `plugins.updater.pubkey`), sessizce kurar ve kendini yeniden açar. İmzası tutmayan dosya
kurulmaz; internet yoksa ya da denetim 9 saniyede bitmezse uygulama normal açılır.

Yeni sürüm çıkarmak: sürüm numarasını **dört yerde** artırın (`src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`,
`package.json`, `dist/acilis.js` → `SURUM`; iş akışı farklıysa durur) ve gönderin. İş akışı kurulum dosyasını
derleyip imzalar, `web/indir/KaleSetup.exe` + `surum.json` + `latest.json`'u yazar; ana dala geçince kurulu tüm
uygulamalar bir sonraki açılışta güncellenir.

İmza anahtarı: GitHub → depo **Settings → Secrets and variables → Actions** → `TAURI_SIGNING_PRIVATE_KEY`
(parolasız anahtar). Anahtar kaybolursa kurulu uygulamalara güncelleme gönderilemez: bir kopyasını güvenli
bir yerde saklayın. Gizli değer yoksa derleme yine çalışır, yalnızca `latest.json` yazılmaz.

0.1.x sürümlerinde güncelleme yoktu: bu kullanıcılar sitede "Bir kez yeniden kurmanız yeterli" uyarısı görür.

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
