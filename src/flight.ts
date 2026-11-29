// Pure flight-readout logic: unit conversion, validity of raw GPS fields,
// cabin pressure altitude, and the fix-freshness statistics the flight test reads.
// No React or Expo imports, so it runs under `node --test`.

export const MS_TO_KMH = 3.6;
export const MS_TO_KNOTS = 3600 / 1852;
export const M_TO_FT = 1 / 0.3048;

/** A fix older than this counts as stale (the flight test asks for fixes under 30 s old). */
export const FRESH_FIX_MAX_AGE_MS = 30_000;

/**
 * Raw coords as delivered by expo-location (`LocationObjectCoords`).
 * iOS passes CLLocation values through unchanged, so "invalid" is encoded as a
 * negative number (speed, course, verticalAccuracy = -1) rather than null.
 */
export interface RawCoords {
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracy: number | null;
  altitudeAccuracy: number | null;
  heading: number | null;
  speed: number | null;
}

export interface Readout {
  latitude: number;
  longitude: number;
  /** Ground speed, m/s. */
  speedMs: number | null;
  /** GPS altitude, m. iOS reports above mean sea level, Android above the WGS 84 ellipsoid. */
  altitudeM: number | null;
  /** Course over ground (track), degrees true. Not the nose heading. */
  trackDeg: number | null;
  /** Horizontal accuracy radius, m. */
  accuracyM: number | null;
  /** Vertical accuracy, m. */
  altitudeAccuracyM: number | null;
}

const finite = (v: number | null | undefined): v is number =>
  typeof v === 'number' && Number.isFinite(v);

/** Below this ground speed the GPS course is noise, so the track is not shown. */
export const MIN_SPEED_FOR_TRACK_MS = 1;

/**
 * Null when the position itself is invalid: non-finite or out-of-range coordinates, or a
 * negative horizontal accuracy (iOS's marker for an invalid location).
 */
export function toReadout(c: RawCoords): Readout | null {
  if (!finite(c.latitude) || !finite(c.longitude) || Math.abs(c.latitude) > 90 || Math.abs(c.longitude) > 180) {
    return null;
  }
  if (finite(c.accuracy) && c.accuracy < 0) return null;
  const speedMs = finite(c.speed) && c.speed >= 0 ? c.speed : null;
  const altitudeValid = finite(c.altitude) && !(finite(c.altitudeAccuracy) && c.altitudeAccuracy < 0);
  const trackValid =
    finite(c.heading) && c.heading >= 0 && speedMs !== null && speedMs >= MIN_SPEED_FOR_TRACK_MS;
  return {
    latitude: c.latitude,
    longitude: c.longitude,
    speedMs,
    altitudeM: altitudeValid ? (c.altitude as number) : null,
    trackDeg: trackValid ? (c.heading as number) % 360 : null,
    accuracyM: finite(c.accuracy) && c.accuracy >= 0 ? c.accuracy : null,
    altitudeAccuracyM: finite(c.altitudeAccuracy) && c.altitudeAccuracy >= 0 ? c.altitudeAccuracy : null,
  };
}

const CARDINALS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

export function cardinal(deg: number): string {
  const i = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return CARDINALS[i];
}

/**
 * ISA pressure altitude from static pressure in hPa, in metres.
 * In a pressurised cabin this is the cabin altitude, not the aircraft's.
 */
export function pressureAltitudeM(hPa: number): number {
  return 44330.77 * (1 - Math.pow(hPa / 1013.25, 0.190263));
}

/** "1:05:09" / "4:02" / "12 s" style duration. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  if (total < 60) return `${total} s`;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/**
 * Session statistics, sampled once per tick (about 1 Hz) after the first fix.
 * `freshMs / sampledMs` is the share of time the latest fix was under 30 s old, which the
 * flight test asks for (>= 80 % during cruise).
 *
 * Two clocks: fix timestamps are GNSS time on the wall clock, which can disagree with the
 * phone's own clock in airplane mode. Every age and duration here therefore uses the
 * receipt time on a monotonic clock (`receivedAt`, `now`); GNSS timestamps are only
 * compared with each other and with the wall clock at the start of the watch.
 */
export interface SessionStats {
  /** Monotonic ms when the watch started. */
  watchStartedAt: number;
  /** Wall-clock ms when the watch started, for the cached-replay check. */
  watchStartedWall: number;
  /** The fix with the newest GNSS timestamp seen in this watch, cached or live. */
  lastSeen: FixTime | null;
  /** Monotonic receipt times of the first and the latest live fix. */
  firstFixAt: number | null;
  lastFixAt: number | null;
  lastTickAt: number | null;
  sampledMs: number;
  freshMs: number;
  fixCount: number;
  maxSpeedMs: number | null;
  maxAltitudeM: number | null;
}

export function newSession(now: number, wallNow: number): SessionStats {
  return {
    watchStartedAt: now,
    watchStartedWall: wallNow,
    lastSeen: null,
    firstFixAt: null,
    lastFixAt: null,
    lastTickAt: null,
    sampledMs: 0,
    freshMs: 0,
    fixCount: 0,
    maxSpeedMs: null,
    maxAltitudeM: null,
  };
}

/** A fix as delivered: GNSS `timestamp` (wall clock) and `receivedAt` (monotonic). */
export interface FixTime {
  timestamp: number;
  receivedAt: number;
}

/**
 * Some platforms first replay a cached location from before the watch started. That is
 * not a fix obtained on board, so it must not count as time to first fix.
 */
export const CACHED_FIX_TOLERANCE_MS = 5_000;

/**
 * Whether a fix is not a new fix obtained in this watch:
 * - GNSS time that does not move past a fix already seen is a re-delivery or a replay.
 * - Otherwise the fix is live if its timestamp is current by the wall clock, or if GNSS
 *   time advanced no faster than real time since the last fix seen: the receiver is
 *   ticking, even when the phone's clock is off. Cached fixes replayed back to back
 *   advance much faster than that.
 */
export function isCachedFix(s: SessionStats, fix: FixTime): boolean {
  const T = CACHED_FIX_TOLERANCE_MS;
  if (s.lastSeen !== null && fix.timestamp <= s.lastSeen.timestamp) return true;
  if (fix.timestamp >= s.watchStartedWall - T) return false;
  if (s.lastSeen === null) return true;
  return fix.timestamp - s.lastSeen.timestamp > fix.receivedAt - s.lastSeen.receivedAt + T;
}

export function onFix(s: SessionStats, fix: FixTime, r: Readout): { session: SessionStats; live: boolean } {
  const lastSeen = s.lastSeen === null || fix.timestamp > s.lastSeen.timestamp ? fix : s.lastSeen;
  if (isCachedFix(s, fix)) return { session: { ...s, lastSeen }, live: false };
  const max = (a: number | null, b: number | null) => (b === null ? a : a === null ? b : Math.max(a, b));
  return {
    session: {
      ...s,
      lastSeen,
      firstFixAt: s.firstFixAt ?? fix.receivedAt,
      lastFixAt: s.lastFixAt === null ? fix.receivedAt : Math.max(s.lastFixAt, fix.receivedAt),
      fixCount: s.fixCount + 1,
      maxSpeedMs: max(s.maxSpeedMs, r.speedMs),
      maxAltitudeM: max(s.maxAltitudeM, r.altitudeM),
    },
    live: true,
  };
}

/**
 * Most fresh time credited per tick. Ticks are nominally 1 s; JS timer jitter can stretch
 * one to a few seconds without the GPS stopping, while a longer gap means the app was
 * suspended and is counted as sampled but not fresh.
 */
export const FRESH_CREDIT_MAX_MS = 5_000;

/** Advance the monotonic clock; accumulates sampled and fresh time only after the first fix. */
export function onTick(s: SessionStats, now: number): SessionStats {
  if (s.lastFixAt === null) return { ...s, lastTickAt: now };
  const firstFixAt = s.firstFixAt as number; // set whenever lastFixAt is
  const from = s.lastTickAt === null ? firstFixAt : Math.max(s.lastTickAt, firstFixAt);
  const dt = Math.max(0, now - from);
  const fresh = now - s.lastFixAt < FRESH_FIX_MAX_AGE_MS ? Math.min(dt, FRESH_CREDIT_MAX_MS) : 0;
  return { ...s, lastTickAt: now, sampledMs: s.sampledMs + dt, freshMs: s.freshMs + fresh };
}

export function freshRatio(s: SessionStats): number | null {
  return s.sampledMs > 0 ? s.freshMs / s.sampledMs : null;
}

/** A breadcrumb trail of [lon, lat] points for the map, oldest first. */
export interface Trail {
  points: [number, number][];
  lastAt: number | null;
}

export const TRAIL_MIN_INTERVAL_MS = 5_000;
/** ~14 h at one point per 10 s; older points are dropped. */
export const TRAIL_MAX_POINTS = 5_000;

export const emptyTrail = (): Trail => ({ points: [], lastAt: null });

/** Append a fix to the trail at most once per TRAIL_MIN_INTERVAL_MS. */
export function appendTrail(t: Trail, lon: number, lat: number, at: number): Trail {
  if (t.lastAt !== null && at - t.lastAt < TRAIL_MIN_INTERVAL_MS) return t;
  const points = [...t.points, [lon, lat] as [number, number]];
  if (points.length > TRAIL_MAX_POINTS) points.splice(0, points.length - TRAIL_MAX_POINTS);
  return { points, lastAt: at };
}

/**
 * The trail as line segments that never jump across the ±180° meridian: a step of more
 * than 180° in longitude starts a new segment, so a transpacific trail is not drawn the
 * long way round the world.
 */
export function trailSegments(points: [number, number][]): [number, number][][] {
  const segments: [number, number][][] = [];
  let current: [number, number][] = [];
  for (const p of points) {
    const prev = current[current.length - 1];
    if (prev && Math.abs(p[0] - prev[0]) > 180) {
      segments.push(current);
      current = [];
    }
    current.push(p);
  }
  segments.push(current);
  return segments.filter((seg) => seg.length >= 2);
}
