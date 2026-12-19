import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceSimulation, createInitialState, mintLandPlot } from './economy';
import {
  classifyOsmPixel,
  getPlotsMapKey,
  isLngLatInWaterPolygons,
  stylizeOsmTileToPokemonGo,
} from './mapStyle';

test('isLngLatInWaterPolygons detects sea water while respecting island holes', () => {
  const seaWithIsland = [
    {
      type: 'Polygon',
      coordinates: [
        // Outer sea square [29.00..29.05, 40.98..41.02]
        [
          [29.0, 40.98],
          [29.05, 40.98],
          [29.05, 41.02],
          [29.0, 41.02],
          [29.0, 40.98],
        ],
        // Inner island hole [29.02..29.03, 40.99..41.01]
        [
          [29.02, 40.99],
          [29.03, 40.99],
          [29.03, 41.01],
          [29.02, 41.01],
          [29.02, 40.99],
        ],
      ],
    },
  ];

  // Open sea -> true
  assert.equal(isLngLatInWaterPolygons(29.01, 40.995, seaWithIsland), true);
  // Island inside sea -> false
  assert.equal(isLngLatInWaterPolygons(29.025, 41.0, seaWithIsland), false);
  // Outside sea -> false
  assert.equal(isLngLatInWaterPolygons(29.1, 41.0, seaWithIsland), false);
});

test('classifyOsmPixel separates water, parks, roads, and urban blocks cleanly', () => {
  // OSM Standard water #aad3df
  assert.equal(classifyOsmPixel(170, 211, 223), 'water');
  // Coastal anti-aliased water/land edge
  assert.equal(classifyOsmPixel(206, 225, 228), 'water');
  // OSM park #cdebb0
  assert.equal(classifyOsmPixel(205, 235, 176), 'park');
  // OSM primary highway #fcd6a4
  assert.equal(classifyOsmPixel(252, 214, 164), 'highway');
  // OSM white residential road
  assert.equal(classifyOsmPixel(255, 255, 255), 'road');
  // OSM urban building #d9d0c9
  assert.equal(classifyOsmPixel(217, 208, 201), 'building');
  // Gray pedestrian plaza #dddde8 must NOT be treated as sea water
  assert.notEqual(classifyOsmPixel(221, 221, 232), 'water');
  // OSM land background #f2efe9
  assert.equal(classifyOsmPixel(242, 239, 233), 'land');
});

test('stylizeOsmTileToPokemonGo generates crisp water mask and vibrant Pokemon GO palette', () => {
  const buf = new Uint8ClampedArray(256 * 256 * 4);
  for (let i = 0; i < 256 * 256; i++) {
    const isTopHalf = i < 256 * 128;
    const base = i * 4;
    if (isTopHalf) {
      // Water #aad3df
      buf[base] = 170;
      buf[base + 1] = 211;
      buf[base + 2] = 223;
      buf[base + 3] = 255;
    } else {
      // Urban concrete #d9d0c9
      buf[base] = 217;
      buf[base + 1] = 208;
      buf[base + 2] = 201;
      buf[base + 3] = 255;
    }
  }

  const mask = stylizeOsmTileToPokemonGo(buf, 38052, 24570, 16);

  // Top half is water: cerulean blue and waterMask=1
  assert.equal(mask[10], 1);
  assert.ok(buf[10 * 4 + 2] > buf[10 * 4] + 100);

  // Bottom half is transformed to vibrant sunlit green pasture and waterMask=0
  const landIdx = 256 * 200 + 40;
  assert.equal(mask[landIdx], 0);
  assert.ok(buf[landIdx * 4 + 1] > buf[landIdx * 4] + 40);
  assert.ok(buf[landIdx * 4 + 1] > buf[landIdx * 4 + 2] + 40);
});

test('getPlotsMapKey updates when a plot is added or its visible growth artwork changes', () => {
  const initial = createInitialState();
  const keyBefore = getPlotsMapKey(initial.plots);

  // A timer tick within the same growth stage keeps the map key stable.
  const afterTick = advanceSimulation(initial, 0.5);
  const keyAfterTick = getPlotsMapKey(afterTick.plots);
  assert.equal(keyAfterTick, keyBefore);

  // Minting a new plot changes the structural key immediately
  const minted = mintLandPlot(afterTick, 1, 'medium', {
    lat: 40.991,
    lng: 29.028,
    cellId: '34159_19352',
    label: 'Kadıköy',
  });
  assert.equal(minted.ok, true);
  assert.notEqual(getPlotsMapKey(minted.state.plots), keyBefore);
  assert.notEqual(getPlotsMapKey(advanceSimulation(minted.state, 6).plots), getPlotsMapKey(minted.state.plots));
});
