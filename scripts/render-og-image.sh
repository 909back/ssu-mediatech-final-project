#!/bin/sh
# Renders the link preview (public/og-image.png, copied to docs/social-preview.png)
# with the real compose code. Needs the Vite dev server (npm run dev) and Google Chrome.
#   sh scripts/render-og-image.sh [dev-server-url]
set -eu
URL="${1:-http://localhost:5173}/scripts/render-og-image.html"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
ROOT="$(dirname "$0")/.."
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

"$CHROME" --headless=new --disable-gpu --hide-scrollbars --user-data-dir="$TMP/profile" \
  --window-size=1280,640 --virtual-time-budget=20000 \
  --screenshot="$TMP/og.png" "$URL" 2>/dev/null
[ -s "$TMP/og.png" ] || { echo "render failed" >&2; exit 1; }
# Palette PNG when pngquant and oxipng are installed (about a third of the size).
if command -v pngquant >/dev/null; then
  pngquant --quality=85-98 --speed 1 --strip -f -o "$TMP/og.png" "$TMP/og.png"
fi
if command -v oxipng >/dev/null; then oxipng -o max --strip all -q "$TMP/og.png"; fi
cp "$TMP/og.png" "$ROOT/public/og-image.png"
cp "$TMP/og.png" "$ROOT/docs/social-preview.png"
echo "wrote public/og-image.png and docs/social-preview.png"
