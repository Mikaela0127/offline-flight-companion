#!/usr/bin/env bash
# Build an unsigned iOS Simulator Release app locally (no EAS, no Apple ID, nothing
# uploaded). The result runs in the iOS Simulator only: a real iPhone needs the app
# signed with your own Apple account, which this script does not do.
#
# Needs Xcode (with an iOS Simulator runtime) and CocoaPods (`brew install cocoapods`).
# The first run downloads CocoaPods specs and MapLibre's Swift package.
#
# Usage: scripts/build-ios.sh            (from anywhere in the project)
# Output: ios/build/Build/Products/Release-iphonesimulator/<App>.app
#
# Optional environment (or scripts/local.env):
#   NOSYNC=1         keep generated folders out of iCloud Drive (see scripts/nosync.sh)
#   IOS_SIM_ARCHS    simulator architectures to build (default: this Mac's, from uname -m)
set -euo pipefail
unset CDPATH # a caller's CDPATH could send cd elsewhere

HERE="$(cd -- "$(dirname -- "$0")" && pwd)"
if [ -f "$HERE/local.env" ]; then
  # shellcheck disable=SC1091
  . "$HERE/local.env"
fi
cd -- "$HERE/.."

# CocoaPods fails on non-UTF-8 locales.
export LANG=en_US.UTF-8
export LC_ALL=en_US.UTF-8

for tool in pod npx; do
  command -v "$tool" >/dev/null || { echo "$tool is required but not installed." >&2; exit 1; }
done
# /usr/bin/xcodebuild exists even with only the Command Line Tools selected; it fails
# there, so check it runs before spending time on prebuild and pod install.
if ! xcodebuild -version >/dev/null 2>&1; then
  echo "xcodebuild does not run: install Xcode and select it (xcode-select -s)." >&2
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "node_modules is missing. Run npm install (or npm ci) first." >&2
  exit 1
fi

run_nosync() {
  if [ "${NOSYNC:-0}" = 1 ]; then
    scripts/nosync.sh
  fi
}

# Restore the *.nosync links before anything is downloaded or generated.
run_nosync

# The files plugins/withMapAssets.js requires (REQUIRED_FILES there).
MAP_FILES=(world.pmtiles fonts/OFL.txt sprites/dark.json sprites/light.json)
map_complete() {
  for f in "${MAP_FILES[@]}"; do
    [ -f "$1/$f" ] || return 1
  done
}

if ! map_complete map-data; then
  scripts/fetch-map-data.sh
fi

# Re-apply config plugins (app.json, the map folder from plugins/withMapAssets.js).
# --no-clean keeps a symlinked ios/ and the earlier build output; pods are installed
# below, with the UTF-8 locale set.
npx expo prebuild --platform ios --no-install --no-clean
run_nosync

(cd -- ios && pod install)

WORKSPACE=""
for candidate in ios/*.xcworkspace; do
  if [ -d "$candidate" ]; then WORKSPACE="$candidate"; fi
done
if [ -z "$WORKSPACE" ]; then
  echo "No .xcworkspace in ios/ after pod install." >&2
  exit 1
fi
SCHEME="$(basename "$WORKSPACE" .xcworkspace)"
ARCHS_TO_BUILD="${IOS_SIM_ARCHS:-$(uname -m)}"

# Unsigned: CODE_SIGNING_ALLOWED=NO skips signing entirely, so no team, certificate or
# provisioning profile is needed. The linker still gives arm64 binaries the ad-hoc
# signature the Simulator requires.
xcodebuild \
  -workspace "$WORKSPACE" \
  -scheme "$SCHEME" \
  -configuration Release \
  -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath ios/build \
  ARCHS="$ARCHS_TO_BUILD" \
  ONLY_ACTIVE_ARCH=NO \
  CODE_SIGNING_ALLOWED=NO \
  build

APP="ios/build/Build/Products/Release-iphonesimulator/$SCHEME.app"
if [ ! -d "$APP" ]; then
  echo "Build finished but $APP is missing." >&2
  exit 1
fi
# The styles load the map from <App>.app/map/ (asset:// URLs); fail if it is not there.
if ! map_complete "$APP/map"; then
  echo "$APP has no complete map/ folder; check plugins/withMapAssets.js." >&2
  exit 1
fi
du -sh "$APP"
echo
echo "To install in a booted Simulator:"
echo "  xcrun simctl install booted \"$APP\""
echo "  xcrun simctl launch booted $(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist")"
