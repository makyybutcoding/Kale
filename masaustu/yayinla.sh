#!/usr/bin/env bash
# Son başarılı Windows derlemesini GitHub Actions'tan indirip siteye koyar: web/indir/KaleSetup.exe + surum.json
set -euo pipefail
cd "$(dirname "$0")/.."
REPO="${REPO:-makyybutcoding/Kale}"
id=$(gh api "repos/$REPO/actions/artifacts?name=KaleSetup&per_page=1" --jq '.artifacts[0].id')
[ -n "$id" ] && [ "$id" != "null" ] || { echo "KaleSetup derlemesi bulunamadı (Actions'ta çalıştırın)"; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
gh api "repos/$REPO/actions/artifacts/$id/zip" > "$tmp/a.zip"
python3 -c "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])" "$tmp/a.zip" "$tmp/x"
mkdir -p web/indir
cp "$tmp/x/KaleSetup.exe" web/indir/KaleSetup.exe
python3 - "$tmp/x/KaleSetup.exe" <<'PY'
import hashlib, json, os, sys, datetime
f = sys.argv[1]; b = open(f, 'rb').read()
v = json.load(open('masaustu/src-tauri/tauri.conf.json'))['version']
json.dump({"surum": v, "boyut_mb": round(len(b) / 1048576, 1), "sha256": hashlib.sha256(b).hexdigest(),
           "tarih": datetime.date.today().isoformat()}, open('web/indir/surum.json', 'w'), indent=2)
print(open('web/indir/surum.json').read())
PY
