#!/usr/bin/env bash
# Günlük veritabanı yedeği (cron: 15 4 * * * /opt/kale/yedekle.sh). İçerik zaten şifreli.
set -euo pipefail
mkdir -p /var/backups/kale
sqlite3 /var/lib/kale/kale.db ".backup '/var/backups/kale/kale-$(date +%F).db'"
cp /var/lib/kale/server.key /var/backups/kale/server.key 2>/dev/null || true
find /var/backups/kale -name 'kale-*.db' -mtime +14 -delete
