import { test } from 'node:test';
import assert from 'node:assert/strict';
import { screenDirection, travelPace, walkDelta, walkStep } from './walking';
import { CHILIZ_PROJECTS } from './chilizProjects';
import { harvestQuote } from './production';
import { PepperVariety } from './peppers';
import { VILLAGE_KIND } from './village';

test('heading is camera relative and diagonal movement preserves distances across latitudes', () => {
  const { east, north } = screenDirection(0, -1, 90);
  assert.ok(Math.abs(east - 1) < 1e-8 && Math.abs(north) < 1e-8);
  for (const lat of [-79, 0, 41, 74]) {
    const origin = { lat, lng: 22 };
    const diff = walkDelta(origin, walkStep(origin, 1, 1, 25));
    assert.ok(Math.abs(Math.hypot(diff.east, diff.north) - 25) < 1e-7);
  }
});

test('manual travel stays in the world map and stops with no input', () => {
  const origin = { lat: 85, lng: 179.999 };
  assert.deepEqual(walkStep(origin, 1, 1, 500), origin);
  assert.equal(walkStep(origin, 0, 0, 10), origin);
});

test('Chiliz project identifiers are distinct, and housing and pepper catalogs have the same size', () => {
  assert.equal(new Set(CHILIZ_PROJECTS.map(project => project.address.toLowerCase())).size, 80);
  assert.equal(Object.keys(VILLAGE_KIND).length - 3, Object.values(PepperVariety).length);
});

test('batch harvest spends each returned unit once before consuming any new supply', () => {
  const state = { limit: 5, issued: [4, 5], returned: [1, 1] };
  const { Kapia, LongGreen } = PepperVariety;
  assert.deepEqual(harvestQuote(state, [Kapia, Kapia, Kapia, LongGreen]), { tokens: 3, recycled: 2 });
  assert.deepEqual(harvestQuote(state, [LongGreen, LongGreen]), { tokens: 1, recycled: 1 });
  assert.deepEqual(state.returned, [1, 1]);
});

test('full stick, keyboard and tap travel at 8 m/s and partial stick allows finer control', () => {
  assert.equal(travelPace(undefined, false), 8);
  assert.ok(Math.abs(travelPace(1, false) - 8) < 1e-9);
  assert.equal(travelPace(Math.SQRT2, false), travelPace(1, false));
  assert.ok(travelPace(.25, false) < 1.75);
  assert.ok(travelPace(.25, false) < travelPace(.65, false));
  assert.equal(travelPace(0, true), travelPace(1, true));
});
