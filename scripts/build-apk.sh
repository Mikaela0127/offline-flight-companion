#!/usr/bin/env bash
# Build a sideloadable release APK locally (no EAS, nothing uploaded).
#
# Needs JDK 17 and an Android SDK. Machine-specific locations go in the gitignored
# scripts/local.env (copy scripts/local.env.example), for example an Android SDK kept on
# an external disk image that this script mounts when needed.
#
# Usage: scripts/build-apk.sh            (from the project root)
# Output: android/app/build/outputs/apk/release/app-release.apk
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$HERE/local.env" ]; then
  # shellcheck disable=SC1091
  . "$HERE/local.env"
fi

: "${ANDROID_HOME:?Set ANDROID_HOME (in the environment or scripts/local.env)}"

# The SDK may live on a disk image (DEVTOOLS_IMAGE) that is not mounted yet.
if [ ! -d "$ANDROID_HOME" ] && [ -n "${DEVTOOLS_IMAGE:-}" ]; then
  if [ ! -e "$DEVTOOLS_IMAGE" ]; then
    echo "Disk image not found at $DEVTOOLS_IMAGE. Is the disk plugged in?" >&2
    exit 1
  fi
  echo "Mounting $DEVTOOLS_IMAGE"
  hdiutil attach "$DEVTOOLS_IMAGE" -nobrowse -owners on >/dev/null
fi
if [ ! -d "$ANDROID_HOME" ]; then
  echo "ANDROID_HOME not found: $ANDROID_HOME" >&2
  exit 1
fi
export ANDROID_HOME

export JAVA_HOME="${JAVA_HOME_17:-${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}}"
if [ ! -x "$JAVA_HOME/bin/java" ]; then
  echo "JDK 17 not found at $JAVA_HOME. Set JAVA_HOME_17 (or JAVA_HOME)." >&2
  exit 1
fi
if ! "$JAVA_HOME/bin/java" -version 2>&1 | grep -q 'version "17'; then
  echo "$JAVA_HOME is not JDK 17 (the Android build needs 17). Set JAVA_HOME_17." >&2
  exit 1
fi
if [ -n "${GRADLE_USER_HOME:-}" ]; then
  export GRADLE_USER_HOME
fi

cd "$HERE/.."

if [ ! -d node_modules ]; then
  echo "node_modules is missing. Run npm install (or npm ci) first." >&2
  exit 1
fi

run_nosync() {
  if [ "${NOSYNC:-0}" = 1 ]; then
    scripts/nosync.sh
  fi
}

# With NOSYNC=1 (iCloud-synced folder), generated folders live in *.nosync behind
# symlinks (see scripts/nosync.sh). Restore the links before anything is downloaded or
# generated, so the map data goes straight into map-data.nosync.
run_nosync

# world.pmtiles is moved into place last by fetch-map-data.sh, but check the rest too.
if [ ! -f map-data/world.pmtiles ] || [ ! -f map-data/fonts/OFL.txt ] || [ ! -f map-data/sprites/dark.json ]; then
  scripts/fetch-map-data.sh
fi

# Always re-apply config plugins (cheap), so app.json changes and the map assets
# (plugins/withMapAssets.js) reach android/. Since SDK 58 prebuild wipes and recreates
# android/ unless told --no-clean, which would also throw away the Gradle build output.
# Re-link afterwards in case prebuild created a fresh android/.
npx expo prebuild --platform android --no-install --no-clean
run_nosync

# Memory limits: one Gradle daemon capped at 3 GB, Kotlin daemon at 1 GB, two workers,
# and only arm64-v8a (every recent Android phone) instead of four ABIs.
cd android
# Do not leave the Gradle daemon (and the Kotlin daemon it owns) holding RAM, even
# when the build fails.
trap './gradlew --stop >/dev/null 2>&1 || true' EXIT
./gradlew assembleRelease \
  --max-workers=2 \
  -Dorg.gradle.jvmargs="-Xmx3g -XX:MaxMetaspaceSize=768m" \
  -Pkotlin.daemon.jvmargs="-Xmx1g" \
  -PreactNativeArchitectures=arm64-v8a

APK=app/build/outputs/apk/release/app-release.apk
ls -lh "$APK"

# Show which key signed the APK. plugins/withSigning.js uses this machine's own debug
# keystore; the React Native template's public debug key must never sign a build. Use
# the last build-tools (in glob order) with an executable apksigner; any version can read
# the certificate.
TEMPLATE_CERT=fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c
APKSIGNER=""
for candidate in "$ANDROID_HOME"/build-tools/*/apksigner; do
  if [ -f "$candidate" ] && [ -x "$candidate" ]; then APKSIGNER="$candidate"; fi
done
if [ -z "$APKSIGNER" ]; then
  echo "apksigner not found under $ANDROID_HOME/build-tools; cannot check the signing key." >&2
  exit 1
fi
CERTS=$("$APKSIGNER" verify --print-certs "$APK")
# Signer lines look like "V2 Signer: certificate SHA-256 digest: <hex>" or, with several
# signers, "Signer #1 certificate SHA-256 digest: <hex>"; source-stamp lines are skipped.
# awk reads all input (no early pipe close under pipefail); digests are de-duplicated
# because one key can appear once per signature scheme.
CERT_LIST=$(awk '/^(V[0-9]+ )?Signer( #[0-9]+)?:? certificate SHA-256 digest: / { print $NF }' <<<"$CERTS" | sort -u)
CERT_COUNT=$(grep -c . <<<"$CERT_LIST" || true)
if [ "$CERT_COUNT" -ne 1 ]; then
  echo "Expected exactly one signing certificate in $APK, found $CERT_COUNT." >&2
  exit 1
fi
CERT=$CERT_LIST
echo "Signing certificate SHA-256: $CERT"
if [ "$CERT" = "$TEMPLATE_CERT" ]; then
  echo "Signed with the React Native template's public debug key; see plugins/withSigning.js." >&2
  exit 1
fi
# Optional pin (scripts/local.env): the certificate published releases are signed with.
# A regenerated or different keystore would produce an APK that cannot update installs.
if [ -n "${RELEASE_CERT_SHA256:-}" ] && [ "$CERT" != "$RELEASE_CERT_SHA256" ]; then
  echo "Signed with $CERT, not RELEASE_CERT_SHA256 from scripts/local.env." >&2
  exit 1
fi
