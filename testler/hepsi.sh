#!/usr/bin/env bash
# Bütün testler: birim testleri + uçtan uca (Playwright, gerçek sunucu, gerçek Postgres).
# Gerekenler: Postgres (PGURL), psql, node + playwright.
#   PGURL=postgres://postgres:kale@127.0.0.1:5432 testler/hepsi.sh [çıktı-klasörü]
#   MOD=vercel testler/hepsi.sh   → aynı testler Vercel fonksiyonu (api/kale.rs) + Vercel taklidi üzerinden
set -uo pipefail
cd "$(dirname "$0")/.."
PGURL="${PGURL:-postgres://postgres:kale@127.0.0.1:5432}"
OUT="${1:-$(mktemp -d)}"; mkdir -p "$OUT/shots"
cargo build -q || exit 1

fresh() { PGOPTIONS="--client-min-messages=warning" psql "$PGURL/postgres" -qc "DROP DATABASE IF EXISTS $1 WITH (FORCE)" -qc "CREATE DATABASE $1" >/dev/null; }
pids=()
serve() { # serve <db> <port>
  fresh "$1"
  if [ "${MOD:-}" = vercel ]; then
    DATABASE_URL="$PGURL/$1" VERCEL_DEV_PORT=$(( $2 + 1000 )) ./target/debug/api-kale >"$OUT/$1.log" 2>&1 & pids+=($!)
    node testler/vercel-taklit.js "$2" $(( $2 + 1000 )) & pids+=($!)
  else
    DATABASE_URL="$PGURL/$1" PORT="$2" ./target/debug/kale >"$OUT/$1.log" 2>&1 & pids+=($!)
  fi
}
trap 'kill "${pids[@]}" 2>/dev/null' EXIT

echo "== Birim testleri"
fresh t_unit
KALE_TEST_DATABASE_URL="$PGURL/t_unit" cargo test -q 2>&1 | grep -E "test result|FAILED|panicked" | head -3

serve t_roller 8080; serve t_engel 8093; serve t_kart 8094; serve t_dil 8095; serve t_mesaj 8096; serve t_sizinti 8097
# Test kapısı açık sunucu (deneme parolasıyla; gerçek parola testlerde kullanılmaz)
fresh t_kapi
KALE_TEST_GATE=1 KALE_TEST_PASSWORD_HASH="$(echo 'Deneme-Kapi-Parolasi-42' | ./target/debug/kale test-parolasi)" \
  DATABASE_URL="$PGURL/t_kapi" PORT=8098 ./target/debug/kale >"$OUT/t_kapi.log" 2>&1 & pids+=($!)
fresh t_uygulama
KALE_TEST_GATE=1 KALE_TEST_PASSWORD_HASH="$(echo 'Deneme-Kapi-Parolasi-42' | ./target/debug/kale test-parolasi)" \
  DATABASE_URL="$PGURL/t_uygulama" PORT=8099 ./target/debug/kale >"$OUT/t_uygulama.log" 2>&1 & pids+=($!)
sleep 2
fail=0
run() { # run <test> <db>
  local r; r=$(KALE_TEST_DB="$PGURL/$2" timeout 600 node "testler/e2e/$1.js" "$OUT" 2>&1)
  printf '%-14s %3s geçti  %s kaldı\n' "$1" "$(grep -c '^GEÇTİ' <<<"$r")" "$(grep -c '^KALDI' <<<"$r")"
  grep -E '^KALDI|Error' <<<"$r" | head -5
  grep -q '^KALDI\|Error' <<<"$r" && fail=1
}
echo "== Uçtan uca"
run roller t_roller; run engel t_engel; run duzeltmeler t_engel; run kart-ve-arama t_kart
run diller t_dil; run mesajlar t_mesaj; run sizinti t_sizinti; run kapi t_kapi; run uygulama t_uygulama
echo "Ekran görüntüleri: $OUT/shots"
exit $fail
