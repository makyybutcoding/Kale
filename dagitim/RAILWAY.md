# En kolay yol: Railway (terminal yok, her şey tarayıcıdan)

Ücret: aylık ~5 $ (Hobby planı; ilk 30 gün deneme kredisiyle ücretsiz). Kod GitHub'a her
gönderildiğinde site kendiliğinden güncellenir.

## 1. Projeyi aç (5 dakika)
1. **railway.com** → *Login* → **GitHub ile giriş**.
2. **New Project → Deploy from GitHub repo → makyybutcoding/Kale**
   (Railway depoyu göremezse "Configure GitHub App" ile Kale deposuna izin verin).
   Railway `Dockerfile`'ı bulur ve derler (ilk sefer ~5 dakika).
3. Servise tıklayın → **Settings → Source → Branch**: `main` (PR'lar birleşmediyse `claude/sizinti-ve-engel`).

## 2. Veritabanı ekle
Projede **+ Create → Database → PostgreSQL**. Sonra Kale servisine tıklayın → **Variables → + New Variable → Add Reference** → `DATABASE_URL` (Postgres'inkini seçin).
(Supabase kullanıyorsanız onun bağlantı adresini `DATABASE_URL` olarak girin.)

## 3. İnternet adresi
**Settings → Networking → Generate Domain** → `kale-xxxx.up.railway.app` gibi bir adres verir.
Site bu adreste HTTPS ile hemen açılır. Domain almadan kullanmaya başlayabilirsiniz.

## 4. Kendi domaininiz (kaleyonetim.com.tr)
1. **Settings → Networking → Custom Domain** → `kaleyonetim.com.tr` yazın.
   Railway size bir **CNAME** değeri (ve bazen bir **TXT** doğrulama kaydı) gösterir.
2. `.com.tr` firmaları ana alan adına CNAME girmeye çoğunlukla izin vermez; bu yüzden DNS'i ücretsiz
   **Cloudflare**'e taşıyın: cloudflare.com → *Add a site* → Free → verdiği iki nameserver'ı domaini
   aldığınız firmanın paneline girin.
3. Cloudflare → DNS → Railway'in verdiği kayıtları ekleyin: `@` için CNAME (ve varsa TXT),
   **Proxy status: DNS only (gri bulut)**. `www` için de aynısını yapıp Railway'e `www.kaleyonetim.com.tr` ekleyin.
4. Birkaç dakika içinde Railway "verified" der ve sertifikayı kendisi alır.

## Ortam ayarları
Dockerfile gerisini ayarlar (`KALE_SECURE=1`; portu Railway verir). Gereken tek ayar `DATABASE_URL`.

## Yedek
Railway → Postgres → **Backups** sekmesinden otomatik yedek açılabilir.
