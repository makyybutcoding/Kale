#!/usr/bin/env bash
# Kale — Oracle Cloud (Ubuntu 24.04, ARM veya x86) tek komutla kurulum.
#
# Kullanım (sunucuda, depo klasörünün içinden):
#   sudo bash dagitim/oracle-kur.sh                       # domain yoksa: <ip>.sslip.io adresiyle HTTPS
#   sudo bash dagitim/oracle-kur.sh kaleyonetim.com.tr    # domain alındıktan sonra
#
# Aynı komut güncelleme için de çalışır: `git pull` sonra tekrar çalıştırın; veriler korunur.
# Ne yapar: derleme araçları + Rust kurar, Postgres kurar, Kale'yi derler, /opt/kale'ye koyar, systemd hizmeti
# açar, Caddy ile otomatik HTTPS sertifikası alır, 80/443 portlarını açar, günlük yedek kurar.
set -euo pipefail
export HOME="${HOME:-/root}"   # cloud-init gibi HOME tanımsız ortamlarda rustup için

say()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
die()  { printf '\n\033[1;31mHATA: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "sudo ile çalıştırın: sudo bash dagitim/oracle-kur.sh"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
[ -f "$SRC/Cargo.toml" ] && [ -d "$SRC/web" ] || die "Betiği Kale deposunun içinden çalıştırın."

# --- Adres -------------------------------------------------------------------
IP="$(curl -4 -fsS --max-time 8 https://api.ipify.org || curl -4 -fsS --max-time 8 https://ifconfig.me || true)"
DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  [ -n "$IP" ] || die "Sunucunun genel IP adresi bulunamadı. Domain vererek çalıştırın."
  DOMAIN="${IP//./-}.sslip.io"     # domain alınana kadar ücretsiz, HTTPS'li geçici adres
  SITES="$DOMAIN"
else
  DOMAIN="${DOMAIN#http*://}"; DOMAIN="${DOMAIN%%/*}"
  SITES="$DOMAIN, www.$DOMAIN"
fi
say "Adres: https://$DOMAIN"

# --- Paketler ----------------------------------------------------------------
say "Paketler kuruluyor"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q build-essential pkg-config curl git postgresql caddy iptables-persistent

# --- Rust --------------------------------------------------------------------
export RUSTUP_HOME=/opt/rust/rustup CARGO_HOME=/opt/rust/cargo PATH="/opt/rust/cargo/bin:$PATH"
if [ ! -x /opt/rust/cargo/bin/cargo ]; then
  say "Rust kuruluyor"
  curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable --no-modify-path
fi

# --- Derleme -----------------------------------------------------------------
say "Kale derleniyor (ilk seferde 3-6 dakika sürer)"
cd "$SRC"
cargo build --release
say "Şifre motoru test ediliyor (RFC test vektörleri)"
cargo test --release --quiet

# --- Kurulum -----------------------------------------------------------------
say "Kuruluyor"
id kale >/dev/null 2>&1 || useradd --system --home /opt/kale --shell /usr/sbin/nologin kale
install -d -o root -g root /opt/kale
# Veritabanı: aynı makinedeki Postgres; "kale" kullanıcısı parolasız (yalnızca yerel soketten) bağlanır
systemctl enable --now postgresql >/dev/null 2>&1 || true
runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='kale'" | grep -q 1 || runuser -u postgres -- createuser kale
runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='kale'" | grep -q 1 || runuser -u postgres -- createdb -O kale kale
install -m 755 target/release/kale /opt/kale/kale.yeni && mv /opt/kale/kale.yeni /opt/kale/kale
rm -rf /opt/kale/web.yeni && cp -r web /opt/kale/web.yeni && rm -rf /opt/kale/web && mv /opt/kale/web.yeni /opt/kale/web
install -m 755 dagitim/yedekle.sh /opt/kale/yedekle.sh
install -m 644 dagitim/kale.service /etc/systemd/system/kale.service

cat > /etc/caddy/Caddyfile <<EOF
# oracle-kur.sh tarafından yazıldı. HTTPS sertifikası otomatik alınır ve yenilenir.
$SITES {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy 127.0.0.1:8080
	log {
		output discard
	}
}
EOF

# --- Güvenlik duvarı (Oracle'ın Ubuntu imajı 22 dışındaki her şeyi kapatır) ----
say "80 ve 443 portları açılıyor"
for p in 443 80; do
  iptables -C INPUT -p tcp --dport "$p" -m state --state NEW -j ACCEPT 2>/dev/null \
    || iptables -I INPUT 1 -p tcp --dport "$p" -m state --state NEW -j ACCEPT
done
netfilter-persistent save >/dev/null

# --- Başlat ------------------------------------------------------------------
say "Hizmetler başlatılıyor"
systemctl daemon-reload
systemctl enable --now kale
systemctl restart kale
systemctl enable caddy >/dev/null 2>&1
systemctl restart caddy

# Günlük yedek (04:15)
{ crontab -l 2>/dev/null | grep -v yedekle.sh || true; echo "15 4 * * * /opt/kale/yedekle.sh"; } | crontab -

# --- Kontrol -----------------------------------------------------------------
sleep 2
curl -fsS -o /dev/null http://127.0.0.1:8080/ || die "Kale başlamadı. Günlük: journalctl -u kale -n 50"
say "Kale çalışıyor"
echo "Sertifika alınıyor; 10-60 saniye içinde açılır:  https://$DOMAIN"
echo
echo "Açılmazsa kontrol edin:"
echo "  1) Oracle konsolu > Networking > VCN > Security List: 80 ve 443 TCP girişi (0.0.0.0/0) ekli mi?"
[ -n "${1:-}" ] && echo "  2) DNS: $DOMAIN ve www.$DOMAIN için A kaydı -> $IP (Cloudflare'de gri bulut: 'DNS only')"
echo "  Günlükler: journalctl -u kale -n 50   |   journalctl -u caddy -n 50"
