# Oracle Cloud'a kurulum (ücretsiz sunucu)

Toplam süre: ~20 dakika. Ücret: 0 ₺ (yalnızca domain).

## 1. Sunucuyu oluştur (Oracle konsolu)
1. **Compute → Instances → Create instance**
2. **Image:** *Change image* → **Canonical Ubuntu 24.04** (Minimal de olur)
3. **Shape:** *Change shape* → **Ampere → VM.Standard.A1.Flex** → **1 OCPU, 6 GB** yeter
   (ücretsiz kota 2 OCPU / 12 GB; ikisini de verebilirsiniz). "Always Free-eligible" yazısını görün.
   - "Out of capacity" hatası alırsanız başka bir *Availability Domain* seçin ya da birkaç saat sonra deneyin.
4. **Networking:** varsayılan VCN, *Assign a public IPv4 address* açık.
5. **SSH keys:** *Generate a key pair for me* → **özel anahtarı (private key) indirin**, kaybetmeyin.
6. **Create.** Birkaç dakika sonra sayfada **Public IP address** görünür.

## 2. 80 ve 443 portlarını aç (Oracle konsolu)
Instance sayfası → **Subnet** bağlantısı → **Security Lists → Default Security List** → **Add Ingress Rules**:
- Source CIDR `0.0.0.0/0`, IP Protocol `TCP`, Destination Port Range `80,443` → **Add**

## 3. Sunucuya bağlan
Windows'ta PowerShell, Mac/Linux'ta Terminal:
```bash
ssh -i indirilen-anahtar.key ubuntu@SUNUCU_IP
```
(Windows "izinler çok açık" derse: anahtar dosyasına sağ tık → Özellikler → Güvenlik → yalnızca kendi kullanıcınız kalsın.)

## 4. Kodu indir
Depo gizli olduğu için GitHub'da bir **okuma anahtarı** gerekir:
GitHub → Settings → Developer settings → **Fine-grained tokens** → *Generate new token* →
Repository access: **Only select repositories → Kale** → Permissions: **Contents: Read-only** → Generate.

Sunucuda:
```bash
git clone https://github.com/makyybutcoding/Kale.git kale
# Username: GitHub kullanıcı adınız   Password: az önce oluşturduğunuz token
cd kale
```
(PR'lar henüz birleştirilmediyse: `git checkout claude/sizinti-ve-engel`)

## 5. Kur
```bash
sudo bash dagitim/oracle-kur.sh
```
Domain henüz yoksa site geçici olarak **https://IP-ADRESİ.sslip.io** adresinde açılır
(örn. `https://129-153-7-42.sslip.io`). Betik sonunda adresi yazar.

## 6. Domain alınınca
1. Cloudflare'e ücretsiz hesap → *Add a site* → `kaleyonetim.com.tr` → Free plan.
   Cloudflare'in verdiği iki **nameserver**'ı domaini aldığınız firmanın panelinde girin.
2. Cloudflare → DNS → iki **A** kaydı: `@` ve `www` → sunucu IP'si, **Proxy status: DNS only (gri bulut)**.
3. Sunucuda: `cd ~/kale && sudo bash dagitim/oracle-kur.sh kaleyonetim.com.tr`

## Güncelleme
```bash
cd ~/kale && git pull && sudo bash dagitim/oracle-kur.sh kaleyonetim.com.tr
```
Veriler (`/var/lib/kale`) korunur; yedekler her gece `/var/backups/kale`'de.

## Sorun olursa
- `journalctl -u kale -n 50` ve `journalctl -u caddy -n 50` çıktısını gönderin.
- Site açılmıyorsa çoğunlukla 2. adım (Security List) eksiktir.
