/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  convertAltitude,
  convertSpeed,
  formatCoords,
  otherAltitudeUnit,
  otherSpeedUnits,
} from './units.ts';

test('speed units', () => {
  assert.equal(Math.round(convertSpeed(230, 'kmh')!), 828);
  assert.equal(Math.round(convertSpeed(230, 'kt')!), 447);
  assert.equal(Math.round(convertSpeed(230, 'mph')!), 514);
  assert.equal(convertSpeed(null, 'kt'), null);
  assert.deepEqual(otherSpeedUnits('kt'), ['kmh', 'mph']);
});

test('altitude units', () => {
  assert.equal(Math.round(convertAltitude(11_000, 'ft')!), 36_089);
  assert.equal(convertAltitude(11_000, 'm'), 11_000);
  assert.equal(convertAltitude(null, 'ft'), null);
  assert.equal(otherAltitudeUnit('ft'), 'm');
});

test('coordinate formats', () => {
  assert.equal(formatCoords(25.0797, 121.2342, 'decimal'), '25.0797° N  121.2342° E');
  assert.equal(formatCoords(-33.9461, -118.4085, 'decimal'), '33.9461° S  118.4085° W');
  assert.equal(formatCoords(25.0797, 121.2342, 'dms'), `25°04'46.9" N  121°14'03.1" E`);
  // Rounding must carry into minutes and degrees, never print 60".
  assert.equal(formatCoords(10.99999999, -0.5, 'dms'), `11°00'00.0" N  0°30'00.0" W`);
});
