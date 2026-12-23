# Flight Companion

**English** | [简体中文](README.zh-Hans.md) | [繁體中文](README.zh-Hant.md)

[![Star this project](https://img.shields.io/badge/Star_this_project-f0b429?style=for-the-badge&logo=github&logoColor=1f2328)](https://github.com/Mikaela0127/offline-flight-companion)

An offline in-flight readout for flights without seatback screens, from the phone's own
sensors: GPS ground speed, altitude, track and position, fix accuracy and age, an
offline world map, and a compass. No network is needed at runtime: it works in
airplane mode.

<p align="center">
  <img src="docs/screenshots/main.png" width="240" alt="Main screen: ground speed 907 km/h, GPS altitude 37,001 ft, track 0° N, with the map card">
  <img src="docs/screenshots/map.png" width="240" alt="Full-screen offline map with the flight track north of the Azores">
  <img src="docs/screenshots/compass.png" width="240" alt="Compass card: phone heading 8° N, with the GPS track marked on the dial">
</p>
<p align="center"><sub>Simulated cruise in the Android emulator: position, speed, altitude and compass were fed by a script. Not a real flight.</sub></p>

Status: prototype. Android is the target (sideloaded APK). iOS builds for the iOS
Simulator, unsigned (see [iOS](#ios-simulator-build-unsigned)); a build signed in Xcode
has been tested on one iPhone. Neither has been tested in flight yet.

The interface is in English, Simplified Chinese (简体中文) and Traditional Chinese
(繁體中文). By default it follows the phone's language; it can be changed in Settings.

## Install

1. Download the APK from [Releases](https://github.com/Mikaela0127/offline-flight-companion/releases).
2. Check the file against the SHA-256 in the release notes: `shasum -a 256 <apk>` on
   macOS, `sha256sum <apk>` on Linux, `certutil -hashfile <apk> SHA256` on Windows.
3. Open it on the phone and allow installing unknown apps.

It needs Android on 64-bit ARM (arm64-v8a, every recent phone) and is about 225 MB,
because the world map is inside. Every release is signed with the same certificate, whose
SHA-256 is `e083655dc804aad4fccb02c9749c6e3c2c847dd46367cd0a1d777055313ad5d5` (a different hash from the file's; check
it with `apksigner verify --print-certs <apk>` from the Android SDK). An update installs
over an earlier version only when the certificates match. To build the app yourself, see
[Android APK](#android-apk-standalone-for-the-flight).

## What it shows

| Readout | Source | Notes |
|---|---|---|
| Ground speed (km/h, kt, mph) | `expo-location` `coords.speed` (m/s) | iOS reports `-1` when invalid; shown as `—`. |
| GPS altitude (ft, m, ± vertical accuracy) | `coords.altitude` | iOS: above mean sea level. Android: above the WGS 84 ellipsoid (can differ by tens of metres). |
| Track (degrees true, cardinal) | `coords.heading` = GPS course over ground | Not the nose heading. Hidden below 1 m/s, where the course is noise. |
| Phone heading (compass) | The local module `modules/heading-sensor`: Android's rotation-vector sensor, iOS's CoreMotion device motion. Without it (a build made before it; the iOS Simulator), the `expo-location` heading. `src/CompassCard.tsx`, `src/heading.ts` | A dial with a north needle that turns as the phone turns; the green marker is where the top of a flat phone points, or the back of an upright one (the `expo-location` fallback on iOS follows the top edge only). True north (declination from `expo-location`), else magnetic. It shows the platform's own accuracy estimate (±°; on iOS, CLHeading's) with marks on the dial. On Android it also warns when the magnetic field strength suggests interference. The GPS track is marked on the dial: in an aircraft, metal and electronics deflect the magnetometer, so the GPS track is the reliable direction of travel. |
| Position | lat/lon | |
| Status, last-fix age, ± accuracy | fix timestamp | Green under 30 s, amber "stale" from 30 s, red "lost" from 2 min. Stale numbers are dimmed. |
| Map | `src/FlightMap.tsx`, bundled Protomaps world tiles (zoom 0-7, ~190 MB) | The card follows the position; tap it for a full-screen map: drag, pinch, rotate, zoom 0 (whole world) to 10 (a big city fills the screen), "◎" re-centres. Beyond zoom 7 the data is enlarged, not more detailed. |
| Settings (⚙ top right) | `src/SettingsScreen.tsx`, `src/settings.tsx`, `src/units.ts` | Language (System / English / 简体中文 / 繁體中文, see below), appearance (System / Light / Dark; the map switches between the Protomaps light and dark styles), speed (km/h, kt, mph), altitude (ft, m; also for the cabin altitude), coordinates (decimal or deg/min/sec). Saved on the device with AsyncStorage. |
| This session | `src/flight.ts` | Time to first fix, share of time with a fix under 30 s old, fix count, max speed and altitude. |
| Cabin altitude (barometer) | `expo-sensors` `Barometer` (hPa) → ISA pressure altitude | Secondary and labelled: a pressurised cabin gives cabin altitude, not aircraft altitude. iOS devices only (not the simulator); many Android phones. |

A cached location replayed from before the app started is shown dimmed and is not
counted as the first fix. Fix ages and session times use the receipt time on a monotonic
clock, so a phone clock that is off (common in airplane mode) does not mark live fixes
stale. The screen is kept awake, because foreground location
updates stop when the phone locks.

## Language

Settings → Language offers System (the default), English, 简体中文 and 繁體中文.
System goes through the phone's preferred languages in order (`expo-localization`) and
takes the first one the app has: Chinese in Traditional script, or without a script from
Taiwan, Hong Kong or Macau (and Cantonese), shows 繁體中文; other Chinese shows 简体中文;
English shows English. With none of these, the app is in English.

Units (km/h, kt, ft, m), compass points (N, NE, …), coordinates and the map's place
names stay as they are in every language: the bundled map style and fonts are Latin
only. The strings live in `src/i18n.ts`; adding a language means adding one more table
there.

## Run

The map uses MapLibre's native module, so the app does not run in Expo Go; it needs a
native build. Android is the supported target; iOS runs in the iOS Simulator:

```bash
npm install
scripts/build-apk.sh                 # standalone release APK, see below
npx expo run:android                 # or a development build on a connected phone
scripts/build-ios.sh                 # unsigned iOS Simulator release build, see below
npx expo run:ios                     # or a development build in the iOS Simulator
```

Both platforms bundle the same offline map (`plugins/withMapAssets.js`).

## Android APK (standalone, for the flight)

```bash
scripts/build-apk.sh
# -> android/app/build/outputs/apk/release/app-release.apk
```

The script is local only (no EAS). It expects:

- JDK 17: `brew install openjdk@17`.
- An Android SDK with `platform-tools`, `platforms;android-37.0`, `build-tools;37.0.0`,
  `ndk;27.1.12297006` and `cmake;3.22.1` (`brew install --cask
  android-commandlinetools`, then `sdkmanager`).
- `ANDROID_HOME` set, in the environment or in `scripts/local.env` (copy
  `scripts/local.env.example`). That file can also name a disk image holding the SDK,
  which the script mounts when needed: useful when the SDK lives on an exFAT external
  disk, which lacks the symlinks and Unix permissions the NDK needs.
- The offline map: `scripts/fetch-map-data.sh` downloads a Protomaps world basemap build
  and extracts zoom 0-7 (~190 MB) into `map-data/`; the build script runs it if needed.

The build uses only arm64-v8a, and caps memory at a 3 GB Gradle heap and two workers.
Release builds are signed with the maintainer's release key, named in
`scripts/local.env` (`RELEASE_KEYSTORE`, `RELEASE_KEY_ALIAS`, `RELEASE_CERT_SHA256`; see
`scripts/local.env.example`). Gradle never sees that key: after the build,
`scripts/build-apk.sh` re-signs the APK with `apksigner`, which gets the password from the
macOS Keychain on standard input through a pipe; it is never written to a file, put on a
command line or in the environment. Without a release key the build is signed with the
building machine's own
`~/.android/debug.keystore` (unique to the machine, fine for sideloading your own build),
never with the debug key that ships with the React Native template, which is the same in
every project and public. `scripts/build-apk.sh` prints the signing certificate's SHA-256
and fails if it is the template key, if there is more than one signer, or if it differs
from `RELEASE_CERT_SHA256` when that is set. Android only installs an update signed with
the same key. This is not a Play Store release.

To install it, either copy the APK to the phone and open it (allow "install unknown
apps"), or enable USB debugging and run
`$ANDROID_HOME/platform-tools/adb install -r <apk>`.

## iOS (Simulator build, unsigned)

```bash
scripts/build-ios.sh
# -> ios/build/Build/Products/Release-iphonesimulator/FlightCompanion.app
xcrun simctl install booted ios/build/Build/Products/Release-iphonesimulator/FlightCompanion.app
xcrun simctl launch booted local.personal.flightcompanion
```

The script is local only (no EAS) and builds a Release app for the iOS Simulator with
code signing turned off: no Apple ID, team, certificate or provisioning profile. It
expects:

- Xcode with an iOS Simulator runtime, and a Simulator booted for the install step
  (`open -a Simulator`).
- CocoaPods: `brew install cocoapods`. The script runs `pod install` with a UTF-8
  locale; the first run downloads the CocoaPods specs and MapLibre's Swift package.
- The offline map in `map-data/`, as for Android (the script runs
  `scripts/fetch-map-data.sh` if needed). It is copied into the app as `map/`, so the
  app is about as large as the APK.

It runs `expo prebuild` for iOS, `pod install` and `xcodebuild`, and builds only this
Mac's architecture (set `IOS_SIM_ARCHS="arm64 x86_64"` for both). With `NOSYNC=1` (in
the environment or `scripts/local.env`) it keeps generated folders out of iCloud
Drive, as `build-apk.sh` does.

In the Simulator, set a position or a route under Features → Location. The Simulator
has no barometer, so the cabin altitude card says so.

The app needs iOS 17 or later (`ios.deploymentTarget` in `app.json`).

### On an iPhone

A Simulator build does not run on an iPhone; the app has to be signed with your own Apple
account. These steps were tested on one iPhone with a free account (Personal Team):

1. Run `scripts/build-ios.sh` once. It generates the Xcode project and adds the map.
2. Open `ios/FlightCompanion.xcworkspace` and add your Apple account under Xcode →
   Settings → Accounts.
3. Select the FlightCompanion target → Signing & Capabilities: choose your team and a
   bundle identifier of your own.
4. Product → Scheme → Edit Scheme → Run: set Build Configuration to **Release**. The
   default, Debug, loads its code from a development server on the Mac, so it does not
   work offline.
5. Turn on Developer Mode on the phone (Settings → Privacy & Security), select the phone
   as the run destination and run.
6. If iOS refuses to open the app, trust your account under Settings → General → VPN &
   Device Management.

With a free account the app stops opening after 7 days, until you run it from Xcode
again: install it shortly before the flight. Running `scripts/build-ios.sh` again can
reset the team, the bundle identifier and the build configuration.

## Test

```bash
npm test            # unit tests in src/*.test.ts (node --test)
npm run typecheck
```

## Layout

- `App.tsx` — the single screen.
- `src/sensors.ts` — hooks: GPS watch (BestForNavigation, ~1 Hz), barometer, heading.
- `src/flight.ts`, `src/units.ts`, `src/heading.ts`, `src/i18n.ts` — pure, unit-tested
  logic: unit conversion, validity of raw fields, ISA pressure altitude, session
  statistics, compass maths, UI strings and the system-language choice.
- `src/FlightMap.tsx`, `src/CompassCard.tsx`, `src/SettingsScreen.tsx` — the cards.
- `modules/heading-sensor/` — a small local Expo module for the fused heading and its
  accuracy estimate: the rotation-vector sensor on Android, CoreMotion on iOS.
- `plugins/withMapAssets.js`, `scripts/` — map bundling (Android and iOS), the local APK
  build and the iOS Simulator build.

## Licence

Code: MIT (see `LICENSE`). The generated map styles in `src/map/` come from Protomaps
under BSD-3-Clause; map data © OpenStreetMap contributors under the ODbL; Noto fonts
under the SIL Open Font License. Details and full texts: `THIRD_PARTY_NOTICES.md`. The
map data and fonts are downloaded at build time and not part of this repository.
