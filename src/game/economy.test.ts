import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialState,
  mintLandPlot,
  stakePepper,
  unstakePepper,
  applyFertilizer,
  upgradePlot,
  advanceSimulation,
  harvestPlot,
  executeTreasuryBuyback,
  getPlotCapacity,
  getPlotMultiplier,
  getLandTierForArea,
  FERTILIZER_COST_PEPPER,
  PEPPER_PER_CHZ_DEX_RATE,
} from './economy';
import { CROP_STAGES, DEFAULT_PEPPER, PEPPERS, PepperVariety, getCropStage, getPepperVariety } from './peppers';
import { findFirstEmptySlot, getFarmAtPoint } from './worldMap';
import { getFarmPolygon, getFarmRegionArea, type FarmRegion } from './farmFootprint';
import { getLandPriceChz, getLandPricing } from './landPricing';

test('mintLandPlot deducts CHZ and splits treasury 50/30/20', () => {
  const s0 = createInitialState();
  const res = mintLandPlot(s0, 1, 'large');
  assert.equal(res.ok, true);
  assert.equal(res.state.chzBalance, 1499.95);
  assert.equal(res.state.plots[1]?.tierId, 'large');
  // The 0.01 CHZ starter sale and the 0.05 CHZ purchase use the same split.
  assert.equal(res.state.treasury.totalRevenueChz, 0.06);
  assert.equal(res.state.treasury.buybackChz, 0.03);
  assert.equal(res.state.treasury.liquidityChz, 0.018);
  assert.equal(res.state.treasury.operationsChz, 0.012);
});

test('a reset produces an empty farm with no starter land, stakes, revenue or activity', () => {
  const fresh = createInitialState({ withStarterPlot: false });
  assert.deepEqual(fresh.plots, []);
  assert.deepEqual(fresh.activities, []);
  assert.equal(fresh.totalStakedPepper, 0);
  assert.equal(fresh.treasury.totalRevenueChz, 0);
  assert.equal(fresh.gameHoursElapsed, 0);

  const result = mintLandPlot(fresh, 0, 'small');
  assert.ok(result.ok, result.message);
  assert.equal(result.state.plots[0]?.tokenId, 101);
});

test('a region purchase charges all components minus holes and reserves each component', () => {
  const anchor = { lat: 41, lng: 28 };
  const detached = { lat: 41.01, lng: 28.02 };
  const outer = getFarmPolygon(anchor, 100_000)[0];
  const hole = getFarmPolygon(anchor, 10_000)[0];
  const region: FarmRegion = { id: 'R1', polygons: [[outer, hole], getFarmPolygon(detached, 20_000)] };
  const areaM2 = getFarmRegionArea(region);
  assert.equal(areaM2, 110_000);

  const initial = createInitialState();
  const geo = { ...anchor, region, areaM2, cellId: '', label: 'Test district', placement: 'region' as const };
  const result = mintLandPlot(initial, 1, getLandTierForArea(areaM2)!, geo);
  assert.equal(result.ok, true);
  assert.equal(result.state.chzBalance, 1499.999261);
  assert.equal(getFarmAtPoint(detached.lat, detached.lng, result.state.plots).plot?.slotIndex, 1);
  assert.equal(getFarmAtPoint(anchor.lat, anchor.lng, result.state.plots).plot, undefined);
  assert.equal(mintLandPlot(result.state, 2, 'small', { ...detached, cellId: '' }).ok, false);
  assert.equal(mintLandPlot(result.state, 2, 'small', { ...anchor, cellId: '' }).ok, true);
  assert.equal(mintLandPlot(initial, 1, 'golden', { ...geo, areaM2: areaM2 - 1 }).ok, false);
});

test('region quotes and purchases scale with the full area at the same rate', () => {
  const pricing = getLandPricing();
  const largeArea = 1_124_875_870_162;
  const anchor = { lat: 46, lng: 105 };
  const region = { id: 'R41', polygons: [getFarmPolygon(anchor, largeArea)] };
  const areaM2 = getFarmRegionArea(region);
  assert.equal(areaM2, largeArea);
  assert.equal(getLandPriceChz(areaM2, pricing, region.id), 7_552.543778);
  assert.equal(getLandPriceChz(193_180_985_601, pricing, region.id), 1297.03898);
  assert.equal(getLandPriceChz(148_940_000, pricing, region.id), 1);
  assert.equal(getLandPriceChz(297_880_000_000, pricing, region.id), 2_000);
  assert.equal(getLandPriceChz(148_940_000_000_000, pricing, region.id), 1_000_000);
  assert.equal(getLandPriceChz(1_000, pricing), 0.01);
  const state = createInitialState({ withStarterPlot: false });
  const geo = { ...anchor, areaM2, cellId: '', region, placement: 'region' as const };
  const insufficient = mintLandPlot(state, 0, 'golden', geo, DEFAULT_PEPPER, pricing);
  assert.equal(insufficient.ok, false);
  const bought = mintLandPlot({ ...state, chzBalance: 10_000 }, 0, 'golden', geo, DEFAULT_PEPPER, pricing);
  assert.ok(bought.ok, bought.message);
  assert.equal(bought.state.chzBalance, 2447.456222);
});

test('staking requires at least one Land NFT', () => {
  const s0 = createInitialState();
  s0.plots[0] = null;
  const res = stakePepper(s0, 0, 100_000);
  assert.equal(res.ok, false);
  assert.match(res.message, /en az 1 Tarla NFT/);
});

test('stakePepper enforces plot capacity and updates balances', () => {
  const s0 = createInitialState();
  // Plot 0 is small (1,000,000 cap) with 500,000 already staked -> 500,000 remaining
  const overCap = stakePepper(s0, 0, 600_000);
  assert.equal(overCap.ok, false);

  const valid = stakePepper(s0, 0, 500_000);
  assert.equal(valid.ok, true);
  assert.equal(valid.state.plots[0]?.stakedPepper, 1_000_000);
  assert.equal(valid.state.pepperBalance, 2_000_000);
});

test('fertilizer doubles yield speed and burns 50,000 PEPPER', () => {
  const s0 = createInitialState();
  const fertRes = applyFertilizer(s0, 0);
  assert.equal(fertRes.ok, true);
  assert.equal(fertRes.state.burnedPepper, FERTILIZER_COST_PEPPER);

  const baseAdvanced = advanceSimulation(s0, 24);
  const fertAdvanced = advanceSimulation(fertRes.state, 24);

  const baseGained = (baseAdvanced.plots[0]?.pendingPepper ?? 0) - (s0.plots[0]?.pendingPepper ?? 0);
  const fertGained = (fertAdvanced.plots[0]?.pendingPepper ?? 0) - (s0.plots[0]?.pendingPepper ?? 0);

  assert.equal(Math.round(fertGained), Math.round(baseGained * 2));
});

test('harvestPlot enforces 24h cooldown and routes 10% tax back to reward pool', () => {
  const s0 = createInitialState();
  // Cooldown starts at 6h on initial plot
  const earlyHarvest = harvestPlot(s0, 0);
  assert.equal(earlyHarvest.ok, false);

  const readyState = advanceSimulation(s0, 6);
  const pendingBefore = Math.floor(readyState.plots[0]?.pendingPepper ?? 0);
  const poolBefore = readyState.rewardPoolPepper;
  const walletBefore = readyState.pepperBalance;

  const res = harvestPlot(readyState, 0);
  assert.equal(res.ok, true);

  const tax = Math.floor(pendingBefore * 0.10);
  const net = pendingBefore - tax;
  assert.equal(res.state.pepperBalance, walletBefore + net);
  assert.equal(res.state.rewardPoolPepper, poolBefore - pendingBefore + tax);
  assert.equal(res.state.plots[0]?.cooldownHoursRemaining, 24);
});

test('upgradePlot increases level, capacity (+25%), and multiplier (+0.15x)', () => {
  const s0 = createInitialState();
  const res = upgradePlot(s0, 0);
  assert.equal(res.ok, true);
  const plot = res.state.plots[0]!;
  assert.equal(plot.level, 2);
  assert.equal(getPlotCapacity(plot), 1_250_000);
  assert.equal(getPlotMultiplier(plot), 1.15);
});

test('executeTreasuryBuyback converts CHZ to PEPPER and refills reward pool', () => {
  const s0 = createInitialState();
  const poolBefore = s0.rewardPoolPepper;
  const chzToSwap = s0.treasury.buybackChz;
  const res = executeTreasuryBuyback(s0);
  assert.equal(res.ok, true);
  assert.equal(res.state.treasury.buybackChz, 0);
  assert.equal(
    res.state.rewardPoolPepper,
    poolBefore + Math.floor(chzToSwap * PEPPER_PER_CHZ_DEX_RATE)
  );
});

test('buyback retains the pending CHZ until it can buy a whole PEPPER', () => {
  const initial = createInitialState();
  const state = { ...initial, treasury: { ...initial.treasury, buybackChz: 0.00001 } };
  const result = executeTreasuryBuyback(state);
  assert.equal(result.ok, false);
  assert.equal(result.state, state);
});

test('unstakePepper returns staked tokens to wallet', () => {
  const s0 = createInitialState();
  const res = unstakePepper(s0, 0, 200_000);
  assert.equal(res.ok, true);
  assert.equal(res.state.plots[0]?.stakedPepper, 300_000);
  assert.equal(res.state.pepperBalance, 2_700_000);
});

test('rapid consecutive stakes produce strictly unique activity keys', () => {
  let state = createInitialState();
  for (let i = 0; i < 20; i++) {
    const res = stakePepper(state, 0, 10_000);
    assert.equal(res.ok, true);
    state = res.state;
  }
  const ids = state.activities.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('mintLandPlot stores custom OpenStreetMap geo coordinates on plot', () => {
  const s0 = createInitialState();
  const res = mintLandPlot(s0, 1, 'golden', {
    lat: 41.3809,
    lng: 2.1228,
    cellId: '34484_1415',
    label: 'Barselona',
  });
  assert.equal(res.ok, true);
  assert.equal(res.state.plots[1]?.geo?.label, 'Barselona');
  assert.equal(res.state.plots[1]?.geo?.cellId, '34484_1415');
});

test('minting rejects occupied coordinates even if the requested cell ID differs', () => {
  const initial = createInitialState();
  const geo = initial.plots[0]!.geo!;
  const result = mintLandPlot(initial, 1, 'small', { ...geo, cellId: 'wrong-id' });
  assert.equal(result.ok, false);
  assert.equal(result.state, initial);
});

test('farms append past legacy capacity and reuse gaps in older saves', () => {
  let state = { ...createInitialState(), chzBalance: 10_000 };
  state.plots.length = 9;
  state.plots.fill(null, 1); // A pre-expansion save contains eight empty entries.

  for (let slot = 1; slot < 40; slot++) {
    assert.equal(findFirstEmptySlot(state.plots), slot);
    const next = mintLandPlot(state, slot, 'small', undefined, PepperVariety.Kapia);
    assert.equal(next.ok, true, next.message);
    assert.equal(next.state.plots[slot]?.slotIndex, slot);
    state = next.state;
  }

  assert.equal(state.plots.length, 40);
  assert.equal(new Set(state.plots.map(plot => plot?.geo?.cellId)).size, 40);
  assert.equal(findFirstEmptySlot(state.plots), 40);
  assert.equal(mintLandPlot(state, 42, 'small').ok, false);
});

test('all pepper varieties have profiles and older plots resolve to the default variety', () => {
  assert.equal(Object.values(PepperVariety).length, 12);
  for (const variety of Object.values(PepperVariety)) assert.ok(PEPPERS[variety].name.endsWith(' Pepper'));
  assert.equal(getPepperVariety(undefined), DEFAULT_PEPPER);
});

test('a new crop passes through 12 stages and adds a pepper to inventory without staking', () => {
  const initial = createInitialState();
  const minted = mintLandPlot(initial, 1, 'small', undefined, PepperVariety.Purple);
  assert.equal(minted.ok, true);
  const crop = minted.state.plots[1]!;
  assert.equal(crop.pepperVariety, PepperVariety.Purple);
  assert.equal(crop.stakedPepper, 0);
  for (let step = 0; step < 10; step++) {
    const plot = advanceSimulation(minted.state, step * 2.4 + 0.1).plots[1]!;
    assert.equal(getCropStage(plot).level, step + 1);
  }
  const ripe = advanceSimulation(minted.state, 24);
  assert.equal(getCropStage(ripe.plots[1]!).name, 'Ready to Harvest');
  assert.equal(harvestPlot(minted.state, 1).ok, false);

  const harvested = harvestPlot(ripe, 1);
  assert.equal(harvested.ok, true);
  assert.equal(harvested.state.pepperInventory?.[PepperVariety.Purple], 1);
  assert.equal(harvested.state.pepperBalance, ripe.pepperBalance);
  assert.equal(getCropStage(harvested.state.plots[1]!).name, 'Harvested');
  assert.equal(harvestPlot(harvested.state, 1).ok, false);
  assert.equal(getCropStage(advanceSimulation(harvested.state, 2).plots[1]!).name, 'Newly Planted');
  assert.equal(new Set(CROP_STAGES.map(({ artwork }) => artwork)).size, 5);
});
