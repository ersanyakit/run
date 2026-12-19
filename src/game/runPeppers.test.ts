import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PepperRun, roadPeppers, verifyPickup, verifyRunReceipt } from './runPeppers';
import { Streets, StreetWalker } from './streets';

const start = { lng: 0, lat: 0 };
const end = { lng: .0008, lat: 0 };
const road = [start, end] as const;
const streets = new Streets(start, [[[start.lng, start.lat], [end.lng, end.lat]]]);

test('road pickups regenerate from their seed and edge regardless of traversal direction', () => {
  const drops = roadPeppers(road, 32);
  assert.equal(drops.length, 8);
  assert.deepEqual(roadPeppers([end, start], 32), drops);
  assert.notDeepEqual(roadPeppers(road, 78), drops);
});

test('running through a pepper records a verified pickup and reversing cannot collect it again', () => {
  const run = new PepperRun();
  const player = new StreetWalker(streets, start, Math.PI / 2);
  const drops = run.nearby(streets, start);
  assert.ok(drops.length > 0);
  const pass = (from: typeof start, to: typeof start) => { run.collect(drops, from, to, streets); };
  assert.ok(player.goTo(end));
  for (let i = 0; i < 190; i++) player.advance(.5, 0, undefined, false, pass);
  assert.equal(run.pickups.size, drops.length);
  assert.ok(player.goTo(start));
  for (let i = 0; i < 190; i++) player.advance(.5, 0, undefined, false, pass);
  assert.equal(run.pickups.size, drops.length);
  const pickup = [...run.pickups.values()][0];
  assert.ok(verifyPickup(pickup, run.seed, streets));
  assert.equal(verifyPickup({ ...pickup, id: 'forged' }, run.seed, streets), false);
  assert.equal(verifyPickup({ ...pickup, from: { ...pickup.from, lat: .0001 } }, run.seed, streets), false);
  assert.equal(verifyPickup(pickup, run.seed, new Streets(start, [])), false);
  assert.doesNotThrow(() => JSON.stringify(pickup));
  const receipt = run.receipt();
  assert.ok(verifyRunReceipt(JSON.parse(JSON.stringify(receipt)), () => streets));
  assert.equal(verifyRunReceipt({ ...receipt, pickups: [pickup, pickup] }, () => streets), false);
});

test('passed peppers stay gone even when a refreshed road graph divides the same street differently', () => {
  const run = new PepperRun();
  const visitedEnd = { lng: .00034, lat: 0 };
  const walker = new StreetWalker(streets, start, Math.PI / 2);
  assert.ok(walker.goTo(visitedEnd));
  for (let i = 0; i < 90; i++) {
    walker.advance(.5, 0, undefined, false, (from, to) => run.markPassage(from, to));
  }
  assert.equal(run.pickups.size, 0);
  const refreshed = new Streets(start, [[[0,0],[.0002,0],[.0003,0],[end.lng,0]]]);
  const forward = run.nearby(refreshed, visitedEnd);
  assert.ok(forward.length > 0);
  assert.ok(forward.every(drop => drop.point.lng > visitedEnd.lng));

  const firstDrop = roadPeppers([start, visitedEnd], run.seed)[0];
  assert.ok(firstDrop);
  assert.equal(run.available(firstDrop), false);
  // A parallel street is a different path.
  const parallel = new Streets(start, [[[start.lng,.00004],[end.lng,.00004]]]);
  assert.ok(run.nearby(parallel, start).some(drop => drop.point.lng < visitedEnd.lng));
});
