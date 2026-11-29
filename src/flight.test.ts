// Run with `npm test` (Node's built-in test runner with type stripping).
/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  appendTrail,
  cardinal,
  emptyTrail,
  formatDuration,
  FRESH_CREDIT_MAX_MS,
  freshRatio,
  isCachedFix,
  M_TO_FT,
  MS_TO_KMH,
  MS_TO_KNOTS,
  newSession,
  onFix,
  onTick,
  pressureAltitudeM,
  type RawCoords,
  toReadout,
  TRAIL_MAX_POINTS,
  trailSegments,
} from './flight.ts';

const coords = (o: Partial<RawCoords> = {}): RawCoords => ({
  latitude: 25.08,
  longitude: 121.23,
  altitude: 11_000,
  accuracy: 5,
  altitudeAccuracy: 8,
  heading: 45,
  speed: 230,
  ...o,
});

test('unit conversions', () => {
  assert.equal(Math.round(230 * MS_TO_KMH), 828);
  assert.equal(Math.round(230 * MS_TO_KNOTS), 447);
  assert.equal(Math.round(11_000 * M_TO_FT), 36_089);
});

const valid = (c: RawCoords) => {
  const r = toReadout(c);
  assert.ok(r !== null, 'readout is null');
  return r;
};

test('iOS invalid markers (-1) become null', () => {
  const r = valid(coords({ speed: -1, heading: -1, altitudeAccuracy: -1 }));
  assert.equal(r.speedMs, null);
  assert.equal(r.trackDeg, null);
  assert.equal(r.altitudeM, null);
});

test('an invalid position is not a readout at all', () => {
  assert.equal(toReadout(coords({ accuracy: -1 })), null); // iOS: lat/lon invalid
  assert.equal(toReadout(coords({ latitude: Number.NaN })), null);
  assert.equal(toReadout(coords({ longitude: 181 })), null);
  assert.equal(toReadout(coords({ latitude: -91 })), null);
});

test('null fields (web) become null', () => {
  const r = valid(coords({ speed: null, heading: null, altitude: null, accuracy: null, altitudeAccuracy: null }));
  assert.deepEqual([r.speedMs, r.trackDeg, r.altitudeM, r.accuracyM], [null, null, null, null]);
});

test('track hidden when nearly stationary', () => {
  assert.equal(valid(coords({ speed: 0.3 })).trackDeg, null);
  assert.equal(valid(coords({ speed: 230, heading: 360 })).trackDeg, 0);
});

test('cardinal directions', () => {
  assert.equal(cardinal(0), 'N');
  assert.equal(cardinal(359), 'N');
  assert.equal(cardinal(45), 'NE');
  assert.equal(cardinal(190), 'S');
  assert.equal(cardinal(-90), 'W');
});

test('ISA pressure altitude', () => {
  assert.ok(Math.abs(pressureAltitudeM(1013.25)) < 0.01);
  // Typical cabin: ~8000 ft is ~752 hPa.
  const ft = pressureAltitudeM(752.6) * M_TO_FT;
  assert.ok(ft > 7_900 && ft < 8_100, `got ${ft}`);
});

test('formatDuration', () => {
  assert.equal(formatDuration(12_400), '12 s');
  assert.equal(formatDuration(242_000), '4:02');
  assert.equal(formatDuration(3_909_000), '1:05:09');
  assert.equal(formatDuration(-5), '0 s');
});

// Monotonic clock starts at 0 here; the wall clock at 1_000_000.
const WALL = 1_000_000;
const fixAt = (s: ReturnType<typeof newSession>, timestamp: number, receivedAt: number, c: RawCoords = coords()) =>
  onFix(s, { timestamp, receivedAt }, valid(c));

test('cached fix from before the watch does not count as first fix', () => {
  const s0 = newSession(0, WALL);
  assert.ok(isCachedFix(s0, { timestamp: WALL - 60_000, receivedAt: 100 }));
  const cached = fixAt(s0, WALL - 60_000, 100);
  assert.equal(cached.live, false);
  assert.equal(cached.session.firstFixAt, null);
  assert.equal(cached.session.fixCount, 0);
  const live = fixAt(cached.session, WALL + 9_000, 9_000);
  assert.equal(live.live, true);
  assert.equal(live.session.firstFixAt, 9_000); // receipt time, monotonic
  assert.equal(live.session.fixCount, 1);
});

test('a phone clock running ahead of GNSS time costs one fix, not the session', () => {
  // Wall clock 2 min ahead: every GNSS timestamp looks older than the watch start.
  const s0 = newSession(0, WALL + 120_000);
  const first = fixAt(s0, WALL + 5_000, 5_000);
  assert.equal(first.live, false); // indistinguishable from a replay
  const second = fixAt(first.session, WALL + 6_000, 6_000);
  assert.equal(second.live, true); // GNSS time moved forward: the receiver is live
  assert.equal(second.session.firstFixAt, 6_000);
});

test('a late replay older than live fixes stays cached', () => {
  let s = fixAt(newSession(0, WALL), WALL + 5_000, 5_000).session;
  const replay = fixAt(s, WALL - 30_000, 6_000);
  assert.equal(replay.live, false);
  s = replay.session;
  assert.equal(s.fixCount, 1);
});

test('a re-delivered fix after live fixes is not a new fix', () => {
  let s = fixAt(newSession(0, WALL), WALL + 5_000, 5_000).session;
  // Ten minutes later the OS hands back the same fix: GNSS time did not move.
  const again = fixAt(s, WALL + 5_000, 605_000);
  assert.equal(again.live, false);
  assert.equal(again.session.fixCount, 1);
  assert.equal(again.session.lastFixAt, 5_000);
});

test('two cached fixes replayed back to back both stay cached', () => {
  let s = newSession(0, WALL);
  const coarse = fixAt(s, WALL - 300_000, 50);
  assert.equal(coarse.live, false);
  const gps = fixAt(coarse.session, WALL - 120_000, 60); // newer, but 3 min of GNSS time in 10 ms
  assert.equal(gps.live, false);
  assert.equal(gps.session.firstFixAt, null);
  const live = fixAt(gps.session, WALL + 4_000, 4_000);
  assert.equal(live.live, true);
});

test('with a fast phone clock, a live fix right after a replay costs one more fix', () => {
  const s0 = newSession(0, WALL + 120_000); // phone clock 2 min ahead
  const replay = fixAt(s0, WALL - 300_000, 50);
  const first = fixAt(replay.session, WALL + 3_000, 3_000); // jumps 5 min in 3 s: looks like a replay
  assert.equal(first.live, false);
  const second = fixAt(first.session, WALL + 4_000, 4_000);
  assert.equal(second.live, true);
});

test('fresh ratio counts gaps as stale', () => {
  let s = newSession(0, WALL);
  s = onTick(s, 1_000); // before first fix: not sampled
  assert.equal(freshRatio(s), null);
  s = fixAt(s, WALL + 10_000, 10_000).session;
  for (let t = 11_000; t <= 70_000; t += 1_000) s = onTick(s, t);
  // Fix received at 10 s; ticks at 11..39 s see a fix under 30 s old, 40..70 s do not.
  assert.equal(s.sampledMs, 60_000);
  assert.equal(s.freshMs, 29_000);
  assert.ok(Math.abs((freshRatio(s) ?? 0) - 29 / 60) < 1e-9);
});

test('timer jitter is credited, a long suspension is not', () => {
  let s = fixAt(newSession(0, WALL), WALL + 1_000, 1_000).session;
  s = onTick(s, 2_700); // a tick 1.7 s late while fixes keep coming
  assert.equal(s.freshMs, 1_700);
  s = fixAt(s, WALL + 600_000, 600_000).session; // app resumed after ~10 min
  s = onTick(s, 600_500);
  assert.equal(s.sampledMs, 599_500);
  assert.ok(s.freshMs <= 1_700 + FRESH_CREDIT_MAX_MS);
});

test('max speed and altitude track the session', () => {
  let s = newSession(0, WALL);
  s = fixAt(s, WALL + 1_000, 1_000, coords({ speed: 100, altitude: 500 })).session;
  s = fixAt(s, WALL + 2_000, 2_000, coords({ speed: 240, altitude: 11_500 })).session;
  s = fixAt(s, WALL + 3_000, 3_000, coords({ speed: -1, altitudeAccuracy: -1 })).session;
  assert.equal(s.maxSpeedMs, 240);
  assert.equal(s.maxAltitudeM, 11_500);
});

test('trail segments split at the antimeridian', () => {
  const pts: [number, number][] = [
    [178, 40],
    [179.5, 41],
    [-179.8, 42],
    [-178, 43],
  ];
  assert.deepEqual(trailSegments(pts), [
    [
      [178, 40],
      [179.5, 41],
    ],
    [
      [-179.8, 42],
      [-178, 43],
    ],
  ]);
  assert.deepEqual(trailSegments([[1, 2]]), []); // a single point is no line
  assert.equal(trailSegments([[0, 0], [10, 10], [20, 20]]).length, 1);
});

test('trail samples at most every 5 s and is capped', () => {
  let t = emptyTrail();
  t = appendTrail(t, 1, 2, 0);
  t = appendTrail(t, 1.1, 2, 3_000); // too soon
  t = appendTrail(t, 1.2, 2, 5_000);
  assert.deepEqual(t.points, [[1, 2], [1.2, 2]]);
  for (let i = 0; i < TRAIL_MAX_POINTS + 10; i++) t = appendTrail(t, i, 0, 10_000 + i * 5_000);
  assert.equal(t.points.length, TRAIL_MAX_POINTS);
  assert.deepEqual(t.points[TRAIL_MAX_POINTS - 1], [TRAIL_MAX_POINTS + 9, 0]);
});
