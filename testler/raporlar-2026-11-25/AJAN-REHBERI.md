# Kale test ajanı rehberi (25 Kasım 2026)

Kale: şirketler için uçtan uca şifreli iletişim kanalı (B2B SaaS). Bu test, canlı sitenin (Vercel + Supabase)
birebir yerel kopyasında yapılır: aynı Rust sunucu fonksiyonu, Vercel yönlendirmesi, test kapısı, Postgres.

## Adres ve parola
- Site: **http://localhost:8600**  (yalnızca bu adresi test edin; başka hiçbir siteye istek atmayın)
- Test kapısı parolası: görev mesajınızda verilir (depoya yazılmaz)

## Tarayıcı (Playwright)
Node.js betiği yazın; `require('playwright')` her klasörden çalışır, `chromium.launch()` seçeneksiz açılır.
Betikleri ve ekran görüntülerini KENDİ klasörünüzde tutun: `/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-NN/`
```js
const { chromium } = require('playwright');
const b = await chromium.launch();
const ctx = await b.newContext({ locale: 'tr-TR', viewport: { width: 1366, height: 860 },
  extraHTTPHeaders: { 'X-Forwarded-For': '10.0.0.NN' } }); // NN = ajan numaranız (zorunlu)
const p = await ctx.newPage();
p.on('pageerror', e => console.log('JS HATASI', e.message));
```
- Her yeni tarayıcı bağlamında önce kapıdan geçilir: herhangi bir sayfa açılınca `kilit.html` gelir → `#pw` alanına parola, `#go` düğmesi.
- **Kapının deneme sınırı var (10 dakikada 20).** Kapıdan BİR KEZ geçin, `await ctx.storageState({ path: '.../ajan-NN/kapi.json' })` ile kaydedin; sonraki bağlamları `browser.newContext({ storageState: '.../ajan-NN/kapi.json', ... })` ile açın (oturum çerezi `kale_sid` de kaydedilir: farklı rol için yeni bağlamı açınca `await ctx.clearCookies({ name: 'kale_sid' })` yapın).
- Bir betik en fazla ~2 dakika sürsün; uzun işleri parçalara bölün. Toplam süreniz ~20 dakika.
- Sunucuyu durdurmayın, depodaki dosyaları DEĞİŞTİRMEYİN (yalnızca kendi rapor dosyanızı yazın).
- Saniyede 5'ten fazla istek atmayın; kaba kuvvet denemeleri en fazla 30 istek.

## Uygulama
- `/` tanıtım sayfası · `/kayit.html` şirket hesabı açma (2 adım: şirket adı + yönetici parolası ×2 → `#next`, sonra `#ack` işaretle → `#submit`)
- `/giris.html` giriş: **Personel** sekmesi (şirket adı + ad soyad + 6 haneli şirket şifresi) ve **Yönetici** sekmesi (şirket adı + yönetici parolası)
- `/panel.html` panel. Sol menü (`[data-view=...]`): genel, duyuru, toplanti, veri, mesaj, erisim (Personel ve erişim), ayarlar
- Roller: **Ana yönetici** (şirketi açan), **Yönetici** (ana yöneticinin "Yönetici yap" ile yetkilendirdiği personel), **Personel**
- Personelin içerikleri okuyabilmesi için yöneticinin **davet bağlantısını** (`#invite-code`, Erişim sayfasında) o tarayıcıda bir kez açması gerekir; bağlantıdaki `#davet=` anahtarı sunucuya gitmez.
- 6 haneli şirket şifresi `#code-digits` (önce "Göster" `[data-action=toggle-code]`); 30/60 dakikada bir değişir.
- Yeni içerik: `#new-btn` → `#f-title`, `#f-body` → `#compose-submit`
- Mesajlar: konuşma başlatma, ilk mesaja yanıt, kendi mesajını silme (yönetici hepsini siler); dakikada 20 mesaj sınırı
- Erişim: "Şifre sızdı" (`.leak [data-action=lockdown]`), kişi başına Çıkar / Engelle (1 saat, 1 gün, 1 hafta, kalıcı), "Engellenen hesaplar"dan engel kaldırma
- Kaba kuvvet: bir hesaba 4 yanlış şifre → engel (30 dk → 1 sa → 3 sa → 1 gün → 1 hafta → kalıcı)
- Diller: sağ üstte seçici (Türkçe, English, Deutsch, Español); açık/koyu tema düğmesi
- API: `/api/...` (JSON). Örn. `/api/me`, `/api/items`, `/api/messages`, `/api/sessions`, `/api/bans`, `/api/code`, `/api/settings`

## Şirket adları
Başkalarıyla çakışmasın: şirket adlarınız **"A<NN> "** ile başlasın (ör. `A07 Demir Lojistik`).

## Rapor (zorunlu)
Bitince şu dosyayı yazın: `/home/user/kale/testler/raporlar-2026-11-25/NN-konu.md` (NN iki haneli, konu kısa)
```
# Ajan NN: <konu>
## Özet
<2-3 cümle: neyi test ettiniz, genel durum>
## Bulunan hatalar
### [Kritik|Yüksek|Orta|Düşük] <kısa başlık>
- Adımlar: 1. ... 2. ...
- Beklenen: ...
- Olan: ...
- Kanıt: <ekran görüntüsü yolu, HTTP yanıtı ya da konsol çıktısı>
## Çalışan şeyler
- ...
## Öneriler (hata olmayan iyileştirmeler)
- ...
```
Yalnızca GERÇEKTEN gözlemlediğiniz şeyleri yazın; tahmin ediyorsanız "doğrulanamadı" deyin. Hata bulamadıysanız bunu açıkça yazın.
