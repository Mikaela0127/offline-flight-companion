// UI strings in English, Simplified Chinese and Traditional Chinese, and the rule that
// picks one from the phone's preferred languages. Pure, no React imports, so it runs
// under `node --test`. Units (km/h, kt, ft, m), compass points (N, NE, ...) and the
// OpenStreetMap credit stay as they are in every language.
import { formatDuration } from './flight.ts';

export type Lang = 'en' | 'zh-Hans' | 'zh-Hant';
export type LangPref = 'system' | Lang;
export const LANG_PREFS: readonly LangPref[] = ['system', 'en', 'zh-Hans', 'zh-Hant'];

/** Each language's own name, shown the same way in every UI language. */
export const LANG_NAMES: Record<Lang, string> = { en: 'English', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文' };

/** The fields of an expo-localization `Locale` that the choice needs. */
export interface LocaleLike {
  languageTag: string;
  languageCode: string | null;
  languageScriptCode: string | null;
  /** The region of the language itself (zh-TW -> TW); expo-localization has it, tests may not. */
  languageRegionCode?: string | null;
  /** The phone's region setting, which can differ from the language's region. */
  regionCode: string | null;
}

const HANT_REGIONS = ['TW', 'HK', 'MO'];

/**
 * Language, script and region subtags of a BCP 47 tag. Parsing stops at the first
 * singleton (-u-, -t-, -x-), whose extension values such as `-u-nu-latn` are not subtags
 * of the language; Android adds them for regional preferences (`en-GB-u-mu-celsius`).
 */
function parseTag(tag: string): { language: string; script: string; region: string } {
  const parts = tag.replace(/_/g, '-').split('-');
  const end = parts.findIndex((p, i) => i > 0 && p.length === 1);
  const rest = (end === -1 ? parts : parts.slice(0, end)).slice(1);
  return {
    language: (parts[0] ?? '').toLowerCase(),
    script: rest.find((p) => /^[A-Za-z]{4}$/.test(p))?.toLowerCase() ?? '',
    region: rest.find((p) => /^([A-Za-z]{2}|\d{3})$/.test(p))?.toUpperCase() ?? '',
  };
}

/**
 * The first of the phone's preferred languages that the app has: Chinese in Traditional
 * script, or without a script Chinese of Taiwan, Hong Kong or Macau and Cantonese, is
 * Traditional; other Chinese is Simplified. Anything else falls back to English.
 */
export function resolveLang(locales: readonly LocaleLike[]): Lang {
  for (const l of locales) {
    const tag = parseTag(l.languageTag);
    const language = (l.languageCode || tag.language).toLowerCase();
    if (language === 'en') return 'en';
    if (language !== 'zh' && language !== 'yue') continue;
    const script = (l.languageScriptCode || tag.script).toLowerCase();
    if (script === 'hant') return 'zh-Hant';
    if (script === 'hans') return 'zh-Hans';
    if (language === 'yue') return 'zh-Hant'; // Cantonese is usually written in Traditional script
    // The language's own region first: the phone's region setting can be elsewhere.
    const region = (tag.region || l.languageRegionCode || l.regionCode || '').toUpperCase();
    return HANT_REGIONS.includes(region) ? 'zh-Hant' : 'zh-Hans';
  }
  return 'en';
}

/** Durations in Chinese: "12 秒", "4 分 2 秒", "1 小時 5 分". */
const zhDuration =
  (hour: string) =>
  (ms: number): string => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (total < 60) return `${s} 秒`;
    return h > 0 ? `${h} ${hour} ${m} 分` : `${m} 分 ${s} 秒`;
  };

export const pickLang = (pref: LangPref, locales: readonly LocaleLike[]): Lang =>
  pref === 'system' ? resolveLang(locales) : pref;

export interface Strings {
  /** A duration such as an age or the time to first fix. */
  duration: (ms: number) => string;

  // Status line
  requesting: string;
  denied: string;
  servicesOff: string;
  gpsError: (message: string) => string;
  unknown: string;
  cachedOnly: string;
  searching: (elapsed: string) => string;
  gpsLost: string;
  gpsStale: string;
  gpsTracking: string;
  lastFix: (age: string) => string;
  ago: (duration: string) => string;

  // Main screen
  settings: string;
  groundSpeed: string;
  gpsAltitude: string;
  track: string;
  trackSub: string;
  position: string;
  session: string;
  timeToFirstFix: string;
  freshFix: string;
  fixesReceived: string;
  maxSpeed: string;
  maxAltitude: string;
  cabin: string;
  noBarometer: string;
  cabinPressure: string;
  cabinAltitude: string;
  cabinNote: string;
  offlineNote: string;

  // Compass
  compassTitle: string;
  calibration: Record<'none' | 'low' | 'medium' | 'high', string>;
  calibrationDetail: (level: string) => string;
  field: (uT: number) => string;
  gyro: string;
  waitingCompass: string;
  trueNorth: string;
  magneticNorth: string;
  accuracy: (errorDeg: number, quality: 'good' | 'fair' | 'poor') => string;
  interference: string;
  calibrate: string;
  north: string;
  gpsTrack: string;
  whenMoving: string;
  errorRange: string;
  compassNoteAndroid: string;
  compassNoteIos: string;

  // Map
  waitingGps: string;
  openMap: string;
  tapToExpand: string;
  zoom: string;
  closeMap: string;
  zoomIn: string;
  zoomOut: string;
  wholeWorld: string;
  centerOnMe: string;

  // Settings
  done: string;
  system: string;
  language: string;
  languageNote: string;
  appearance: string;
  appearanceNote: string;
  light: string;
  dark: string;
  speed: string;
  knots: string;
  altitude: string;
  altitudeNote: string;
  feet: string;
  metres: string;
  coordinates: string;
  credits: string;
}

const en: Strings = {
  duration: (ms) => formatDuration(ms),

  requesting: 'Requesting location permission…',
  denied: 'Location permission denied. Enable it in Settings.',
  servicesOff: 'Location services are off. Turn them on (airplane mode is fine).',
  gpsError: (m) => `GPS error: ${m}`,
  unknown: 'unknown',
  cachedOnly: 'Only a cached fix so far. ',
  searching: (d) => `Searching for GPS… ${d}`,
  gpsLost: 'GPS lost',
  gpsStale: 'GPS stale',
  gpsTracking: 'GPS tracking',
  lastFix: (a) => `Last fix ${a}`,
  ago: (d) => `${d} ago`,

  settings: 'Settings',
  groundSpeed: 'Ground speed',
  gpsAltitude: 'GPS altitude',
  track: 'Track (GPS course, true)',
  trackSub: 'Direction of travel over the ground',
  position: 'Position',
  session: 'This session',
  timeToFirstFix: 'Time to first fix',
  freshFix: 'Fresh fix (< 30 s)',
  fixesReceived: 'Fixes received',
  maxSpeed: 'Max ground speed',
  maxAltitude: 'Max GPS altitude',
  cabin: 'Cabin altitude (barometer)',
  noBarometer: 'No barometer on this device.',
  cabinPressure: 'Cabin pressure',
  cabinAltitude: 'Cabin altitude (ISA)',
  cabinNote: 'The cabin is pressurised, so this is the cabin’s pressure altitude, not the aircraft’s.',
  offlineNote: 'Works offline from the phone’s GPS. Sit by a window, keep the app open; the screen stays on.',

  compassTitle: 'Phone heading (compass)',
  calibration: { none: 'none', low: 'low', medium: 'medium', high: 'high' },
  calibrationDetail: (l) => `calibration ${l}`,
  field: (uT) => `field ${uT} µT`,
  gyro: 'gyro-stabilised',
  waitingCompass: 'Waiting for the compass…',
  trueNorth: 'True north',
  magneticNorth: 'Magnetic north',
  accuracy: (e, q) => `±${e}° · ${q} accuracy`,
  interference: 'Magnetic interference nearby: the heading may be off. Move away from metal and speakers.',
  calibrate: 'Move the phone in a figure 8, away from metal and electronics, to calibrate.',
  north: 'North',
  gpsTrack: 'GPS track',
  whenMoving: ' (when moving)',
  errorRange: 'Error range',
  compassNoteAndroid:
    'Points where the top of a flat phone, or the back of an upright one, faces. In an aircraft, metal and electronics can deflect the compass; the GPS track is the reliable direction of travel.',
  compassNoteIos:
    'Points where the top of the phone faces. In an aircraft, metal and electronics can deflect the compass; the GPS track is the reliable direction of travel.',

  waitingGps: 'Waiting for GPS',
  openMap: 'Open full-screen map',
  tapToExpand: '⤢ Tap to expand',
  zoom: 'zoom',
  closeMap: 'Close map',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  wholeWorld: 'Show the whole world',
  centerOnMe: 'Center on my position',

  done: 'Done',
  system: 'System',
  language: 'Language',
  languageNote: 'System follows the phone’s language; languages other than Chinese show English.',
  appearance: 'Appearance',
  appearanceNote: 'System follows the phone’s light/dark setting. The map changes with it.',
  light: 'Light',
  dark: 'Dark',
  speed: 'Speed',
  knots: 'knots',
  altitude: 'Altitude',
  altitudeNote: 'Also used for the cabin altitude.',
  feet: 'feet',
  metres: 'metres',
  coordinates: 'Coordinates',
  credits:
    'Map data © OpenStreetMap contributors, available under the Open Database License (openstreetmap.org/copyright). Map tiles and styles: Protomaps (BSD-3-Clause; design CC0). Fonts: Noto Sans (SIL Open Font License 1.1).',
};

const zhHans: Strings = {
  duration: zhDuration('小时'),

  requesting: '正在请求定位权限…',
  denied: '定位权限被拒绝，请在系统设置中开启。',
  servicesOff: '定位服务已关闭，请开启（飞行模式下也可以）。',
  gpsError: (m) => `GPS 错误：${m}`,
  unknown: '未知',
  cachedOnly: '目前只有缓存的位置。',
  searching: (d) => `正在搜索 GPS… ${d}`,
  gpsLost: 'GPS 信号丢失',
  gpsStale: 'GPS 数据过时',
  gpsTracking: 'GPS 已定位',
  lastFix: (a) => `上次定位 ${a}`,
  ago: (d) => `${d}前`,

  settings: '设置',
  groundSpeed: '地速',
  gpsAltitude: 'GPS 高度',
  track: '航迹（GPS 航向，真北）',
  trackSub: '相对地面的移动方向',
  position: '位置',
  session: '本次记录',
  timeToFirstFix: '首次定位耗时',
  freshFix: '及时定位占比（< 30 秒）',
  fixesReceived: '收到定位次数',
  maxSpeed: '最高地速',
  maxAltitude: '最高 GPS 高度',
  cabin: '客舱高度（气压计）',
  noBarometer: '此设备没有气压计。',
  cabinPressure: '客舱气压',
  cabinAltitude: '客舱高度（ISA）',
  cabinNote: '客舱有增压，这是客舱的气压高度，不是飞机的高度。',
  offlineNote: '仅靠手机 GPS 离线运行。请坐在靠窗位置并保持应用开启，屏幕会保持常亮。',

  compassTitle: '手机朝向（指南针）',
  calibration: { none: '无', low: '低', medium: '中', high: '高' },
  calibrationDetail: (l) => `校准程度：${l}`,
  field: (uT) => `磁场 ${uT} µT`,
  gyro: '陀螺仪稳定',
  waitingCompass: '正在等待指南针…',
  trueNorth: '真北',
  magneticNorth: '磁北',
  accuracy: (e, q) => `±${e}° · 精度${{ good: '良好', fair: '一般', poor: '差' }[q]}`,
  interference: '附近有磁场干扰，朝向可能不准。请远离金属和扬声器。',
  calibrate: '请远离金属和电子设备，以 8 字形移动手机进行校准。',
  north: '北',
  gpsTrack: 'GPS 航迹',
  whenMoving: '（移动时）',
  errorRange: '误差范围',
  compassNoteAndroid:
    '指示平放手机顶部、或竖起手机背面所朝的方向。在飞机上，金属和电子设备会使指南针偏转；GPS 航迹才是可靠的移动方向。',
  compassNoteIos: '指示手机顶部所朝的方向。在飞机上，金属和电子设备会使指南针偏转；GPS 航迹才是可靠的移动方向。',

  waitingGps: '正在等待 GPS',
  openMap: '打开全屏地图',
  tapToExpand: '⤢ 点按展开',
  zoom: '缩放',
  closeMap: '关闭地图',
  zoomIn: '放大',
  zoomOut: '缩小',
  wholeWorld: '显示全球',
  centerOnMe: '以我的位置为中心',

  done: '完成',
  system: '跟随系统',
  language: '语言',
  languageNote: '“跟随系统”使用手机的语言设置；非中文时显示英文。',
  appearance: '外观',
  appearanceNote: '“跟随系统”使用手机的浅色/深色设置，地图会随之切换。',
  light: '浅色',
  dark: '深色',
  speed: '速度',
  knots: '节',
  altitude: '高度',
  altitudeNote: '客舱高度也使用此单位。',
  feet: '英尺',
  metres: '米',
  coordinates: '坐标',
  credits:
    '地图数据 © OpenStreetMap contributors，依据开放数据库许可协议（ODbL）提供（openstreetmap.org/copyright）。地图瓦片与样式：Protomaps（BSD-3-Clause；设计 CC0）。字体：Noto Sans（SIL Open Font License 1.1）。',
};

const zhHant: Strings = {
  duration: zhDuration('小時'),

  requesting: '正在要求定位權限…',
  denied: '定位權限遭拒，請在系統設定中開啟。',
  servicesOff: '定位服務已關閉，請開啟（飛航模式下也可以）。',
  gpsError: (m) => `GPS 錯誤：${m}`,
  unknown: '未知',
  cachedOnly: '目前只有快取的位置。',
  searching: (d) => `正在搜尋 GPS… ${d}`,
  gpsLost: 'GPS 訊號中斷',
  gpsStale: 'GPS 資料過時',
  gpsTracking: 'GPS 已定位',
  lastFix: (a) => `上次定位 ${a}`,
  ago: (d) => `${d}前`,

  settings: '設定',
  groundSpeed: '地速',
  gpsAltitude: 'GPS 高度',
  track: '航跡（GPS 航向，真北）',
  trackSub: '相對地面的移動方向',
  position: '位置',
  session: '本次紀錄',
  timeToFirstFix: '首次定位耗時',
  freshFix: '即時定位佔比（< 30 秒）',
  fixesReceived: '收到定位次數',
  maxSpeed: '最高地速',
  maxAltitude: '最高 GPS 高度',
  cabin: '客艙高度（氣壓計）',
  noBarometer: '此裝置沒有氣壓計。',
  cabinPressure: '客艙氣壓',
  cabinAltitude: '客艙高度（ISA）',
  cabinNote: '客艙有加壓，這是客艙的氣壓高度，不是飛機的高度。',
  offlineNote: '僅靠手機 GPS 離線運作。請坐在靠窗位置並保持 App 開啟，螢幕會保持常亮。',

  compassTitle: '手機朝向（指南針）',
  calibration: { none: '無', low: '低', medium: '中', high: '高' },
  calibrationDetail: (l) => `校正程度：${l}`,
  field: (uT) => `磁場 ${uT} µT`,
  gyro: '陀螺儀穩定',
  waitingCompass: '正在等待指南針…',
  trueNorth: '真北',
  magneticNorth: '磁北',
  accuracy: (e, q) => `±${e}° · 精度${{ good: '良好', fair: '普通', poor: '差' }[q]}`,
  interference: '附近有磁場干擾，朝向可能不準。請遠離金屬和喇叭。',
  calibrate: '請遠離金屬和電子裝置，以 8 字形移動手機進行校正。',
  north: '北',
  gpsTrack: 'GPS 航跡',
  whenMoving: '（移動時）',
  errorRange: '誤差範圍',
  compassNoteAndroid:
    '指示平放手機頂部、或直立手機背面所朝的方向。在飛機上，金屬和電子裝置會使指南針偏轉；GPS 航跡才是可靠的移動方向。',
  compassNoteIos: '指示手機頂部所朝的方向。在飛機上，金屬和電子裝置會使指南針偏轉；GPS 航跡才是可靠的移動方向。',

  waitingGps: '正在等待 GPS',
  openMap: '開啟全螢幕地圖',
  tapToExpand: '⤢ 點按展開',
  zoom: '縮放',
  closeMap: '關閉地圖',
  zoomIn: '放大',
  zoomOut: '縮小',
  wholeWorld: '顯示全球',
  centerOnMe: '以我的位置為中心',

  done: '完成',
  system: '系統預設',
  language: '語言',
  languageNote: '「系統預設」使用手機的語言設定；非中文時顯示英文。',
  appearance: '外觀',
  appearanceNote: '「系統預設」使用手機的淺色／深色設定，地圖會隨之切換。',
  light: '淺色',
  dark: '深色',
  speed: '速度',
  knots: '節',
  altitude: '高度',
  altitudeNote: '客艙高度也使用此單位。',
  feet: '英呎',
  metres: '公尺',
  coordinates: '座標',
  credits:
    '地圖資料 © OpenStreetMap contributors，依開放資料庫授權條款（ODbL）提供（openstreetmap.org/copyright）。地圖圖磚與樣式：Protomaps（BSD-3-Clause；設計 CC0）。字型：Noto Sans（SIL Open Font License 1.1）。',
};

export const STRINGS: Record<Lang, Strings> = { en, 'zh-Hans': zhHans, 'zh-Hant': zhHant };
