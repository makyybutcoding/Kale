#!/bin/bash
# Kale — Oracle Cloud'da TERMİNALSİZ kurulum.
# Sunucu oluştururken: "Show advanced options" → "Management" → "Initialization script" →
# "Paste cloud-init script" kutusuna bu dosyanın tamamını yapıştırın ve aşağıdaki TOKEN'ı doldurun.
# Sunucu açılınca her şey kendiliğinden kurulur (~10-15 dk). Site: https://<IP-tireli>.sslip.io
# Örn. IP 129.153.7.42 ise → https://129-153-7-42.sslip.io

GITHUB_TOKEN="BURAYA_GITHUB_TOKEN"     # yalnızca Kale deposunu okuyabilen token (kurulumdan sonra silebilirsiniz)
DOMAIN=""                              # domain alındıysa yazın (ör. kaleyonetim.com.tr); boşsa sslip.io adresi

exec > /var/log/kale-kurulum.log 2>&1
set -eux
export HOME=/root DEBIAN_FRONTEND=noninteractive
apt-get update -q && apt-get install -y -q git
rm -rf /opt/kale-src
git clone "https://kale:${GITHUB_TOKEN}@github.com/makyybutcoding/Kale.git" /opt/kale-src
cd /opt/kale-src
git remote set-url origin https://github.com/makyybutcoding/Kale.git   # token diskte kalmasın
# PR'lar henüz birleştirilmediyse kurulum dosyaları ana dalda yoktur: son dalı kullan
[ -f dagitim/oracle-kur.sh ] || git checkout claude/sizinti-ve-engel
bash dagitim/oracle-kur.sh ${DOMAIN}
echo "KURULUM TAMAM"
