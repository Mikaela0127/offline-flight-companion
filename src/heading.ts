// Compass maths for the phone-heading card. Pure functions for `node --test`.

/** Wrap any angle into [0, 360). */
export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Signed difference to - from, in (-180, 180]: positive means clockwise. */
export function angleDiff(from: number, to: number): number {
  const d = normalizeDeg(to - from);
  return d > 180 ? d - 360 : d;
}

/**
 * Low-pass filter for a heading, taking the short way round (359° -> 1° moves +2°,
 * not -358°). alpha = 1 follows the sensor exactly; smaller values are smoother.
 */
export function smoothHeading(prev: number | null, next: number, alpha = 0.3): number {
  if (prev === null) return normalizeDeg(next);
  return normalizeDeg(prev + alpha * angleDiff(prev, next));
}

/**
 * A continuous rotation value for animating a dial: like the heading, but never
 * jumping by ~360° at north, so a rotate transform turns the short way.
 */
export function unwrapAngle(prevUnwrapped: number | null, nextDeg: number): number {
  if (prevUnwrapped === null) return normalizeDeg(nextDeg);
  return prevUnwrapped + angleDiff(normalizeDeg(prevUnwrapped), nextDeg);
}

/** Pick true north when the platform could compute it, else magnetic. */
export function pickHeading(h: { trueHeading: number; magHeading: number }): { deg: number; isTrue: boolean } | null {
  if (Number.isFinite(h.trueHeading) && h.trueHeading >= 0) return { deg: normalizeDeg(h.trueHeading), isTrue: true };
  if (Number.isFinite(h.magHeading) && h.magHeading >= 0) return { deg: normalizeDeg(h.magHeading), isTrue: false };
  return null;
}

/**
 * Where the phone points, from expo-sensors DeviceMotion `rotation` on Android.
 * Android derives those angles from the fused rotation-vector sensor (gyroscope,
 * accelerometer and magnetometer) with SensorManager.getOrientation(), and expo
 * passes them on as alpha = -azimuth, beta = -pitch, gamma = roll, in radians.
 *
 * The azimuth alone is the direction of the phone's top edge, which is meaningless
 * when the phone is held upright. Instead this returns the horizontal direction
 * perpendicular to the phone's right edge (device +X): the top edge when the phone
 * lies flat, the back of the phone when it is held upright, and unaffected by
 * rolling the phone sideways. Degrees clockwise from magnetic north, or null when
 * the right edge points nearly straight up or down (phone on its side).
 */
export function headingFromAndroidRotation(r: { alpha: number; beta: number; gamma: number }): number | null {
  const az = -r.alpha;
  const pitch = -r.beta;
  const roll = r.gamma;
  // Device +X in world coordinates (east, north).
  const rightEast = Math.cos(az) * Math.cos(roll) - Math.sin(az) * Math.sin(pitch) * Math.sin(roll);
  const rightNorth = -Math.sin(az) * Math.cos(roll) - Math.cos(az) * Math.sin(pitch) * Math.sin(roll);
  return headingFromRightAxis(rightEast, rightNorth);
}

/**
 * Heading from the phone's right edge (device +X) in world east/north components:
 * forward is the right edge turned 90° anticlockwise seen from above. See
 * headingFromAndroidRotation for why. Null when the right edge is nearly vertical.
 */
export function headingFromRightAxis(rightEast: number, rightNorth: number): number | null {
  const east = -rightNorth;
  const north = rightEast;
  if (!Number.isFinite(east) || !Number.isFinite(north) || Math.hypot(east, north) < 0.2) return null;
  return normalizeDeg((Math.atan2(east, north) * 180) / Math.PI);
}

export type HeadingQuality = 'good' | 'fair' | 'poor';

/** How far to trust a heading with Android's accuracy estimate of ±`deg`. */
export function headingQuality(deg: number): HeadingQuality {
  if (deg <= 15) return 'good';
  if (deg <= 30) return 'fair';
  return 'poor';
}

/** Magnetic declination (true minus magnetic, degrees) implied by a heading event, if known. */
export function declinationFrom(h: { trueHeading: number; magHeading: number }): number | null {
  if (!(Number.isFinite(h.trueHeading) && h.trueHeading >= 0 && Number.isFinite(h.magHeading) && h.magHeading >= 0)) {
    return null;
  }
  return angleDiff(h.magHeading, h.trueHeading);
}

/** Earth's field is about 22-67 µT at the surface; outside a margin around that, something nearby distorts it. */
export const EARTH_FIELD_UT: readonly [number, number] = [20, 70];

export function fieldStrengthUT(m: { x: number; y: number; z: number }): number {
  return Math.hypot(m.x, m.y, m.z);
}
