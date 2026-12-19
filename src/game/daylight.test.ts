import assert from 'node:assert/strict';
import test from 'node:test';
import { isDaylightAt } from './daylight';
import { getDaylightHub } from './worldMap';

const ISTANBUL = [40.9906, 29.0294] as const;
const TOKYO = [35.6595, 139.7004] as const;

test('locations can have different lighting at the same instant', () => {
  const now = new Date('2026-12-16T15:00:00Z');
  assert.equal(isDaylightAt(...ISTANBUL, now), false);
  assert.equal(isDaylightAt(51.5014, -0.1419, now), true);

  const beforeIstanbulSunrise = new Date('2026-12-16T03:00:00Z');
  assert.equal(isDaylightAt(...ISTANBUL, beforeIstanbulSunrise), false);
  assert.equal(isDaylightAt(...TOKYO, beforeIstanbulSunrise), true);
});

test('Istanbul switches with sunrise, sunset and the season', () => {
  assert.equal(isDaylightAt(...ISTANBUL, new Date('2026-12-16T05:00:00Z')), false);
  assert.equal(isDaylightAt(...ISTANBUL, new Date('2026-12-16T06:00:00Z')), true);
  assert.equal(isDaylightAt(...ISTANBUL, new Date('2026-12-16T14:20:00Z')), true);
  assert.equal(isDaylightAt(...ISTANBUL, new Date('2026-12-16T15:00:00Z')), false);
  assert.equal(isDaylightAt(...ISTANBUL, new Date('2026-06-21T15:00:00Z')), true);
});

test('the map can wrap around the date line and show polar daylight', () => {
  const now = new Date('2026-06-21T00:00:00Z');
  assert.equal(isDaylightAt(0, 179, now), isDaylightAt(0, -181, now));
  assert.equal(isDaylightAt(78.22, 15.65, now), true);
  assert.equal(isDaylightAt(78.22, 15.65, new Date('2026-12-21T12:00:00Z')), false);
});

test('the daylight shortcut changes countries during the same Istanbul night', () => {
  const evening = new Date('2026-12-16T20:00:00Z');
  const earlyMorning = new Date('2026-12-17T03:00:00Z');
  assert.equal(isDaylightAt(...ISTANBUL, evening), false);
  assert.equal(isDaylightAt(...ISTANBUL, earlyMorning), false);
  assert.equal(getDaylightHub(evening)?.country, 'ABD');
  assert.equal(getDaylightHub(earlyMorning)?.country, 'Japonya');
});

test('the daylight shortcut has a destination throughout solstice days', () => {
  for (const midnight of ['2026-06-21T00:00:00Z', '2026-12-21T00:00:00Z']) {
    for (let hour = 0; hour < 24; hour++) {
      const now = new Date(Date.parse(midnight) + hour * 3_600_000);
      const hub = getDaylightHub(now);
      assert.ok(hub, now.toISOString());
      assert.equal(isDaylightAt(hub.lat, hub.lng, now), true);
    }
  }
});
