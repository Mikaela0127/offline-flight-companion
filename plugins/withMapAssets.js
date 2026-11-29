// Expo config plugin: bundle the offline map (map-data/, from scripts/fetch-map-data.sh)
// into the Android APK as assets under map/, readable by MapLibre via asset:// and
// pmtiles://asset:// URLs. PMTiles archives are read with range requests, so they
// must be stored uncompressed in the APK.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withAppBuildGradle } = require('expo/config-plugins');

const NO_COMPRESS_MARKER = '// withMapAssets: noCompress';

function withMapAssets(config) {
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const src = path.join(cfg.modRequest.projectRoot, 'map-data');
      const dest = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/assets/map');
      for (const required of ['world.pmtiles', 'fonts/OFL.txt', 'sprites/dark.json', 'sprites/light.json']) {
        if (!fs.existsSync(path.join(src, required))) {
          throw new Error(`map-data/${required} is missing. Run scripts/fetch-map-data.sh first.`);
        }
      }
      fs.rmSync(dest, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.cpSync(src, dest, { recursive: true });
      return cfg;
    },
  ]);

  return withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(NO_COMPRESS_MARKER)) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /\r?\nandroid\s*\{\r?\n/,
        `\nandroid {\n    ${NO_COMPRESS_MARKER}\n    androidResources {\n        noCompress += ['pmtiles']\n    }\n`,
      );
      if (!cfg.modResults.contents.includes(NO_COMPRESS_MARKER)) {
        throw new Error('withMapAssets: could not find the android { block in app/build.gradle');
      }
    }
    return cfg;
  });
}

module.exports = withMapAssets;
