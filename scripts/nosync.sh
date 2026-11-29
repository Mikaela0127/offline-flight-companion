#!/usr/bin/env bash
# Keep generated folders out of iCloud Drive, which skips names ending in .nosync.
# Each folder lives in <name>.nosync with a <name> symlink to it. Only useful when the
# project sits in an iCloud-synced folder such as ~/Documents; build-apk.sh runs it only
# when NOSYNC=1 is set (in the environment or scripts/local.env).
#
# npm replaces a symlinked node_modules with a real folder, so run this after every
# `npm install` / `npx expo install`:   npm run nosync
#
# When both <name> (a real folder) and <name>.nosync exist, <name> is the fresh copy:
# for node_modules, android and ios the stale <name>.nosync is deleted (regenerable).
# map-data is never deleted, since it is a 190 MB download: the script stops instead.
# When neither map-data nor map-data.nosync exists, map-data.nosync is created and linked
# so a later download lands outside the sync.
set -euo pipefail
cd "$(dirname "$0")/.."

for name in node_modules android ios map-data; do
  stale="$name.nosync"
  if [ -L "$name" ]; then
    # Repair a dangling link when the .nosync folder is there.
    if [ ! -e "$name" ] && [ -d "$stale" ]; then
      ln -sfn "$stale" "$name"
      echo "$name -> $stale (link repaired)"
    fi
  elif [ -d "$name" ]; then
    if [ -e "$stale" ] || [ -L "$stale" ]; then
      # A dangling <name>.nosync link falls through to rm -rf, which removes only the link.
      if [ "$name" = map-data ] && [ -e "$stale" ]; then
        if [ -d "$stale" ] && [ -z "$(ls -A "$name")" ]; then
          rmdir "$name" # an empty leftover folder; keep the downloaded data
          ln -s "$stale" "$name"
          echo "$name -> $stale (empty folder replaced by the link)"
          continue
        fi
        echo "Both map-data/ and map-data.nosync/ exist. Keep one (delete or rename the other) and rerun." >&2
        exit 1
      fi
      echo "removing stale $stale"
      rm -rf "$stale"
    fi
    mv "$name" "$stale"
    ln -s "$stale" "$name"
    echo "$name -> $stale"
  elif [ ! -e "$name" ] && [ -d "$stale" ]; then
    ln -s "$stale" "$name"
    echo "$name -> $stale (link restored)"
  elif [ "$name" = map-data ] && [ ! -e "$name" ] && [ ! -e "$stale" ] && [ ! -L "$stale" ]; then
    mkdir "$stale"
    ln -s "$stale" "$name"
    echo "$name -> $stale (created for the download)"
  fi
done
# prebuild keeps a symlinked android/ only with --no-clean (SDK 58 cleans by default),
# so always pass --no-clean; build-apk.sh does.
