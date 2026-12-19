import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FarmPolygon } from './farmFootprint';
import { DEFAULT_PEPPER } from './peppers';
import { STADIUM_TEAMS } from './stadiumTeams';
import {
  arenaBounds, chooseArenaSite, findArenaSite, findVillageSite, planVillageStart, stadiumFootprint, villageCellAt, villageCellCenter, villageCoordinate, villageNeighbors, villageReachableCells,
  villageRouteContains, villageWorkerPosition, VILLAGE_KIND, VILLAGE_WIDTH, type VillageState,
} from './village';

const site = { lat: 41.018, lng: 28.967 };
const square = (west: number, south: number, east: number, north: number): FarmPolygon[number] => [
  [west, south], [east, south], [east, north], [west, north], [west, south],
];

test('maps every village cell to real coordinates and round-trips touches into the same cell', () => {
  for (let cell = 0; cell < VILLAGE_WIDTH ** 2; cell++) {
    const [lng, lat] = villageCellCenter(site, cell);
    assert.equal(villageCellAt(site, { lat, lng }), cell);
  }
  assert.deepEqual(villageNeighbors(12), [11, 25]);
  const [lng, lat] = villageCoordinate(site, -0.6, 5);
  assert.equal(villageCellAt(site, { lng, lat }), undefined);
});

test('avoids a small polygon hole even when the proposed site center is on land', () => {
  const exterior = square(28.93, 40.99, 29, 41.05);
  const puddleInsideSite = square(28.96710, 41.01810, 28.96722, 41.01822);
  const found = findVillageSite(site, { id: 'TR-34', polygons: [[exterior, puddleInsideSite]] });
  assert.ok(found);
  assert.notDeepEqual(found, site);
  assert.deepEqual(findVillageSite(site, { id: 'TR-34', polygons: [[exterior]] }), site);
});

test('moves through the chain-stored bend and settles on the destination', () => {
  const route = { from: 83, via: 70, to: 72, startedAt: 1000, arrivesAt: 1003 };
  assert.deepEqual(villageWorkerPosition(site, route, 1000), villageCellCenter(site, 83));
  assert.deepEqual(villageWorkerPosition(site, route, 1001), villageCellCenter(site, 70));
  assert.deepEqual(villageWorkerPosition(site, route, 1002), villageCellCenter(site, 71));
  assert.deepEqual(villageWorkerPosition(site, route, 1003.1), villageCellCenter(site, 72));
});

test('renders a detour around the hall without reserving cells the worker passed', () => {
  const path = [83, 70, 71, 72, 73, 86];
  const route = { from: 83, via: 70, to: 86, path, startedAt: 1000, arrivesAt: 1005 };
  assert.deepEqual(villageWorkerPosition(site, route, 1002), villageCellCenter(site, 71));
  assert.equal(villageRouteContains(84, route, 1000), false);
  assert.equal(villageRouteContains(70, route, 1001), true);
  assert.equal(villageRouteContains(70, route, 1002), false);
  assert.equal(villageRouteContains(86, route, 1007), true);
});

test('checks reachable work cells and recovers from a surrounded village worker', () => {
  const idle = (cell: number) => ({ from: cell, via: cell, to: cell, startedAt: 0, arrivesAt: 0 });
  const building = (cell: number) => ({
    cell, kind: VILLAGE_KIND.home, constructionReadyAt: 0, plantedAt: 0, readyAt: 0, harvests: 0, variety: DEFAULT_PEPPER,
  });
  const state: VillageState = {
    established: true, site, workers: [idle(83), idle(85)], buildings: [70, 82, 84, 96].map(building),
  };
  assert.deepEqual([...villageReachableCells(state, 0, 1000)], [83]);
  state.buildings.splice(1, 1);
  const reachable = villageReachableCells(state, 0, 1000);
  assert.ok(reachable.has(86));
  assert.ok(!reachable.has(84) && !reachable.has(85));
});

test('blocks all stadium squares in the browser, including a blueprint awaiting the worker', () => {
  const footprint = stadiumFootprint(41);
  assert.deepEqual(footprint, [41, 42, 54, 55]);
  assert.deepEqual(stadiumFootprint(51), []);
  assert.deepEqual(stadiumFootprint(156), []);
  const state: VillageState = {
    established: true, site,
    workers: [83, 85].map(cell => ({ from: cell, via: cell, to: cell, startedAt: 0, arrivesAt: 0 })),
    buildings: [{ cell: 41, kind: VILLAGE_KIND.stadium, constructionReadyAt: 1200, plantedAt: 0,
      readyAt: 0, harvests: 0, variety: DEFAULT_PEPPER, stadiumTeam: 21 }],
  };
  const reachable = villageReachableCells(state, 0, 1000);
  assert.ok(footprint.every(cell => !reachable.has(cell)));
  assert.ok(reachable.has(56));
  assert.equal(STADIUM_TEAMS.length, 69);
  assert.equal(STADIUM_TEAMS[20].name, 'Galatasaray');
});

test('sets a full-size footprint in metres and excludes the village, other arenas, and holes in the purchased polygon', () => {
  const [west, south, east, north] = arenaBounds(site);
  assert.ok(Math.abs((east - west) * 111_195 * Math.cos(site.lat * Math.PI / 180) - 150) < 1);
  assert.ok(Math.abs((north - south) * 111_195 - 112) < 1);
  const region = { id: 'TR-34', polygons: [[square(28.96, 41.01, 28.98, 41.03), square(28.970, 41.016, 28.971, 41.017)]] };
  const state: VillageState = { established: true, site, workers: [], buildings: [],
    arenas: [{ lng: 28.973, lat: 41.020, team: 21 }] };
  assert.equal(chooseArenaSite(site, region, state), undefined);
  assert.equal(chooseArenaSite({ lng: 28.9735, lat: 41.02 }, region, state), undefined);
  assert.equal(chooseArenaSite({ lng: 28.9698, lat: 41.0165 }, region, state), undefined);
  const clear = { lng: 28.976, lat: 41.022 };
  assert.deepEqual(chooseArenaSite(clear, region, state), clear);
});

test('suggests a nearby full-size stadium and tries another location when that site is occupied', () => {
  const region = { id: 'TR-34', polygons: [[square(28.96, 41.01, 28.98, 41.03)]] };
  const state: VillageState = { established: true, site, workers: [], buildings: [], arenas: [] };
  const first = findArenaSite(region, state);
  assert.ok(first);
  assert.ok(Math.abs(first.lat - site.lat) < 0.0012);
  assert.deepEqual(chooseArenaSite(first, region, state), first);
  state.arenas?.push({ ...first, team: 21 });
  const second = findArenaSite(region, state);
  assert.ok(second);
  assert.notDeepEqual(second, first);
  assert.deepEqual(chooseArenaSite(second, region, state), second);
  const tiny = { ...region, polygons: [[square(28.966, 41.0179, 28.968, 41.0181)]] };
  assert.equal(findArenaSite(tiny, state), undefined);
});

test('uses the map click for a first house or field and anchors a first stadium at the same legal point', () => {
  const region = { id: 'TR-34', polygons: [[square(28.96, 41.01, 28.98, 41.03)]] };
  for (const kind of ['field', 'home'] as const) {
    const plan = planVillageStart(site, region, kind);
    assert.ok(plan);
    const [lng, lat] = villageCellCenter(plan.site, plan.cell);
    assert.ok(Math.abs(lng - site.lng) < 0.000001);
    assert.ok(Math.abs(lat - site.lat) < 0.000001);
  }
  const stadium = planVillageStart(site, region, 'stadium');
  assert.deepEqual(stadium?.arena, site);
  assert.notDeepEqual(stadium?.site, site);
});
