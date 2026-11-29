// Generate src/map/style-dark.json and src/map/style-light.json: the Protomaps
// "dark" and "light" basemap styles, pointed at the offline assets bundled by
// plugins/withMapAssets.js. Re-run after upgrading @protomaps/basemaps:
//   node scripts/make-style.mjs
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { layers, namedFlavor } from '@protomaps/basemaps';

// Asset folders have no spaces (see fetch-map-data.sh), so rename font stacks to match.
const FONT_RENAMES = {
  'Noto Sans Regular': 'NotoSansRegular',
  'Noto Sans Medium': 'NotoSansMedium',
  'Noto Sans Italic': 'NotoSansItalic',
  'Noto Sans Devanagari Regular v1': 'NotoSansDevanagariRegularv1',
};

mkdirSync('src/map', { recursive: true });
rmSync('src/map/style.json', { force: true }); // replaced by the per-theme files

for (const flavor of ['dark', 'light']) {
  let json = JSON.stringify(layers('protomaps', namedFlavor(flavor), { lang: 'en' }));
  for (const [from, to] of Object.entries(FONT_RENAMES)) json = json.split(`"${from}"`).join(`"${to}"`);

  const style = {
    version: 8,
    name: `Offline world (Protomaps ${flavor}, z0-7)`,
    glyphs: 'asset://map/fonts/{fontstack}/{range}.pbf',
    sprite: `asset://map/sprites/${flavor}`,
    sources: {
      protomaps: {
        type: 'vector',
        url: 'pmtiles://asset://map/world.pmtiles',
        attribution: 'Protomaps © OpenStreetMap contributors',
      },
    },
    layers: JSON.parse(json),
  };

  const out = `src/map/style-${flavor}.json`;
  writeFileSync(out, JSON.stringify(style));
  console.log(`wrote ${out} (${style.layers.length} layers)`);
}
