# Flight Companion — Agent Rules

An offline in-flight companion app (GPS readouts, offline map, compass). Expo (SDK 58) /
React Native, TypeScript. Android first, built locally as a sideloaded APK. It graduated
from an idea incubator; the origin notes (idea card, research, flight-test criteria,
handover state) are in `docs/idea/`, which is local only and gitignored.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. Before writing code that touches an Expo
or React Native API, read the `expo` major version in `package.json` and check the
matching docs (`https://docs.expo.dev/versions/v<major>.0.0/`). When docs and the
installed module disagree, the module source in `node_modules/expo-*/ios|android` wins
(for example, `coords.altitude` is above mean sea level on iOS but above the WGS 84
ellipsoid on Android, while the docs say ellipsoid).

## Commands

```bash
npx expo install <package>  # always, instead of npm add: resolves SDK-compatible versions
npm test                    # unit tests in src/*.test.ts (node --test)
npm run typecheck           # tsc --noEmit
npx expo-doctor             # dependency and config check
npx expo run:android        # development build on a phone (no Expo Go: MapLibre is native)
scripts/build-apk.sh        # local release APK (needs scripts/local.env, see README)
npm run nosync              # after any npm install, if the folder is iCloud-synced
                            # (build-apk.sh runs it only with NOSYNC=1 in local.env)
```

Run tests and typecheck before declaring a task done.

## Rules

- **Local builds only.** No EAS cloud builds or `eas update`. Build locally
  (`scripts/build-apk.sh`, `npx expo run:ios|android`).
- **Public repository.** Never commit machine paths, device locations, or anything from
  `docs/idea/`; machine-specific settings go in `scripts/local.env` (gitignored).
- Builds are signed with the building machine's own `~/.android/debug.keystore`
  (`plugins/withSigning.js`); `scripts/build-apk.sh` refuses an APK signed with the React
  Native template's public debug key. Releases go on GitHub Releases: bump `expo.version`
  and `expo.android.versionCode` in `app.json`, build, and attach the APK with its SHA-256.
- `ios/` and `android/` are generated (Continuous Native Generation) and gitignored.
  Configure native behaviour in `app.json` and config plugins, never by hand.
- The app must keep working with no network. Do not add anything that needs one at
  runtime.
- Keep pure logic in `src/flight.ts`, `src/units.ts`, `src/heading.ts` and `src/i18n.ts`
  (no React/Expo imports) so it stays unit-testable.
- `README.md` is the source; `README.zh-Hans.md` and `README.zh-Hant.md` are its
  translations (the one exception to English-only files here). Change all three together,
  keeping the language links at the top.
- Every user-visible string goes through `src/i18n.ts` (`useStrings()`), with all three
  languages (en, zh-Hans, zh-Hant) filled in; a test fails if one is missing.
- Native Android code lives only in the local module `modules/heading-sensor/`; its
  Gradle output goes to `android/build/`, outside the synced source tree.
