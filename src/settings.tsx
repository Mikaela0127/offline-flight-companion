// User settings (language, theme and display units), persisted on the device with AsyncStorage.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocales } from 'expo-localization';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useColorScheme } from 'react-native';

import { LANG_PREFS, pickLang, STRINGS, type Lang, type LangPref, type Strings } from './i18n';
import { ALTITUDE_UNITS, SPEED_UNITS, type AltitudeUnit, type CoordFormat, type SpeedUnit } from './units';

export type ThemePref = 'system' | 'light' | 'dark';

export interface Settings {
  language: LangPref;
  theme: ThemePref;
  speedUnit: SpeedUnit;
  altitudeUnit: AltitudeUnit;
  coordFormat: CoordFormat;
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'system',
  theme: 'system',
  speedUnit: 'kmh',
  altitudeUnit: 'ft',
  coordFormat: 'decimal',
};

const STORAGE_KEY = 'settings.v1';

/** Keep only known values, so a stale or corrupt stored blob cannot break the UI. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pick = <T,>(v: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(v as T) ? (v as T) : fallback;
  return {
    language: pick(r.language, LANG_PREFS, DEFAULT_SETTINGS.language),
    theme: pick(r.theme, ['system', 'light', 'dark'] as const, DEFAULT_SETTINGS.theme),
    speedUnit: pick(r.speedUnit, SPEED_UNITS, DEFAULT_SETTINGS.speedUnit),
    altitudeUnit: pick(r.altitudeUnit, ALTITUDE_UNITS, DEFAULT_SETTINGS.altitudeUnit),
    coordFormat: pick(r.coordFormat, ['decimal', 'dms'] as const, DEFAULT_SETTINGS.coordFormat),
  };
}

interface SettingsContextValue {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  /** The UI language in effect: the choice, or the phone's languages when "system". */
  lang: Lang;
}

const SettingsContext = createContext<SettingsContextValue>({ settings: DEFAULT_SETTINGS, update: () => {}, lang: 'en' });

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const current = useRef<Settings>(DEFAULT_SETTINGS);
  // Changes made before the saved settings finish loading; re-applied on top of them.
  const earlyPatch = useRef<Partial<Settings> | null>({});

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .catch(() => null) // fall back to defaults
      .then((saved) => {
        // Apply the load once: a second read (StrictMode mounts effects twice) would hold
        // the value from before any change made since.
        if (cancelled || earlyPatch.current === null) return;
        const base = saved ? sanitizeSettings(safeParse(saved)) : DEFAULT_SETTINGS;
        const early = earlyPatch.current;
        const next = { ...base, ...early };
        earlyPatch.current = null;
        current.current = next;
        setSettings(next);
        // An early change was saved on top of the defaults; save the merged result instead.
        if (Object.keys(early).length > 0) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    const next = { ...current.current, ...patch };
    current.current = next;
    if (earlyPatch.current) earlyPatch.current = { ...earlyPatch.current, ...patch };
    setSettings(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  // Read the phone's languages once here, not in every component that shows text.
  const locales = useLocales();
  const lang = pickLang(settings.language, locales);
  const value = useMemo(() => ({ settings, update, lang }), [settings, update, lang]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export interface Palette {
  bg: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  good: string;
  warn: string;
  bad: string;
  overlay: string;
  /** Text on top of the accent (good) colour. */
  onAccent: string;
}

export const PALETTES: Record<'light' | 'dark', Palette> = {
  dark: {
    bg: '#0b0f14',
    card: '#151b23',
    border: '#2a3440',
    text: '#e8edf2',
    muted: '#8a96a3',
    good: '#3ecf8e',
    warn: '#f5b041',
    bad: '#ef5350',
    overlay: 'rgba(11,15,20,0.75)',
    onAccent: '#0b0f14',
  },
  light: {
    bg: '#f2f4f7',
    card: '#ffffff',
    border: '#d5dbe2',
    text: '#111820',
    muted: '#5a6673',
    good: '#16915a',
    warn: '#b8730a',
    bad: '#cf3532',
    overlay: 'rgba(255,255,255,0.85)',
    onAccent: '#ffffff',
  },
};

/** The active UI language and its strings: the user's choice, or the phone's languages when "system". */
export function useStrings(): { lang: Lang; t: Strings } {
  const { lang } = useSettings();
  return { lang, t: STRINGS[lang] };
}

/** The active scheme: the user's choice, or the phone's setting when "system". */
export function useTheme(): { scheme: 'light' | 'dark'; colors: Palette } {
  const { settings } = useSettings();
  const system = useColorScheme();
  const scheme = settings.theme === 'system' ? (system === 'light' ? 'light' : 'dark') : settings.theme;
  return { scheme, colors: PALETTES[scheme] };
}
