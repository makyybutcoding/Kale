# Vercel + Supabase ile yayın (ücretsiz, kart gerekmez)

- **Vercel**: siteyi ve Rust sunucusunu (sunucusuz fonksiyon olarak) çalıştırır. Ücretsiz "Hobby" planı.
- **Supabase**: veritabanı (Postgres). Ücretsiz plan.
- Şifreleme değişmez: içerik tarayıcıda şifrelenir, Vercel de Supabase de yalnızca okunamaz hâlini görür.

Süre: ~15 dakika, hepsi tarayıcıdan.

> Bilmeniz gerekenler
> - Vercel'in ücretsiz planı kişisel / ticari olmayan kullanım içindir. Test ve deneme için uygun;
>   müşterilerden ücret almaya başlayınca Vercel Pro'ya ya da Railway / VPS'e geçin (kod aynı).
> - Supabase'in ücretsiz projesi **bir hafta hiç kullanılmazsa durur**. Supabase panelinden
>   "Restore" ile tekrar açılır; veriler kaybolmaz.
> - Vercel'in Rust desteği şu an "beta".

## 0. Hazırlık
GitHub'da Kale deposundaki açık PR'ları sırayla birleştirin (Vercel ana daldan `main` yayın yapar).

## 1. Supabase: veritabanı (5 dk)
1. **supabase.com** → *Start your project* → **GitHub ile giriş**.
2. **New project**
   - Name: `kale`
   - Database Password: *Generate a password* → **kopyalayıp bir yere kaydedin**
   - Region: **Central EU (Frankfurt)**
   - *Create new project* (1-2 dakika hazırlanır)
3. Üstteki **Connect** düğmesi → **Connection string** → **Session pooler** satırındaki adresi kopyalayın:
   `postgresql://postgres.xxxxxxxx:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:5432/postgres`
4. `[YOUR-PASSWORD]` yerine 2. adımdaki parolayı yazın (köşeli parantezler dahil silinir).
   Parolada `@ : / ? #` gibi işaretler varsa yeni parola üretin ya da bu işaretleri kullanmayın.

Tabloları Kale ilk açılışta kendisi kurar; Supabase'de başka bir şey yapmanıza gerek yok.
Kale, Supabase'in kendi web API'sinin bu tablolara erişimini de kapatır.

## 2. Vercel: site (5 dk)
1. **vercel.com** → *Sign Up* → **Hobby** → **GitHub ile devam et**.
2. **Add New… → Project** → **Kale** deposunun yanında **Import**
   (görünmüyorsa *Adjust GitHub App Permissions* ile Kale deposuna izin verin).
3. Ayarlar:
   - **Framework Preset: Other** (gerisine dokunmayın; `vercel.json` ayarlıyor)
   - **Environment Variables** → Key: `DATABASE_URL`, Value: 1. bölümdeki adres → *Add*
4. **Deploy**. İlk derleme Rust yüzünden 3-6 dakika sürer.
5. Bitince `kale-xxxx.vercel.app` adresi açılır. "Hesap aç" ile bir test şirketi oluşturun.

## 3. Domain (kaleyonetim.com.tr)
1. Vercel → proje → **Settings → Domains** → `kaleyonetim.com.tr` → *Add*
   (`www.kaleyonetim.com.tr` için de aynısını yapın).
2. Vercel'in gösterdiği kayıtları domaini aldığınız firmanın DNS panelinde girin:
   - `@` için **A** kaydı → Vercel'in verdiği IP
   - `www` için **CNAME** → Vercel'in verdiği adres
3. Birkaç dakika içinde Vercel "Valid Configuration" der ve HTTPS sertifikasını kendisi alır.

## Test kapısı (isteğe bağlı, varsayılan kapalı)
Kale **herkese açık ve ücretsizdir**; kapı varsayılan olarak kapalıdır. Siteyi yeniden kapalı teste
almak isterseniz Vercel → Settings → Environment Variables'a `KALE_TEST_GATE` = `1` ekleyip Redeploy
edin: parolasız API istekleri reddedilir ve sayfa ilk istekte "Kale test kapısı"na yönlenir (davet
bağlantısı dahil kaldığı yere döner). Kodda yalnızca parolanın argon2 özeti var; bir cihaz 30 gün hatırlanır.

- **Parolayı değiştirmek:** yerelde `echo 'YeniParola' | cargo run -q -- test-parolasi` → çıkan `$argon2id$…`
  satırını `KALE_TEST_PASSWORD_HASH` olarak ekleyin, Redeploy.
- **Yeniden herkese açmak:** `KALE_TEST_GATE` değişkenini silin (ya da `0` yapın), Redeploy.

## Sorun olursa
- **Site açılıyor ama giriş "Sunucu hatası" diyor** → `DATABASE_URL` yanlış ya da parola yerine yazılmamış.
  Vercel → proje → **Logs** sekmesinde "Veritabanına bağlanılamadı" satırına bakın.
  Düzelttikten sonra **Deployments → … → Redeploy**.
- **Uzun süre sonra ilk açılış birkaç saniye sürüyor** → sunucusuz fonksiyonun uyanması; normal.
- **Supabase projesi durmuş (paused)** → Supabase paneli → proje → *Restore*.

## Güncelleme
GitHub'a gönderilen her değişikliği Vercel kendiliğinden yayınlar.

## Başka yere taşımak
Aynı kod Railway (`RAILWAY.md`), Oracle (`ORACLE.md`) ya da herhangi bir sunucuda (Docker) çalışır;
Supabase'i veritabanı olarak tutmak için oralarda da `DATABASE_URL`'ye aynı adresi verin.
