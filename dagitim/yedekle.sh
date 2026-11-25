#!/usr/bin/env bash
# Günlük veritabanı yedeği (cron: 15 4 * * * /opt/kale/yedekle.sh). İçerik zaten şifreli.
set -euo pipefail
mkdir -p /var/backups/kale
runuser -u postgres -- pg_dump -Fc kale > "/var/backups/kale/kale-$(date +%F).dump"
find /var/backups/kale -name 'kale-*.dump' -mtime +14 -delete
