#!/bin/sh
# Renders the home banner strips (public/brand/home-strip-*.webp) with the real
# compose code. Needs the Vite dev server (npm run dev) and Google Chrome.
#   sh scripts/render-home-strips.sh [dev-server-url]
set -eu
URL="${1:-http://localhost:5173}/scripts/render-home-strips.html"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
OUT="$(dirname "$0")/../public/brand"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

"$CHROME" --headless=new --disable-gpu --user-data-dir="$TMP/profile" \
  --virtual-time-budget=20000 --dump-dom "$URL" > "$TMP/dom.html" 2>/dev/null

for id in moss cream six; do
  sed -n "s/.*<pre id=\"$id\">data:image\/webp;base64,\([^<]*\)<\/pre>.*/\1/p" "$TMP/dom.html" \
    | base64 -d > "$OUT/home-strip-$id.webp"
  [ -s "$OUT/home-strip-$id.webp" ] || { echo "render failed: $id" >&2; exit 1; }
done
echo "wrote $OUT/home-strip-{moss,cream,six}.webp"
