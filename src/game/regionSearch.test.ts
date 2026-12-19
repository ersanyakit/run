import assert from 'node:assert/strict';
import test from 'node:test';
import { findAtlasParcel } from './regionSearch';
import { getFarmRegionArea, type FarmPolygon } from './farmFootprint';
import type { FarmProvince } from './farmWeb3';

const square = (west: number, south: number, east: number, north: number): FarmPolygon =>
  [[[west, south], [east, south], [east, north], [west, north], [west, south]]];

test('an atlas hit prefers a complete province and falls back to the surrounding country', async () => {
  const entries: FarmProvince[] = [
    { id: 'N-TUR', parentId: null, name: 'Türkiye', center: [32, 40], bounds: [[38, 30], [42, 34]],
      polygons: [square(30, 38, 34, 42)] },
    { id: 'TR-06', parentId: 'N-TUR', name: 'Ankara', center: [32, 40], bounds: [[39, 31], [41, 33]],
      polygons: [square(31, 39, 32.5, 40.5), square(32.6, 40.6, 33, 41)] },
    { id: 'N-MNG', parentId: null, name: 'Moğolistan', center: [105, 47], bounds: [[41, 87], [52, 120]],
      polygons: [square(87, 41, 120, 52)] },
  ];
  const load = async (id: string) => entries.find(entry => entry.id === id);
  const { signal } = new AbortController();
  const province = await findAtlasParcel(entries, load, { lat: 40.8, lng: 32.8 }, signal);
  assert.equal(province?.location.region.id, 'TR-06');
  assert.equal(province?.location.region.polygons.length, 2);
  assert.equal(province?.areaM2, getFarmRegionArea(entries[1]));
  assert.equal((await findAtlasParcel(entries, load, { lat: 41.8, lng: 33.8 }, signal))?.location.region.id, 'N-TUR');
  assert.equal((await findAtlasParcel(entries, load, { lat: 47, lng: 105 }, signal))?.location.region.id, 'N-MNG');
});
