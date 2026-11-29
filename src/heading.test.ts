/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  angleDiff,
  declinationFrom,
  fieldStrengthUT,
  headingFromAndroidRotation,
  headingFromRightAxis,
  headingQuality,
  normalizeDeg,
  pickHeading,
  smoothHeading,
  unwrapAngle,
} from './heading.ts';

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('normalizeDeg', () => {
  close(normalizeDeg(370), 10);
  close(normalizeDeg(-10), 350);
  close(normalizeDeg(360), 0);
});

test('angleDiff takes the short way', () => {
  close(angleDiff(350, 10), 20);
  close(angleDiff(10, 350), -20);
  close(angleDiff(0, 180), 180);
  close(angleDiff(90, 90), 0);
});

test('smoothHeading wraps across north', () => {
  close(smoothHeading(null, 365), 5);
  close(smoothHeading(359, 1, 0.5), 0);
  close(smoothHeading(1, 359, 0.5), 0);
  close(smoothHeading(100, 200, 1), 200);
});

test('unwrapAngle never jumps by a full turn', () => {
  let r = unwrapAngle(null, 350);
  r = unwrapAngle(r, 10); // crossing north clockwise
  close(r, 370);
  r = unwrapAngle(r, 340); // and back
  close(r, 340);
});

test('pickHeading prefers true north and rejects -1', () => {
  assert.deepEqual(pickHeading({ trueHeading: 12, magHeading: 10 }), { deg: 12, isTrue: true });
  assert.deepEqual(pickHeading({ trueHeading: -1, magHeading: 10 }), { deg: 10, isTrue: false });
  assert.equal(pickHeading({ trueHeading: -1, magHeading: -1 }), null);
});

// Build a phone orientation physically, run it through Android's getOrientation()
// formulas and expo's sign changes, and check the heading comes back.
type V = [number, number, number]; // east, north, up
const rad = (d: number) => (d * Math.PI) / 180;
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: V, ka: number, b: V, kb: number): V => [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];

function deviceMotionFor(x: V, y: V) {
  const z = cross(x, y);
  const R = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
  const azimuth = Math.atan2(R[1], R[4]);
  const pitch = Math.asin(-R[7]);
  const roll = Math.atan2(-R[6], R[8]);
  return { alpha: -azimuth, beta: -pitch, gamma: roll };
}

function phone(headingDeg: number, tiltUpDeg: number, rollDeg = 0) {
  const h = rad(headingDeg);
  const fwd: V = [Math.sin(h), Math.cos(h), 0];
  const right: V = [Math.cos(h), -Math.sin(h), 0];
  const up: V = [0, 0, 1];
  const y = mix(fwd, Math.cos(rad(tiltUpDeg)), up, Math.sin(rad(tiltUpDeg)));
  const x = mix(right, Math.cos(rad(rollDeg)), cross(y, right), Math.sin(rad(rollDeg)));
  return deviceMotionFor(x, y);
}

const closeDeg = (a: number | null, b: number) => {
  assert.ok(a !== null, 'heading is null');
  assert.ok(Math.abs(angleDiff(a, b)) < 1e-6, `${a} != ${b}`);
};

test('headingFromAndroidRotation: flat, tilted, upright and rolled phones', () => {
  for (const h of [0, 37, 90, 200, 330]) {
    closeDeg(headingFromAndroidRotation(phone(h, 0)), h); // flat, top edge forward
    closeDeg(headingFromAndroidRotation(phone(h, 50)), h); // reading angle
    closeDeg(headingFromAndroidRotation(phone(h, 90)), h); // upright, back of phone forward
    closeDeg(headingFromAndroidRotation(phone(h, 89.99)), h); // near getOrientation's gimbal lock
    closeDeg(headingFromAndroidRotation(phone(h, 0, 30)), h); // flat but rolled sideways
  }
});

test('headingFromAndroidRotation: null with the phone on its side', () => {
  assert.equal(headingFromAndroidRotation(phone(40, 0, 90)), null);
});

test('declinationFrom', () => {
  close(declinationFrom({ trueHeading: 3, magHeading: 358 }) as number, 5);
  close(declinationFrom({ trueHeading: 100, magHeading: 104 }) as number, -4);
  assert.equal(declinationFrom({ trueHeading: -1, magHeading: 10 }), null);
});

test('fieldStrengthUT', () => {
  close(fieldStrengthUT({ x: 3, y: 4, z: 12 }), 13);
});

test('headingFromRightAxis', () => {
  closeDeg(headingFromRightAxis(1, 0), 0); // right edge east: facing north
  closeDeg(headingFromRightAxis(0, -1), 90); // right edge south: facing east
  closeDeg(headingFromRightAxis(-1, 0), 180);
  closeDeg(headingFromRightAxis(0, 1), 270);
  assert.equal(headingFromRightAxis(0.05, 0.05), null); // right edge nearly vertical
});

test('headingQuality', () => {
  assert.equal(headingQuality(8), 'good');
  assert.equal(headingQuality(15), 'good');
  assert.equal(headingQuality(29.8), 'fair');
  assert.equal(headingQuality(31), 'poor');
});
