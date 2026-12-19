import assert from 'node:assert/strict';
import test from 'node:test';
import { createCropMesh } from './cropModels';
import type { CropFruit } from './cropModels';
import { FIELD_PLANT_BUDGET, OVERVIEW_PLANT_BUDGET, getCropBeds } from './cropBeds';
import { LAND_TIERS } from './economy';
import type { LandTierId } from './economy';
import { getFarmBounds, getFarmPolygonBounds, offsetFarmPoint, pointInFarmBounds, pointInFarmPolygon, polygonFromFarmBounds, type FarmPolygon } from './farmFootprint';
import { snapToGeoCell } from './geo';
import { CROP_STAGES, PepperVariety } from './peppers';

const cell = snapToGeoCell(40.9908, 29.0295);

function mesh(variety: PepperVariety, level: number, tierId: LandTierId = 'golden') {
  const areaM2 = LAND_TIERS[tierId].areaM2;
  const bounds = getFarmBounds({ lat: cell.centerLat, lng: cell.centerLng }, areaM2);
  return createCropMesh({ cell: { ...cell, bounds }, areaM2, variety, stage: CROP_STAGES[level - 1], slot: 0 });
}

test('growing crops render spatial triangles and each ripe cultivar has its own mesh', () => {
  const meshes = new Set<string>();
  for (const variety of Object.values(PepperVariety)) {
    assert.equal(mesh(variety, 1).length, 0);
    const sprouts = mesh(variety, 3);
    const mature = mesh(variety, 11);
    assert.ok(sprouts.length > 0 && mature.length > sprouts.length);
    assert.equal(mature.length % 18, 0);
    assert.ok(mature.every(Number.isFinite));
    const height = (vertices: Float32Array) => Math.max(...vertices.filter((_, index) => index % 6 === 2));
    assert.ok(height(mature) > height(sprouts));
    meshes.add(mature.join(','));
  }
  assert.equal(meshes.size, Object.values(PepperVariety).length);
});

test('ripening and harvested geometry have different positions and vertex counts', () => {
  const ripening = mesh(PepperVariety.Purple, 10);
  const ready = mesh(PepperVariety.Purple, 11);
  const crate = mesh(PepperVariety.Purple, 12);
  assert.notDeepEqual(ripening, ready);
  assert.ok(crate.length > 0 && crate.length < ready.length / 3);
  assert.ok(crate.every((value, index) => index % 6 !== 2 || (value >= 0 && value <= 10)));
});

test('textured fruits hang at the right growth stage and retain their cultivar dimensions', () => {
  const fruitAt = (variety: PepperVariety, level: number) => {
    const fruits: CropFruit[] = [];
    createCropMesh({ cell, areaM2: LAND_TIERS.golden.areaM2, variety, stage: CROP_STAGES[level - 1], slot: 0 }, (fruit) => fruits.push(fruit));
    return fruits;
  };

  assert.equal(fruitAt(PepperVariety.Kapia, 7).length, 0);
  const setting = fruitAt(PepperVariety.Kapia, 8);
  const ripe = fruitAt(PepperVariety.Kapia, 11);
  assert.ok(setting.every(({ ripe }) => !ripe));
  assert.ok(ripe.every(({ ripe }) => ripe));
  assert.ok(ripe[0].size > setting[0].size);
  assert.ok(ripe[0].top - ripe[0].size > 0);
  assert.notEqual(ripe[0].size, fruitAt(PepperVariety.Bell, 11)[0].size);
});

test('crops at the same growth stage have the same height across farm tiers', () => {
  const reference = mesh(PepperVariety.Kapia, 11);
  let previousWidth = 0;
  for (const tierId of ['small', 'medium', 'large', 'golden'] as const) {
    const width = Math.sqrt(LAND_TIERS[tierId].areaM2);
    assert.ok(width > previousWidth);

    const positions = mesh(PepperVariety.Kapia, 11, tierId);
    assert.equal(positions.length, reference.length);
    assert.deepEqual(positions.filter((_, index) => index % 6 === 2), reference.filter((_, index) => index % 6 === 2));
    previousWidth = width;
  }
});

test('a province only lays out detailed crops in the view and keeps the ordinary crop scale', () => {
  const origin = { lat: cell.centerLat, lng: cell.centerLng };
  const area = 5_000_000_000;
  const province = polygonFromFarmBounds(getFarmBounds(origin, area));
  const view = getFarmBounds(offsetFarmPoint(origin, 15_000, 12_000), 600_000);
  const beds = getCropBeds(origin, view, area, province, { insideOnly: true });
  assert.ok(beds.plants.length > 0 && beds.plants.length <= FIELD_PLANT_BUDGET);
  assert.equal(beds.scale, getCropBeds(origin, cell.bounds, 1000).scale);
  for (const plant of beds.plants) {
    const point = offsetFarmPoint(origin, plant.east, plant.north);
    assert.ok(pointInFarmBounds(point.lng, point.lat, view));
    assert.ok(pointInFarmPolygon(point.lng, point.lat, province));
  }
});

test('a province overview keeps a bounded number of visible 3D crop models', () => {
  const origin = { lat: cell.centerLat, lng: cell.centerLng };
  const areaM2 = 25_621_484_500;
  const bounds = getFarmBounds(origin, areaM2);
  const footprint = polygonFromFarmBounds(bounds);
  const beds = getCropBeds(origin, bounds, areaM2, footprint, { insideOnly: true, overview: true });
  assert.ok(beds.plants.length > 0 && beds.plants.length <= OVERVIEW_PLANT_BUDGET);
  assert.ok(beds.scale > getCropBeds(origin, bounds, areaM2, footprint).scale);
  const plot = { cell: { ...cell, bounds }, areaM2, footprint, slot: 0, variety: PepperVariety.Kapia, overviewZoom: 6 };
  const fruits: CropFruit[] = [];
  const mature = createCropMesh({ ...plot, stage: CROP_STAGES[10] }, fruit => fruits.push(fruit));
  const seeds = createCropMesh({ ...plot, stage: CROP_STAGES[0] });
  assert.equal(fruits.length, beds.plants.length * 2);
  assert.ok(mature.length > seeds.length && seeds.length > 0);
});

test('angled parcels grow along their long axis and keep every planting position inside the footprint', () => {
  const origin = { lat: cell.centerLat, lng: cell.centerLng };
  const angle = Math.PI / 5;
  const footprint: FarmPolygon = [[[-52, -13], [52, -13], [52, 13], [-52, 13], [-52, -13]].map(([x, y]) => {
    const { lat, lng } = offsetFarmPoint(origin, x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle));
    return [lng, lat];
  })];
  const layout = getCropBeds(origin, getFarmPolygonBounds(footprint), 2704, footprint);
  assert.ok(Math.abs(layout.angle - angle) < 0.01);
  assert.ok(layout.plants.length > 12);
  for (const plant of layout.plants) {
    const { lat, lng } = offsetFarmPoint(origin, plant.east, plant.north);
    assert.ok(pointInFarmPolygon(lng, lat, footprint));
  }
});
