// Display units chosen in Settings. Pure functions, no React imports, so they run
// under `node --test`.
import { M_TO_FT, MS_TO_KMH, MS_TO_KNOTS } from './flight.ts';

export type SpeedUnit = 'kmh' | 'kt' | 'mph';
export type AltitudeUnit = 'ft' | 'm';
export type CoordFormat = 'decimal' | 'dms';

export const MS_TO_MPH = 3600 / 1609.344;

const SPEED_FACTOR: Record<SpeedUnit, number> = { kmh: MS_TO_KMH, kt: MS_TO_KNOTS, mph: MS_TO_MPH };
export const SPEED_LABEL: Record<SpeedUnit, string> = { kmh: 'km/h', kt: 'kt', mph: 'mph' };
export const SPEED_UNITS: SpeedUnit[] = ['kmh', 'kt', 'mph'];

const ALTITUDE_FACTOR: Record<AltitudeUnit, number> = { ft: M_TO_FT, m: 1 };
export const ALTITUDE_LABEL: Record<AltitudeUnit, string> = { ft: 'ft', m: 'm' };
export const ALTITUDE_UNITS: AltitudeUnit[] = ['ft', 'm'];

export function convertSpeed(ms: number | null, unit: SpeedUnit): number | null {
  return ms === null ? null : ms * SPEED_FACTOR[unit];
}

export function convertAltitude(m: number | null, unit: AltitudeUnit): number | null {
  return m === null ? null : m * ALTITUDE_FACTOR[unit];
}

/** The units not selected, for the smaller secondary line. */
export const otherSpeedUnits = (u: SpeedUnit): SpeedUnit[] => SPEED_UNITS.filter((x) => x !== u);
export const otherAltitudeUnit = (u: AltitudeUnit): AltitudeUnit => (u === 'ft' ? 'm' : 'ft');

/** 25°04'46.9" N style, rounded to 0.1 arc-second (about 3 m). */
function toDms(value: number, pos: string, neg: string): string {
  const hemi = value >= 0 ? pos : neg;
  let tenths = Math.round(Math.abs(value) * 36000); // tenths of an arc-second
  const deg = Math.floor(tenths / 36000);
  tenths -= deg * 36000;
  const min = Math.floor(tenths / 600);
  tenths -= min * 600;
  const sec = (tenths / 10).toFixed(1).padStart(4, '0');
  return `${deg}°${String(min).padStart(2, '0')}'${sec}" ${hemi}`;
}

export function formatCoords(lat: number, lon: number, fmt: CoordFormat): string {
  if (fmt === 'dms') return `${toDms(lat, 'N', 'S')}  ${toDms(lon, 'E', 'W')}`;
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${ns}  ${Math.abs(lon).toFixed(4)}° ${ew}`;
}
