# Sunucuya kurulum

> **En kolayı, terminalsiz: [RAILWAY.md](RAILWAY.md)** (aylık ~5 $, GitHub'dan otomatik).
>
> **Oracle Cloud (ücretsiz) için adım adım rehber: [ORACLE.md](ORACLE.md)** — tek komut: `sudo bash dagitim/oracle-kur.sh`

Kale tek bir Rust programı ve bir SQLite dosyasıdır. Bunun için ayrı bir veritabanı servisi
(Supabase, Firebase vb.) gerekmez; en küçük bir Linux sanal sunucu (VPS) yeter.

## Neden Supabase değil?
- Supabase bir Postgres veritabanı ve giriş servisidir; bizim Rust + C++ sunucumuzu çalıştırmaz.
  Kullanmak için sunucuyu baştan JavaScript/Deno ile yazmak gerekirdi.
- Kale'nin güvenliği "veriyi sunucu bile okuyamaz" ilkesine dayanıyor; sunucuyu kendimiz
  tuttuğumuzda bu zincirde üçüncü bir şirket olmaz.
- Maliyet: küçük bir VPS aylık birkaç dolar/euro; yüzlerce şirketi rahat taşır.

## 1. Sunucu
- Ubuntu 24.04, 1–2 vCPU, 2 GB RAM yeter (ör. Hetzner, DigitalOcean, Vultr ya da Türkiye'de bir VPS).
- KVKK açısından veri (şifreli de olsa) yurt dışına çıkmasın isteniyorsa Türkiye'deki bir sağlayıcı seçin.

## 2. Alan adı
Alan adı panelinde iki A kaydı: `kaleyonetim.com.tr` ve `www` → sunucunun IP adresi.

## 3. Kurulum (sunucuda, root olarak)
```bash
apt update && apt install -y caddy sqlite3
useradd --system --home /opt/kale kale
mkdir -p /opt/kale /var/lib/kale && chown kale:kale /var/lib/kale

# Kendi bilgisayarınızda: cargo build --release
# sonra target/release/kale ve web/ klasörünü /opt/kale'ye kopyalayın:
#   scp target/release/kale root@SUNUCU:/opt/kale/
#   scp -r web root@SUNUCU:/opt/kale/

cp dagitim/kale.service /etc/systemd/system/
cp dagitim/Caddyfile /etc/caddy/Caddyfile
cp dagitim/yedekle.sh /opt/kale/
systemctl daemon-reload && systemctl enable --now kale
systemctl reload caddy
ufw allow 22,80,443/tcp && ufw enable
```
Birkaç saniye içinde https://kaleyonetim.com.tr açılır; sertifikayı Caddy kendisi alır ve yeniler.

## 4. Yedek
`crontab -e` → `15 4 * * * /opt/kale/yedekle.sh`. Yedekleri ara ara sunucu dışına da kopyalayın.
`server.key` kaybolursa açık oturumlar kapanır (veri kaybolmaz; içerik anahtarları personelin cihazında).

## 5. Güncelleme
Yeni `kale` dosyasını kopyalayıp `systemctl restart kale`. Veritabanı şeması kendiliğinden güncellenir.
