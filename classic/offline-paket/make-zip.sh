#!/bin/sh
# Offline-Paket bauen: make-zip.sh <dist-Ordner> <ziel.zip>   (vom Deploy aufgerufen, Zip liegt dann unter /classic/)
set -e
DIST=$(cd "$1" && pwd); OUT=$(cd "$(dirname "$2")" && pwd)/$(basename "$2"); HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d); P="$TMP/PathOfGardening-offline"
mkdir -p "$P/spiel"
cp -r "$DIST"/. "$P/spiel/"; rm -f "$P/spiel/"*.zip
cp "$HERE/LIES-MICH.txt" "$HERE/server.ps1" "$HERE/Start (Windows).bat" "$HERE/start-mac-linux.sh" "$P/"
rm -f "$OUT"; (cd "$TMP" && zip -qr -X "$OUT" PathOfGardening-offline)
rm -rf "$TMP"; echo "offline zip: $OUT ($(du -h "$OUT" | cut -f1))"
