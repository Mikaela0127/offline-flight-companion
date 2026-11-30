// React hooks around expo-location (GPS, compass) and expo-sensors (barometer, motion).
// Both use only on-device sensors; nothing here needs a network connection.

import { useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { AppState, Platform } from 'react-native';
import { Barometer, DeviceMotion, Magnetometer } from 'expo-sensors';

import { newSession, onFix, onTick, Readout, SessionStats, toReadout } from './flight';
import {
  declinationFrom,
  fieldStrengthUT,
  headingFromAndroidRotation,
  headingFromRightAxis,
  normalizeDeg,
  pickHeading,
  smoothHeading,
  unwrapAngle,
} from './heading';
import HeadingSensor from '../modules/heading-sensor';

export type GpsStatus = 'requesting' | 'denied' | 'services-off' | 'waiting' | 'tracking' | 'error';

export interface GpsState {
  status: GpsStatus;
  readout: Readout | null;
  /** When the fix behind `readout` was taken, on the monotonic clock of `now`. */
  fixAt: number | null;
  /** True when the only fix so far is a cached one from before the watch began. */
  cached: boolean;
  session: SessionStats;
  /** Monotonic ms (performance.now()), immune to changes of the phone's clock. */
  now: number;
  error: string | null;
}

/** Monotonic milliseconds. Ages and durations use this, never Date.now(). */
const mono = () => performance.now();

export function useGps(): GpsState {
  const [state, setState] = useState<GpsState>(() => {
    const now = mono();
    return {
      status: 'requesting',
      readout: null,
      fixAt: null,
      cached: false,
      session: newSession(now, Date.now()),
      now,
      error: null,
    };
  });
  const sub = useRef<Location.LocationSubscription | null>(null);
  // Bumped to retry after the user fixes permission or location services in Settings.
  const [attempt, setAttempt] = useState(0);
  const statusRef = useRef<GpsStatus>(state.status);
  statusRef.current = state.status;

  useEffect(() => {
    const appState = AppState.addEventListener('change', (next) => {
      const st = statusRef.current;
      if (next === 'active' && (st === 'denied' || st === 'services-off')) setAttempt((a) => a + 1);
    });
    return () => appState.remove();
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;
        if (perm.status !== 'granted') {
          setState((s) => ({ ...s, status: 'denied' }));
          return;
        }
        if (!(await Location.hasServicesEnabledAsync())) {
          if (!cancelled) setState((s) => ({ ...s, status: 'services-off' }));
          return;
        }
        if (cancelled) return;
        const startedAt = mono();
        setState((s) => ({ ...s, status: 'waiting', error: null, session: newSession(startedAt, Date.now()) }));
        const subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 1000, // Android only
            distanceInterval: 0,
            mayShowUserSettingsDialog: false, // Android only; no network to resolve settings with
          },
          (loc) => {
            if (cancelled) return; // an event that raced the cleanup
            const readout = toReadout(loc.coords);
            if (!readout) return; // invalid position: not a fix
            const receivedAt = mono();
            const wallAge = Math.max(0, Date.now() - loc.timestamp);
            setState((s) => {
              const { session, live } = onFix(s.session, { timestamp: loc.timestamp, receivedAt }, readout);
              // A late cached replay must not overwrite a live readout.
              if (!live && s.session.firstFixAt !== null) return { ...s, session };
              return {
                ...s,
                status: live ? 'tracking' : s.status,
                readout,
                // A live fix is as old as its receipt; a cached one shows its age by the wall clock.
                fixAt: live ? receivedAt : receivedAt - wallAge,
                cached: !live,
                session,
              };
            });
          },
          (reason) => {
            if (!cancelled) setState((s) => ({ ...s, status: 'error', error: String(reason) }));
          },
        );
        if (cancelled) subscription.remove();
        else sub.current = subscription;
      } catch (e) {
        if (!cancelled) setState((s) => ({ ...s, status: 'error', error: e instanceof Error ? e.message : String(e) }));
      }
    })();

    const timer = setInterval(() => {
      const now = mono();
      setState((s) => ({ ...s, now, session: onTick(s.session, now) }));
    }, 1000);

    return () => {
      cancelled = true;
      clearInterval(timer);
      sub.current?.remove();
      sub.current = null;
    };
  }, [attempt]);

  return state;
}

export interface BaroState {
  available: boolean | null;
  pressureHPa: number | null;
}

export function useBarometer(): BaroState {
  const [state, setState] = useState<BaroState>({ available: null, pressureHPa: null });

  useEffect(() => {
    let cancelled = false;
    let subscription: { remove(): void } | null = null;

    Barometer.isAvailableAsync()
      .then((available) => {
        if (cancelled) return;
        setState((s) => ({ ...s, available }));
        if (!available) return;
        Barometer.setUpdateInterval(1000);
        subscription = Barometer.addListener((m) => {
          // Ignore a broken reading rather than show NaN.
          if (Number.isFinite(m.pressure) && m.pressure > 0) setState({ available: true, pressureHPa: m.pressure });
        });
      })
      .catch(() => !cancelled && setState({ available: false, pressureHPa: null }));

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, []);

  return state;
}

export interface HeadingState {
  /** Smoothed phone heading, degrees clockwise from north, [0, 360). */
  deg: number | null;
  /** Same heading as a continuous angle for rotating the dial without 360° jumps. */
  rotation: number | null;
  /** True north (needs a location for declination) or magnetic north. */
  isTrue: boolean;
  /** Where the heading comes from: gyro-fused device motion, or the platform compass. */
  source: 'motion' | 'compass' | null;
  /** The platform's heading accuracy estimate, ± degrees (via HeadingSensor). */
  errorDeg: number | null;
  /** Calibration or sensor status, 3 high .. 0 unreliable (compass, or HeadingSensor). */
  accuracy: number | null;
  /** Magnetic field strength in µT (Android), to spot interference from nearby metal. */
  fieldUT: number | null;
}

const MOTION_INTERVAL_MS = 40;
const MOTION_SMOOTHING = 0.3; // per 40 ms sample: settles in about a third of a second

/**
 * Phone heading: where the top of a flat phone, or the back of an upright one, points.
 *
 * Android: expo-location's heading uses raw accelerometer + magnetometer, ignores tilt
 * beyond the top edge, and only reports changes over 2°, so a smoothed value stalls
 * short of the real heading once the phone stops turning. We read the gyro-fused
 * rotation vector instead, through the local HeadingSensor module (25 Hz, with
 * Android's accuracy estimate), or expo-sensors DeviceMotion (5 Hz, no estimate) in a
 * build without it, and keep expo-location's watch only for the declination.
 * iOS: the same HeadingSensor module reads CoreMotion device motion in a magnetic-north
 * frame (with CLHeading's accuracy estimate), so the back of an upright phone works as on
 * Android, and expo-location's watch supplies the declination. Without the module (a
 * build made before it, or the simulator), expo-location's CLHeading is the heading.
 *
 * `enabled`: location permission is granted, so expo-location's heading watch
 * (declination; the heading itself without HeadingSensor on iOS) can run.
 */
export function useHeading(enabled: boolean): HeadingState {
  const [state, setState] = useState<HeadingState>({
    deg: null,
    rotation: null,
    isTrue: false,
    source: null,
    errorDeg: null,
    accuracy: null,
    fieldUT: null,
  });
  const declination = useRef<number | null>(null);
  const motionActive = useRef(false);

  // Fused device motion (Android rotation vector, iOS CoreMotion), plus on Android the
  // field strength for an interference warning.
  useEffect(() => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
    let cancelled = false;
    let motionSub: { remove(): void } | null = null;
    let magSub: { remove(): void } | null = null;

    const apply = (magnetic: number | null, errorDeg: number | null, status: number | null) => {
      if (magnetic === null) return; // phone on its side: keep the last heading
      const d = declination.current;
      const raw = d === null ? magnetic : normalizeDeg(magnetic + d);
      setState((s) => {
        const deg = smoothHeading(s.deg, raw, MOTION_SMOOTHING);
        return {
          ...s,
          deg,
          rotation: unwrapAngle(s.rotation, deg),
          isTrue: d !== null,
          source: 'motion',
          errorDeg,
          accuracy: status, // sensor status 0-3; replaces any earlier compass reading
        };
      });
    };

    if (HeadingSensor?.isAvailable()) {
      motionActive.current = true;
      const sub = HeadingSensor.addListener('onHeading', (e) =>
        apply(headingFromRightAxis(e.rightEast, e.rightNorth), e.accuracyDeg >= 0 ? e.accuracyDeg : null, e.status),
      );
      HeadingSensor.start(MOTION_INTERVAL_MS).catch(() => {
        if (!cancelled) motionActive.current = false; // let the compass take over
      });
      motionSub = {
        remove: () => {
          sub.remove();
          HeadingSensor?.stop().catch(() => {});
        },
      };
    } else if (Platform.OS === 'android') {
      // DeviceMotion's angles follow Android's getOrientation(); iOS keeps the compass.
      DeviceMotion.isAvailableAsync()
        .then((ok) => {
          if (cancelled || !ok) return;
          motionActive.current = true;
          DeviceMotion.setUpdateInterval(MOTION_INTERVAL_MS);
          motionSub = DeviceMotion.addListener((m) => {
            if (m.rotation) apply(headingFromAndroidRotation(m.rotation), null, null);
          });
        })
        .catch(() => {});
    }

    // Android only: on iOS, expo-sensors' Magnetometer would be a second CoreMotion session,
    // and its calibrated field means little before the magnetometer is calibrated.
    if (Platform.OS === 'android') {
      Magnetometer.isAvailableAsync()
        .then((ok) => {
          if (cancelled || !ok) return;
          Magnetometer.setUpdateInterval(1000);
          magSub = Magnetometer.addListener((m) => setState((s) => ({ ...s, fieldUT: fieldStrengthUT(m) })));
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      motionActive.current = false;
      motionSub?.remove();
      magSub?.remove();
    };
  }, []);

  // Platform compass: the heading itself without HeadingSensor (or, on Android, a rotation
  // vector); otherwise only the declination for true north.
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let sub: Location.LocationSubscription | null = null;
    Location.watchHeadingAsync((h) => {
      if (cancelled) return; // an event that raced the cleanup
      const d = declinationFrom(h);
      if (d !== null) declination.current = d;
      if (motionActive.current) return;
      const picked = pickHeading(h);
      if (!picked) return;
      // No smoothing: events arrive only on change, so a filter would stall short of the target.
      setState((s) => ({
        ...s,
        deg: picked.deg,
        rotation: unwrapAngle(s.rotation, picked.deg),
        isTrue: picked.isTrue,
        source: 'compass',
        errorDeg: null,
        accuracy: h.accuracy,
      }));
    })
      .then((s) => {
        if (cancelled) s.remove();
        else sub = s;
      })
      .catch(() => {}); // no compass on this device: the card shows "—"
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [enabled]);

  return state;
}
