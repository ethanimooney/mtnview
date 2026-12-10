#!/bin/sh
# Build, sign, and sideload mtnview onto a Samsung Tizen TV in Developer Mode.
# Requires Tizen Studio CLI (`tizen` and `sdb`) with a configured Samsung certificate profile.
# Pass the TV IP as $1 and certificate profile as $2, or set SAMSUNG_TV_IP / TIZEN_PROFILE in .local/tv.env.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ -f "$ROOT/.local/tv.env" ] && . "$ROOT/.local/tv.env"
TV_IP="${1:-$SAMSUNG_TV_IP}"
PROFILE="${2:-$TIZEN_PROFILE}"
INCLUDE_AERIALS="${INCLUDE_AERIALS:-0}"
INCLUDE_STILLS="${INCLUDE_STILLS:-0}"
NODE_BIN="${NODE_BIN:-$(command -v node)}"

if [ -z "$TV_IP" ]; then
  echo "Usage: $0 <SAMSUNG_TV_IP> [TIZEN_CERT_PROFILE]" >&2
  exit 1
fi
if ! command -v tizen >/dev/null 2>&1 || ! command -v sdb >/dev/null 2>&1; then
  echo "Error: requires Tizen Studio CLI ('tizen' and 'sdb') in PATH." >&2
  exit 1
fi

echo "1/4 Running Samsung Tizen unit tests..."
"$NODE_BIN" --test "$ROOT/scripts/test-tizen-device.mjs"

echo "2/4 Assembling Samsung Tizen app..."
if [ "$INCLUDE_AERIALS" = "1" ]; then
  "$NODE_BIN" "$ROOT/scripts/package-tizen.mjs" --include-aerials
elif [ "$INCLUDE_STILLS" = "1" ]; then
  "$NODE_BIN" "$ROOT/scripts/package-tizen.mjs" --include-stills
else
  "$NODE_BIN" "$ROOT/scripts/package-tizen.mjs"
fi

echo "3/4 Signing .wgt package..."
SIGN_OUT="$ROOT/dist/tizen-signed"
rm -rf "$SIGN_OUT"
mkdir -p "$SIGN_OUT"
if [ -n "$PROFILE" ]; then
  tizen package -t wgt -s "$PROFILE" -o "$SIGN_OUT" -- "$ROOT/dist/tizen"
else
  tizen package -t wgt -o "$SIGN_OUT" -- "$ROOT/dist/tizen"
fi

WGT="$(ls -1 "$SIGN_OUT"/*.wgt | head -n 1)"
echo "4/4 Connecting to $TV_IP and installing $(basename "$WGT")..."
sdb connect "$TV_IP:26101"
tizen install -n "$(basename "$WGT")" -t "$TV_IP:26101" -- "$SIGN_OUT"
tizen run -p mtnview001.mtnview -t "$TV_IP:26101" || true

echo "Done! mtnview installed on Samsung TV ($TV_IP)."
