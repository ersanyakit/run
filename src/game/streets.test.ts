import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arenaGeometry } from './arenaGeometry';
import { distance, Streets, StreetWalker } from './streets';
import { arenaAt, arenaBounds } from './village';

const origin = { lng: 0, lat: 0 };
const corner = { lng: .001, lat: 0 };
const end = { lng: .001, lat: .001 };
const grid = new Streets(origin, [
  [[0,0],[.001,0],[.001,.001]],
  [[.0005,-.001],[.0005,.001]],
]);

test('a tap follows a street around the corner and ignores an unconnected overpass', () => {
  const walker = new StreetWalker(grid, origin, 0);
  assert.equal(walker.goTo({ lng: .0005, lat: -.001 }), false);
  assert.equal(walker.goTo(end), true);
  walker.advance(125, 0);
  assert.equal(walker.position.lng, corner.lng);
  assert.ok(walker.position.lat > 0 && walker.position.lat < end.lat);
  walker.advance(200, 0);
  assert.ok(distance(walker.position, end) < .001);
  assert.equal(walker.advance(2, 0), 0);
});

test('joystick preserves its road during camera rotation and stops at a dead end', () => {
  const player = new StreetWalker(grid, origin, 0);
  player.advance(80, 0, 0);
  player.advance(10, Math.PI, 0);
  assert.ok(Math.abs(distance(origin, player.position) - 90) < .001);
  player.advance(200, 0, 0);
  assert.deepEqual(player.position, end);
  assert.equal(player.advance(1, 0, 0), 0);
  assert.ok(player.advance(1, 0, Math.PI) > .99);
  player.advance(1, 0);
  assert.equal(player.advance(1, 0), 0);
});

test('no street data or a distant GPS point never produces a cross-country route', () => {
  assert.equal(new Streets(origin, []).nearest(origin), undefined);
  assert.equal(grid.nearest({ lat: .002, lng: .001 }, 60), undefined);
  assert.equal(grid.route(origin, { lat: .002, lng: .001 }), undefined);
});

test('an arena closes the road through its footprint without creating a new path', () => {
  const arena = { lat: 38.42935, lng: 27.18544, team: 21 };
  const [west,south,east,north] = arenaBounds(arena);
  const before = arenaGeometry([arena]);
  const [sw,,ne] = before.features[0].geometry.coordinates[0];
  assert.deepEqual(sw, [west,south]);
  assert.deepEqual(ne, [east,north]);
  const start = { lng: arena.lng, lat: arena.lat - .001 };
  const goal = { lng: arena.lng, lat: arena.lat + .001 };
  const streets = new Streets(start, [[[start.lng,start.lat],[arena.lng,arena.lat],[goal.lng,goal.lat]]], [arena]);
  const player = new StreetWalker(streets, start, 0);
  assert.equal(player.goTo(goal), false);
  for (let i=0; i<420; i++) {
    player.advance(1, 0, 0);
    assert.equal(arenaAt(player.position, [arena]), undefined);
  }
  assert.equal(player.advance(1, 0, 0), 0);
  assert.ok(player.position.lat < south);
  assert.deepEqual(arenaGeometry([arena]), before);
});

test('off-road taps are rejected and a runner cannot switch roads at an unconnected crossing', () => {
  const player = new StreetWalker(grid, origin, Math.PI / 2);
  assert.equal(player.goTo({ lng: .00025, lat: .00016 }), false);
  player.advance(distance(origin, { lng: .0005, lat: 0 }), Math.PI / 2, 0, true);
  assert.equal(player.goTo({ lng: .0005, lat: -.001 }), false);
  player.advance(20, Math.PI / 2, Math.PI / 2, true);
  assert.equal(player.position.lat, 0);
  assert.ok(player.position.lng > .0005);
});

test('automatic running turns back at a dead end and stays on the incoming road', () => {
  const street = new Streets(origin, [[[0,0],[corner.lng,corner.lat]]]);
  const player = new StreetWalker(street, origin, Math.PI / 2);
  player.advance(130, player.heading, 0, true);
  assert.deepEqual(player.position, corner);
  assert.ok(player.turnedBack);
  assert.ok(Math.abs(player.heading + Math.PI / 2) < .001);
  assert.ok(Math.abs(player.advance(12, player.heading, 0, true) - 12) < .001);
  assert.equal(player.position.lat, 0);
  assert.ok(player.position.lng < corner.lng);
  assert.equal(player.turnedBack, false);
});

test('a queued right turn is used at the next fork and survives intermediate road bends', () => {
  const junction = { lng: .001, lat: .0001 };
  const fork = new Streets(origin, [
    [[0,0],[.0005,0],[junction.lng,junction.lat],[.002,.0002]],
    [[junction.lng,junction.lat],[.001,-.001]],
  ]);
  const player = new StreetWalker(fork, origin, Math.PI / 2);
  let turns = 0;
  const takeTurn = () => { turns++; return Math.PI / 2; };
  player.advance(80, player.heading, 0, true, undefined, takeTurn);
  assert.equal(turns, 0);
  player.advance(65, player.heading, 0, true, undefined, takeTurn);
  assert.equal(turns, 1);
  assert.equal(player.position.lng, junction.lng);
  assert.ok(player.position.lat < junction.lat);
});
