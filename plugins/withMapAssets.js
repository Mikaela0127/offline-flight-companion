// Expo config plugin: bundle the offline map (map-data/, from scripts/fetch-map-data.sh)
// into the app under map/, where the styles in src/map/ find it through asset:// and
// pmtiles://asset:// URLs on both platforms.
//
// - Android: copied into the APK as assets under map/ (read by AAssetManager). PMTiles
//   archives are read with range requests, so they must be stored uncompressed.
// - iOS: copied to ios/<project>/map/ and added to the app target as a folder reference,
//   so it lands at <App>.app/map/. MapLibre Native iOS resolves asset:// against the
//   main bundle's resource folder, with byte ranges for PMTiles; bundle resources are
//   plain files, so nothing like noCompress is needed.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withAppBuildGradle, withXcodeProject } = require('expo/config-plugins');

const NO_COMPRESS_MARKER = '// withMapAssets: noCompress';
const REQUIRED_FILES = ['world.pmtiles', 'fonts/OFL.txt', 'sprites/dark.json', 'sprites/light.json'];
/** Folder name inside the app; the styles' asset://map/... URLs depend on it. */
const BUNDLE_FOLDER = 'map';

function mapDataDir(projectRoot) {
  const src = path.join(projectRoot, 'map-data');
  for (const required of REQUIRED_FILES) {
    if (!fs.existsSync(path.join(src, required))) {
      throw new Error(`map-data/${required} is missing. Run scripts/fetch-map-data.sh first.`);
    }
  }
  return src;
}

function withAndroidMapAssets(config) {
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const src = mapDataDir(cfg.modRequest.projectRoot);
      const dest = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/assets/map');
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

const unquote = (s) => (typeof s === 'string' ? s.replace(/^"(.*)"$/, '$1') : s);

function withIosMapAssets(config) {
  config = withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const src = mapDataDir(cfg.modRequest.projectRoot);
      const dest = path.join(cfg.modRequest.platformProjectRoot, cfg.modRequest.projectName, BUNDLE_FOLDER);
      // A fresh copy each time, so files removed from map-data/ do not linger. Follow
      // symlinks (map-data is often a link to map-data.nosync): Xcode would copy a
      // link into the app as a link. On APFS the copy is a clone and takes no space.
      fs.rmSync(dest, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.cpSync(src, dest, {
        recursive: true,
        dereference: true,
        mode: fs.constants.COPYFILE_FICLONE,
        filter: (from) => path.basename(from) !== '.DS_Store',
      });
      return cfg;
    },
  ]);

  return withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    const projectName = cfg.modRequest.projectName;

    // The app's group, under the main group: named after the project, with or without
    // its own path (file paths in it are relative to that path, else to ios/).
    const { firstProject } = project.getFirstProject();
    const mainGroup = project.getPBXGroupByKey(firstProject.mainGroup);
    const groupKey = mainGroup.children
      .map((child) => child.value)
      .find((key) => {
        const group = project.getPBXGroupByKey(key);
        return group && (unquote(group.name) === projectName || unquote(group.path) === projectName);
      });
    if (!groupKey) {
      throw new Error(`withMapAssets: no group named ${projectName} in the Xcode project`);
    }
    const group = project.getPBXGroupByKey(groupKey);
    const filePath = unquote(group.path) === projectName ? BUNDLE_FOLDER : `${projectName}/${BUNDLE_FOLDER}`;

    const target = project.getTarget('com.apple.product-type.application');
    if (!target) {
      throw new Error('withMapAssets: no application target in the Xcode project');
    }

    // addFile returns null when the reference already exists (prebuild --no-clean),
    // so the folder is added to the group and the Copy Bundle Resources phase once.
    // lastKnownFileType "folder" makes it a folder reference: Xcode copies the whole
    // directory tree into the app as map/, instead of treating it as a group.
    const file = project.addFile(filePath, groupKey, { lastKnownFileType: 'folder' });
    if (file) {
      // node-xcode writes unset fields as the literal "undefined"; drop them.
      const ref = project.pbxFileReferenceSection()[file.fileRef];
      for (const key of Object.keys(ref)) {
        if (ref[key] === undefined) delete ref[key];
      }
      file.uuid = project.generateUuid();
      file.target = target.uuid;
      // Names the build phase in the build file's comment ("map in Resources"); node-xcode
      // has no default group for folder references and would write "undefined".
      file.group = 'Resources';
      project.addToPbxBuildFileSection(file);
      project.addToPbxResourcesBuildPhase(file);
    }
    return cfg;
  });
}

function withMapAssets(config) {
  return withIosMapAssets(withAndroidMapAssets(config));
}

module.exports = withMapAssets;
