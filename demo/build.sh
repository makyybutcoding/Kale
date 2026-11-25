#!/usr/bin/env bash
# Sunucusuz test sürümünü üretir: web/ + tarayıcı içi sahte API (demo-mock.js).
# Kullanım: demo/build.sh <çıktı-klasörü>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="${1:?çıktı klasörü verin}"
rm -rf "$out" && mkdir -p "$out"
cp -r "$here/../web/." "$out/"
cp "$here/demo-mock.js" "$out/assets/demo-mock.js"
cp "$here/rehber.html" "$out/rehber.html"
rm -f "$out/kilit.html" "$out/assets/kilit.js" "$out/assets/kilit.css" "$out/assets/kapi.js"
mv "$out/index.html" "$out/site.html"
for f in "$out"/*.html; do
  [ "$(basename "$f")" = rehber.html ] && continue
  sed -i 's#href="\./"#href="site.html"#g' "$f"
  sed -i '0,/<script type="module"/s##<script src="assets/demo-mock.js"></script>\n  <script type="module"#' "$f"
  sed -i '/assets\/kapi.js/d' "$f"   # test kapısı yalnızca gerçek sunucuda
done
echo "Demo hazır: $out"
