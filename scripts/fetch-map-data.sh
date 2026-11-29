#!/usr/bin/env bash
# Download the offline map data into map-data/ (gitignored). scripts/build-apk.sh runs
# this when the data is missing; the config plugin in plugins/withMapAssets.js copies
# map-data/ into the Android APK assets at prebuild.
#
# - world.pmtiles: Protomaps OpenStreetMap basemap, whole world, zoom 0-7 (~190 MB).
#   Map data © OpenStreetMap contributors (ODbL); see THIRD_PARTY_NOTICES.md.
# - fonts/: Noto Sans glyph PBFs (SIL OFL 1.1, see fonts/OFL.txt), from
#   github.com/protomaps/basemaps-assets at a pinned commit. Folder names have the spaces
#   removed because the style references them through asset:// URLs.
# - sprites/: the "dark" and "light" sprite sheets from the same commit.
#
# Everything is assembled in a temporary folder and moved in at the end, world.pmtiles
# last, so an interrupted run never leaves data that looks complete.
#
# Requires: pmtiles CLI (`brew install pmtiles`), curl, tar, python3.
# Usage: scripts/fetch-map-data.sh [BUILD]   e.g. 20261118 (default: latest daily build;
#        Protomaps prunes old builds, so the tiles are not pinned)
set -euo pipefail

cd "$(dirname "$0")/.."
OUT=map-data
MAXZOOM=7
ASSETS_COMMIT=028c18f713baecad011301ff7a69acc39bcc2ae7 # protomaps/basemaps-assets

for tool in pmtiles curl tar python3; do
  command -v "$tool" >/dev/null || { echo "$tool is required but not installed." >&2; exit 1; }
done

BUILD="${1:-}"
if [ -z "$BUILD" ]; then
  BUILD=$(curl -fsS https://build-metadata.protomaps.dev/builds.json |
    python3 -c "import json,sys; print(json.load(sys.stdin)[-1]['key'].split('.')[0])")
fi
if ! [[ "$BUILD" =~ ^[0-9]{8}$ ]]; then
  echo "Unexpected build name '$BUILD' (expected YYYYMMDD)." >&2
  exit 1
fi

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
STAGE="$TMP/stage"
mkdir -p "$STAGE/fonts" "$STAGE/sprites"

echo "Protomaps build $BUILD, maxzoom $MAXZOOM"
pmtiles extract "https://build.protomaps.com/$BUILD.pmtiles" "$STAGE/world.pmtiles" --maxzoom="$MAXZOOM"

curl -fsSL "https://codeload.github.com/protomaps/basemaps-assets/tar.gz/$ASSETS_COMMIT" | tar -xz -C "$TMP"
SRC="$TMP/basemaps-assets-$ASSETS_COMMIT"

# Some font stacks are symlinks into another stack, so they are copied dereferenced.
# Refuse any link that resolves outside the downloaded tree before copying anything.
python3 - "$SRC" <<'PY'
import os, sys
root = os.path.realpath(sys.argv[1])
for dirpath, dirnames, filenames in os.walk(root):
    for name in dirnames + filenames:
        path = os.path.join(dirpath, name)
        if os.path.islink(path):
            target = os.path.realpath(path)
            if os.path.commonpath([root, target]) != root:
                sys.exit(f"refusing symlink outside the download: {path} -> {target}")
PY

for f in "Noto Sans Regular" "Noto Sans Medium" "Noto Sans Italic" "Noto Sans Devanagari Regular v1"; do
  cp -RL "$SRC/fonts/$f" "$STAGE/fonts/${f// /}"
done
cp "$SRC/fonts/OFL.txt" "$STAGE/fonts/OFL.txt"
for flavor in dark light; do
  cp "$SRC"/sprites/v4/$flavor{.json,.png,@2x.json,@2x.png} "$STAGE/sprites/"
done
echo "$BUILD" > "$STAGE/BUILD"

# Swap in. Remove world.pmtiles first and add it back last: its presence marks the set
# as complete for build-apk.sh. $TMP may be on another volume, where mv is a copy that an
# interrupt can cut short, so world.pmtiles is copied under a temporary name and then
# renamed within $OUT, which is atomic.
mkdir -p "$OUT"
rm -f "$OUT/world.pmtiles" "$OUT/.world.pmtiles.partial"
rm -rf "$OUT/fonts" "$OUT/sprites"
mv "$STAGE/fonts" "$STAGE/sprites" "$STAGE/BUILD" "$OUT/"
mv "$STAGE/world.pmtiles" "$OUT/.world.pmtiles.partial"
mv "$OUT/.world.pmtiles.partial" "$OUT/world.pmtiles"

du -sh "$OUT"/*
