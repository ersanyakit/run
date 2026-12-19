import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState, getLandTierForArea, mintLandPlot } from './economy';
import { farmPolygonsOverlap, getFarmBounds, getFarmPolygon, getFarmRegionArea, getRegionFieldPolygon, metersFromFarmPoint, offsetFarmPoint, pointInFarmPolygon, type FarmPolygon } from './farmFootprint';
import { formatChz, getLandPriceChz, getLandPricing } from './landPricing';
import { findFarmLocation, findFarmParcel, findRegionFarmLocation, findRoadBlock, type FarmObstacle } from './farmPlacement';

test('regions that share a border can be bought separately', () => {
  const left: FarmPolygon = [[[0, 0], [1, 0], [2, 1], [0, 1], [0, 0]]];
  const right: FarmPolygon = [[[1, 0], [2, 0], [3, 1], [2, 1], [1, 0]]];
  const sameFootprint = left.map(ring => [...ring].reverse());
  assert.equal(farmPolygonsOverlap(left, right), false);
  assert.equal(farmPolygonsOverlap(right, left), false);
  assert.equal(farmPolygonsOverlap(left, sameFootprint), true);
});
const center = { lat: 41, lng: 29 };

function coord(x: number, y: number): [number, number] {
  const { lat, lng } = offsetFarmPoint(center, x, y);
  return [lng, lat];
}

function ring(size: number) {
  return [coord(-size, -size), coord(size, -size), coord(size, size), coord(-size, size), coord(-size, -size)];
}

test('a district farm stays inside its boundary and away from water and existing farms', () => {
  const boundary = [ring(120), ring(22)];
  const water: FarmObstacle = {
    geometry: { type: 'Polygon', coordinates: [[coord(0, -120), coord(120, -120), coord(120, 120), coord(0, 120), coord(0, -120)]] },
    clearance: 1,
  };
  const claimed = getFarmPolygon(offsetFarmPoint(center, -35, 0), 1000);
  const field = findRegionFarmLocation(center, 1000, boundary, [water], [claimed]);
  assert.ok(field);
  assert.ok(field.footprint.flat().every(([lng, lat]) =>
    pointInFarmPolygon(lng, lat, boundary) && metersFromFarmPoint(center, lng, lat)[0] < 0));
  assert.equal(farmPolygonsOverlap(field.footprint, claimed), false);
});

test('the requested area is the same at different latitudes', () => {
  for (const lat of [0, 41, 74]) for (const area of [1000, 3750, 10000]) {
    const [[south, west], [north, east]] = getFarmBounds({ lat, lng: 29 }, area);
    const rad = Math.PI / 180;
    const measured = 6_371_008.8 ** 2 * ((east - west) * rad) * (Math.sin(north * rad) - Math.sin(south * rad));
    assert.ok(Math.abs(measured - area) < 0.0001);
  }
});

test('placement moves away from roads, buildings, and claimed land', () => {
  const road: FarmObstacle = { geometry: { type: 'LineString', coordinates: [coord(-440, 0), coord(440, 0)] }, clearance: 10 };
  const building: FarmObstacle = { geometry: { type: 'Polygon', coordinates: [ring(45)] }, clearance: 3 };
  const claimed = [getFarmPolygon(offsetFarmPoint(center, 0, 102), 3600)];
  const result = findFarmLocation(center, 2500, [road, building], claimed, 400);
  assert.ok(result);
  assert.ok(result.footprint.flat().every(([lng, lat]) => Math.abs(metersFromFarmPoint(center, lng, lat)[1]) >= 9.99));
  assert.equal(farmPolygonsOverlap(result.footprint, claimed[0]), false);
});

test('water coverage blocks placement while a large island hole is usable', () => {
  const lake: FarmObstacle = { geometry: { type: 'Polygon', coordinates: [ring(1000)] }, clearance: 3 };
  assert.equal(findFarmLocation(center, 2500, [lake], [], 300), undefined);
  const lakeWithIsland: FarmObstacle = { geometry: { type: 'Polygon', coordinates: [ring(1000), ring(100).reverse()] }, clearance: 3 };
  const island = findFarmLocation(center, 2500, [lakeWithIsland], [], 300);
  assert.ok(island);
  assert.ok(pointInFarmPolygon(center.lng, center.lat, island.footprint));
});

test('a custom purchase records the paid area and charges its budget exactly once', () => {
  const state = createInitialState();
  const areaM2 = 3750;
  const tier = getLandTierForArea(areaM2);
  assert.equal(tier, 'medium');
  const result = mintLandPlot(state, 1, tier, { ...center, cellId: '', areaM2 });
  assert.ok(result.ok);
  assert.equal(result.state.chzBalance, 1499.9625);
  assert.equal(result.state.plots[1]?.geo?.areaM2, 3750);
  assert.equal(result.state.treasury.buybackChz, 0.02375);
  const duplicate = mintLandPlot(result.state, 2, tier, { ...center, cellId: '', areaM2 });
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.state, result.state);
});


function polygonArea(polygon: FarmPolygon) {
  return polygon.reduce((total, boundary) => {
    const points = boundary.map(([lng, lat]) => metersFromFarmPoint(center, lng, lat));
    return total + points.slice(1).reduce((sum, [x, y], i) => sum + points[i][0] * y - x * points[i][1], 0) / 2;
  }, 0);
}

test('an open roadside plot has a clean outline aligned with the road and the exact paid area', () => {
  const road: FarmObstacle = {
    geometry: { type: 'LineString', coordinates: [coord(-100, -100), coord(100, 100)] },
    clearance: 7,
  };
  const found = findFarmLocation(offsetFarmPoint(center, -25, 25), 1000, [road], [], 150);
  assert.ok(found);
  assert.equal(found.footprint[0].length, 9);
  assert.ok(Math.abs(polygonArea(found.footprint) - 1000) < 0.01);
  const local = found.footprint[0].map(([lng, lat]) => metersFromFarmPoint(center, lng, lat));
  assert.ok(local.every(([x, y]) => (y - x) / Math.SQRT2 >= 7));
  assert.ok(Math.abs(Math.abs((local[1][1] - local[0][1]) / (local[1][0] - local[0][0])) - 1) < 0.001);
});

test('a paid plot fits an L-shaped clearing where a square of equal area cannot fit', () => {
  const clearing = [
    coord(-95, -20), coord(20, -20), coord(20, 95),
    coord(-20, 95), coord(-20, 20), coord(-95, 20), coord(-95, -20),
  ];
  const terrain: FarmObstacle = { geometry: { type: 'Polygon', coordinates: [ring(500), clearing.reverse()] }, clearance: 0 };
  const found = findFarmLocation(center, 3600, [terrain], [], 150);
  assert.ok(found);
  assert.ok(found.footprint[0].length > 5);
  assert.ok(Math.abs(polygonArea(found.footprint) - 3600) < 0.0001);
  assert.ok(found.footprint.flat().every(([lng, lat]) => pointInFarmPolygon(lng, lat, [clearing])));
  assert.equal(farmPolygonsOverlap(found.footprint, getFarmPolygon(offsetFarmPoint(center, -50, 48), 600)), false);
});

test('clicks anywhere inside a road block select its entire footprint at one price', () => {
  const boundary: FarmObstacle = {
    geometry: { type: 'LineString', coordinates: ring(60) },
    clearance: 4,
    blockBoundary: true,
  };
  const divider: FarmObstacle = {
    geometry: { type: 'LineString', coordinates: [coord(0, -65), coord(0, 65)] },
    clearance: 4,
    blockBoundary: true,
  };
  const left = findRoadBlock(offsetFarmPoint(center, -32, 0), [boundary, divider], 125);
  const sameBlock = findRoadBlock(offsetFarmPoint(center, -20, 32), [boundary, divider], 125);
  const right = findRoadBlock(offsetFarmPoint(center, 30, 0), [boundary, divider], 125);
  assert.ok(left && sameBlock && right);
  assert.deepEqual(left, sameBlock);
  assert.ok(left.areaM2 > 5500 && left.areaM2 < 6500);
  assert.equal(left.areaM2, Math.round(polygonArea(left.footprint)));
  assert.equal(farmPolygonsOverlap(left.footprint, right.footprint), false);
  for (const point of [coord(-51, -50), coord(-10, 50), coord(-52, 49)]) {
    assert.ok(pointInFarmPolygon(...point, left.footprint));
  }
  assert.equal(findRoadBlock(center, [boundary, divider], 125), undefined);
});

test('an open road network cannot produce an arbitrary cut-off plot', () => {
  const openRoad: FarmObstacle = {
    geometry: { type: 'LineString', coordinates: ring(60).slice(0, -1) },
    clearance: 4, blockBoundary: true,
  };
  assert.equal(findRoadBlock(center, [openRoad], 125), undefined);
});

test('a tap outside a beveled road block does not select the block from its grid cell', () => {
  const road: FarmObstacle = {
    geometry: { type: 'LineString', coordinates: [coord(-40, -30), coord(50, -30), coord(50, 5),
      coord(10, 5), coord(10, 60), coord(-40, 60), coord(-40, -30)] },
    clearance: 4, blockBoundary: true,
  };
  const block = findRoadBlock(center, [road], 125);
  assert.ok(block);
  const tap = offsetFarmPoint(center, -34.63, -24.40);
  assert.equal(pointInFarmPolygon(tap.lng, tap.lat, block.footprint), false);
  assert.equal(findRoadBlock(tap, [road], 125), undefined);
});

test('open land selects a 1000 m² parcel at the click and uses that area for the purchase', () => {
  const road: FarmObstacle = {
    geometry: { type: 'LineString', coordinates: [coord(-800, 0), coord(800, 0)] },
    clearance: 7, blockBoundary: true,
  };
  const anchor = offsetFarmPoint(center, 0, 20);
  const parcel = findFarmParcel(anchor, 1000, [road], []);
  assert.ok(parcel);
  assert.equal(parcel.placement, 'terrain');
  assert.ok(pointInFarmPolygon(anchor.lng, anchor.lat, parcel.location.footprint));
  assert.ok(Math.abs(polygonArea(parcel.location.footprint) - 1000) < 0.01);
  assert.ok(parcel.location.footprint.flat().every(([lng, lat]) => metersFromFarmPoint(center, lng, lat)[1] > 7));

  const initial = createInitialState();
  const purchase = mintLandPlot(initial, 1, 'small', {
    ...parcel.location, cellId: '', areaM2: parcel.areaM2, placement: parcel.placement,
  });
  assert.ok(purchase.ok, purchase.message);
  assert.equal(purchase.state.chzBalance, initial.chzBalance - getLandPriceChz(1000));
  assert.equal(purchase.state.plots[1]?.geo?.placement, 'terrain');
});

test('a tap in the roadside setback does not select a nearby parcel', () => {
  const road: FarmObstacle = {
    geometry: { type: 'LineString', coordinates: [coord(-800, 0), coord(800, 0)] },
    clearance: 7, blockBoundary: true,
  };
  const roadside = offsetFarmPoint(center, 0, 5);
  assert.equal(findFarmParcel(roadside, 1000, [road], []), undefined);
  assert.equal(findFarmParcel(center, 1000, [road], []), undefined);

  const coast: FarmObstacle = {
    geometry: { type: 'Polygon', coordinates: [[coord(-900, 0), coord(900, 0), coord(900, 900), coord(-900, 900), coord(-900, 0)]] },
    clearance: 3, blockBoundary: true,
  };
  assert.equal(findFarmParcel(roadside, 1000, [coast], []), undefined);
});

test('parcel selection keeps a free road block and avoids occupied land during fallback', () => {
  const boundary: FarmObstacle = {
    geometry: { type: 'LineString', coordinates: ring(60) },
    clearance: 4, blockBoundary: true,
  };
  const block = findRoadBlock(center, [boundary]);
  assert.ok(block);
  assert.deepEqual(findFarmParcel(center, 1000, [boundary], []), {
    areaM2: block.areaM2, location: { lat: block.lat, lng: block.lng, footprint: block.footprint }, placement: 'road-block',
  });

  const occupied = getFarmPolygon(offsetFarmPoint(center, 25, 0), 400);
  const parcel = findFarmParcel(center, 1000, [boundary], [occupied]);
  assert.ok(parcel);
  assert.equal(parcel.placement, 'terrain');
  assert.ok(pointInFarmPolygon(center.lng, center.lat, parcel.location.footprint));
  assert.equal(farmPolygonsOverlap(parcel.location.footprint, occupied), false);
  assert.equal(findFarmParcel(offsetFarmPoint(center, 25, 0), 1000, [boundary], [occupied]), undefined);
});

test('fallback rejects a click in water even if there is clear land nearby', () => {
  const water: FarmObstacle = {
    geometry: { type: 'Polygon', coordinates: [ring(25)] }, clearance: 3, blockBoundary: true,
  };
  assert.equal(findFarmParcel(center, 1000, [water], []), undefined);
});

test('a whole road block can be bought at the exact fractional CHZ quote', () => {
  const state = createInitialState();
  const areaM2 = 967;
  const price = 0.00967;
  const tier = getLandTierForArea(areaM2);
  assert.equal(tier, 'small');
  const result = mintLandPlot(state, 1, tier, {
    ...center, cellId: '', areaM2, footprint: [ring(15.55)], placement: 'road-block',
  });
  assert.equal(result.ok, true);
  assert.equal(result.state.plots[1]?.geo?.areaM2, 967);
  assert.equal(result.state.chzBalance, 1499.99033);
  assert.equal(getLandPriceChz(areaM2), price);
});


test('the 50-plot quote and all 50 debits match at the configured square-meter rate', () => {
  const areas = [...Array<number>(49).fill(2702), 2720];
  const areaM2 = areas.reduce((total, area) => total + area, 0);
  const pricing = getLandPricing();
  assert.equal(formatChz(getLandPriceChz(1, pricing), 'en-US'), '0.00001');
  assert.equal(areaM2, 135118);
  assert.equal(getLandPriceChz(areaM2, pricing), 1.35118);
  assert.equal(formatChz(getLandPriceChz(areaM2, pricing), 'en-US'), '1.35118');

  const initial = createInitialState();
  let state = initial;
  for (const [i, area] of areas.entries()) {
    const result = mintLandPlot(state, i + 1, 'medium', {
      lat: 40, lng: 25 + i * 0.003, cellId: '', areaM2: area, placement: 'road-block',
    }, undefined, pricing);
    assert.ok(result.ok, result.message);
    state = result.state;
  }

  assert.equal(state.chzBalance, 1498.64882);
  assert.equal(state.plots.length - initial.plots.length, 50);
  assert.equal(state.plots.slice(1).reduce((total, plot) => total + (plot?.geo?.areaM2 ?? 0), 0), areaM2);
});

test('a supplied rate can change the quote and charge without changing the tier or area', () => {
  const pricing = { pricePerM2Units: 25 };
  const areaM2 = 2702;
  const state = createInitialState();
  const result = mintLandPlot(state, 1, 'medium', {
    ...center, cellId: '', areaM2, placement: 'road-block',
  }, undefined, pricing);
  assert.ok(result.ok, result.message);
  assert.equal(getLandPriceChz(areaM2, pricing), 0.06755);
  assert.equal(result.state.chzBalance, 1499.93245);
  assert.equal(result.state.plots[1]?.tierId, 'medium');
});

test('the whole selected region becomes the field', () => {
  const region = { id: 'N1', polygons: [[ring(100)]] };
  const areaM2 = getFarmRegionArea(region);
  const tier = getLandTierForArea(areaM2)!;
  const result = mintLandPlot(createInitialState(), 1, tier, {
    ...center, cellId: '', areaM2, region, footprint: getRegionFieldPolygon(region), placement: 'region',
  });
  assert.ok(result.ok, result.message);
  const footprint = result.state.plots[1]?.geo?.footprint!;
  assert.deepEqual(footprint, region.polygons[0]);
  assert.ok(pointInFarmPolygon(center.lng, center.lat, footprint));
});
