import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AbiCoder, concat, getBytes, id, keccak256, parseUnits, ZeroAddress, ZeroHash } from 'ethers';
import { network } from 'hardhat';
import { gzipSync } from 'node:zlib';
import { deployFarm } from '../scripts/deploy-farm.js';

const DAY = 86_400;
const HARVEST = parseUnits('1', 18);
const PLOT = id('pilot:istanbul:1');
const SECOND_PLOT = id('pilot:istanbul:2');
const THIRD_PLOT = id('pilot:istanbul:3');
const SYMBOLS = [
  'PFKAP', 'PFLNG', 'PFCHA', 'PFBEL', 'PFPST', 'PFHOT',
  'PFSWT', 'PFJAL', 'PFHAB', 'PFCHI', 'PFHUN', 'PFPUR',
];

async function fixture(t) {
  const connection = await network.create('hardhatMainnet');
  t.after(() => connection.close());
  const { ethers, provider } = connection;
  const [, owner, registrar, alice, bob] = await ethers.getSigners();
  const { diamond, facets } = await deployFarm(ethers, owner.address);
  const diamondAddress = await diamond.getAddress();

  return {
    ethers, provider, owner, registrar, alice, bob, diamond, diamondAddress, facets,
    admin: await ethers.getContractAt('FarmAdminFacet', diamondAddress, owner),
    atlas: await ethers.getContractAt('AtlasFacet', diamondAddress, owner),
    sale: await ethers.getContractAt('LandSaleFacet', diamondAddress, owner),
    farm: await ethers.getContractAt('FarmingFacet', diamondAddress, alice),
    village: await ethers.getContractAt('VillageFacet', diamondAddress, alice),
    view: await ethers.getContractAt('FarmViewFacet', diamondAddress),
  };
}

async function buyBarePlot(ctx, plotId = PLOT) {
  const item = purchase(plotId, 148_940_000);
  await authorize(ctx, item);
  await (await ctx.village.buyRegionAndBuild(item, {
    lngE6: 0, latE6: 0, kind: 2, cell: 82, sow: false, arenaLngE6: 0, arenaLatE6: 0, team: 0,
  }, { value: HARVEST })).wait();
}

async function at(ctx, timestamp) {
  await ctx.provider.request({ method: 'evm_setNextBlockTimestamp', params: [Number(timestamp)] });
}

async function rejectsWith(action, contract, name) {
  const selector = contract.interface.getError(name).selector;
  await assert.rejects(action, (error) => {
    const data = typeof error.data === 'string' ? error.data : error.data?.data;
    assert.equal(data?.slice(0, 10), selector, String(error));
    return true;
  });
}

test('routes every facet and deploys twelve independent ERC-20 tokens', async (t) => {
  const ctx = await fixture(t);
  assert.equal(await ctx.diamond.owner(), ctx.owner.address);
  assert.equal(await ctx.diamond.supportsInterface('0x48e2b093'), true);
  for (const [facet, contract] of [
    [ctx.facets.admin, ctx.admin], [ctx.facets.farming, ctx.farm], [ctx.facets.view, ctx.view],
    [ctx.facets.sale, ctx.sale],
    [ctx.facets.atlas, ctx.atlas],
    [ctx.facets.village, ctx.village],
  ]) {
    for (const selector of contract.interface.fragments.filter((item) => item.type === 'function')) {
      assert.equal(await ctx.diamond.facetAddress(selector.selector), facet);
    }
  }
  const addresses = await ctx.view.getCropTokens();
  assert.equal(new Set(addresses).size, SYMBOLS.length);
  for (const [varietyId, address] of addresses.entries()) {
    const token = await ctx.ethers.getContractAt('PepperCropToken', address);
    assert.equal(await ctx.view.getCropToken(varietyId), address);
    assert.equal(await token.farm(), ctx.diamondAddress);
    assert.equal(await token.varietyId(), BigInt(varietyId));
    assert.equal(await token.symbol(), SYMBOLS[varietyId]);
    assert.equal(await token.decimals(), 18n);
    assert.equal(await token.totalSupply(), 0n);
  }
  await rejectsWith(ctx.view.getCropToken(12), ctx.view, 'UnknownVariety');
});

test('plants and harvests one token of each variety into the farmer wallet', async (t) => {
  const ctx = await fixture(t);
  const plots = [];
  for (let varietyId = 0; varietyId < SYMBOLS.length; varietyId++) {
    const plotId = id(`pilot:variety:${varietyId}`);
    plots.push(plotId);
    await buyBarePlot(ctx, plotId);
    await (await ctx.farm.plant(plotId, varietyId)).wait();
  }
  const latestCrop = (await ctx.view.getPlot(plots.at(-1))).crop;
  assert.equal(latestCrop.readyAt - latestCrop.plantedAt, BigInt(DAY));
  await at(ctx, latestCrop.readyAt);
  for (const [varietyId, plotId] of plots.entries()) {
    const receipt = await (await ctx.farm.harvest(plotId)).wait();
    const harvest = receipt.logs
      .map((log) => ctx.farm.interface.parseLog(log))
      .find((log) => log?.name === 'CropHarvested');
    assert.equal(harvest.args.varietyId, BigInt(varietyId));
    assert.equal(harvest.args.plotId, plotId);
    const address = await ctx.view.getCropToken(varietyId);
    const token = await ctx.ethers.getContractAt('PepperCropToken', address);
    assert.equal(await token.balanceOf(ctx.alice.address), HARVEST);
    assert.equal(await token.totalSupply(), HARVEST);
    const plot = await ctx.view.getPlot(plotId);
    assert.equal(plot.harvestCount, 1n);
    assert.equal(plot.crop.readyAt, 0n);
  }
});

test('enforces time and owner, then permits a fresh planting after harvest', async (t) => {
  const ctx = await fixture(t);
  await buyBarePlot(ctx);
  await rejectsWith(ctx.farm.connect(ctx.bob).plant.staticCall(PLOT, 0), ctx.farm, 'NotPlotFarmer');
  await rejectsWith(ctx.farm.plant.staticCall(PLOT, 12), ctx.farm, 'UnknownVariety');
  await (await ctx.farm.plant(PLOT, 0)).wait();
  await rejectsWith(ctx.farm.plant.staticCall(PLOT, 1), ctx.farm, 'PlotAlreadyPlanted');
  await rejectsWith(ctx.farm.harvest.staticCall(PLOT), ctx.farm, 'CropNotReady');
  await rejectsWith(ctx.farm.connect(ctx.bob).harvest.staticCall(PLOT), ctx.farm, 'NotPlotFarmer');

  const { crop } = await ctx.view.getPlot(PLOT);
  await at(ctx, crop.readyAt);
  await (await ctx.farm.harvest(PLOT)).wait();
  await rejectsWith(ctx.farm.harvest.staticCall(PLOT), ctx.farm, 'NoCropPlanted');
  await (await ctx.farm.plant(PLOT, 1)).wait();
  assert.equal((await ctx.view.getPlot(PLOT)).crop.varietyId, 1n);
  await rejectsWith(ctx.farm.harvest.staticCall(PLOT), ctx.farm, 'CropNotReady');
});

test('allows only the Diamond to mint and supports standard ERC-20 allowances', async (t) => {
  const ctx = await fixture(t);
  await buyBarePlot(ctx);
  const tokenAddress = await ctx.view.getCropToken(0);
  const token = await ctx.ethers.getContractAt('PepperCropToken', tokenAddress, ctx.alice);
  await rejectsWith(token.mintHarvest.staticCall(ctx.alice.address), token, 'NotFarm');
  await rejectsWith(token.connect(ctx.owner).mintHarvest.staticCall(ctx.owner.address), token, 'NotFarm');
  await rejectsWith(token.connect(ctx.registrar).mintHarvest.staticCall(ctx.alice.address), token, 'NotFarm');

  await (await ctx.farm.plant(PLOT, 0)).wait();
  await at(ctx, (await ctx.view.getPlot(PLOT)).crop.readyAt);
  await (await ctx.farm.harvest(PLOT)).wait();

  const half = HARVEST / 2n;
  await (await token.approve(ctx.bob.address, half)).wait();
  await (await token.connect(ctx.bob).transferFrom(ctx.alice.address, ctx.bob.address, half)).wait();
  assert.equal(await token.allowance(ctx.alice.address, ctx.bob.address), 0n);
  await (await token.transfer(ctx.bob.address, half)).wait();
  assert.equal(await token.balanceOf(ctx.alice.address), 0n);
  assert.equal(await token.balanceOf(ctx.bob.address), HARVEST);
  assert.equal(await token.totalSupply(), HARVEST);
});

test('only paid plots can produce, with no calendar setup or administrative issuance', async t => {
  const ctx = await fixture(t);
  for (const signature of ['createSeason(uint64,uint64,uint32,uint32)', 'assignPlot(uint64,bytes32,address)', 'plant(uint64,bytes32,uint8)']) {
    assert.equal(await ctx.diamond.facetAddress(id(signature).slice(0, 10)), ZeroAddress);
  }
  await rejectsWith(ctx.farm.plant.staticCall(PLOT, 0), ctx.farm, 'NotPlotFarmer');
  await buyBarePlot(ctx);
  await (await ctx.farm.plant(PLOT, 3)).wait();
  const { crop } = await ctx.view.getPlot(PLOT);
  await at(ctx, crop.readyAt + BigInt(365 * DAY * 50));
  await (await ctx.farm.harvest(PLOT)).wait();
  await (await ctx.farm.plant(PLOT, 11)).wait();
  assert.equal((await ctx.view.getPlot(PLOT)).harvestCount, 1n);
  await buyBarePlot(ctx, SECOND_PLOT);
  assert.equal((await ctx.view.getPlot(SECOND_PLOT)).farmer, ctx.alice.address);
});

test('preserves farm state through a facet upgrade and restricts admin actions', async (t) => {
  const ctx = await fixture(t);
  await buyBarePlot(ctx);
  await (await ctx.farm.plant(PLOT, 0)).wait();
  await rejectsWith(ctx.admin.connect(ctx.registrar).setFarmingPaused.staticCall(true), ctx.admin, 'Ownable__NotOwner');
  await rejectsWith(
    ctx.diamond.connect(ctx.registrar).diamondCut.staticCall([], ZeroAddress, '0x'), ctx.diamond, 'Ownable__NotOwner',
  );

  await (await ctx.admin.setFarmingPaused(true)).wait();
  await rejectsWith(ctx.farm.harvest.staticCall(PLOT), ctx.farm, 'FarmingPaused');
  const { crop } = await ctx.view.getPlot(PLOT);
  const replacement = await ctx.ethers.deployContract('FarmingFacet');
  await replacement.waitForDeployment();
  const cut = [{
    target: await replacement.getAddress(),
    action: 1,
    selectors: [ctx.farm.interface.getFunction('plant').selector, ctx.farm.interface.getFunction('harvest').selector],
  }];
  await (await ctx.diamond.connect(ctx.owner).diamondCut(cut, ZeroAddress, '0x')).wait();
  assert.equal(await ctx.diamond.facetAddress(cut[0].selectors[0]), cut[0].target);
  assert.equal((await ctx.view.getPlot(PLOT)).crop.readyAt, crop.readyAt);

  await (await ctx.admin.setFarmingPaused(false)).wait();
  await at(ctx, crop.readyAt);
  await (await ctx.farm.harvest(PLOT)).wait();
  assert.equal((await ctx.view.getPlot(PLOT)).harvestCount, 1n);
});

const GEOMETRY = gzipSync(JSON.stringify([[[[0, 0], [1, 0], [1, 1], [0, 0]]]]));

function purchase(id, areaM2, parentId = ZeroHash, geometry = GEOMETRY, variety = 0) {
  return { id, areaM2, parentId, name: 'Test region', coordinates: [0, 0, 0, 0, 1, 1], geometry, proof: [], variety };
}

function leaf(item) {
  return keccak256(keccak256(AbiCoder.defaultAbiCoder().encode(
    ['bytes32','bytes32','string','int32[6]','uint64','bytes32'],
    [item.id, item.parentId, item.name, item.coordinates, item.areaM2, keccak256(item.geometry)],
  )));
}

async function authorize(ctx, ...items) {
  let level = items.map((item, index) => ({ hash: leaf(item), indexes: [index] }));
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      const a = level[i];
      const b = level[i + 1];
      if (!b) {
        next.push(a);
        continue;
      }
      for (const index of a.indexes) items[index].proof.push(b.hash);
      for (const index of b.indexes) items[index].proof.push(a.hash);
      const hash = keccak256(concat(a.hash < b.hash ? [a.hash, b.hash] : [b.hash, a.hash]));
      next.push({ hash, indexes: a.indexes.concat(b.indexes) });
    }
    level = next;
  }
  await (await ctx.atlas.setCatalogRoot(level[0].hash)).wait();
}

test('a batch writes only sold boundaries and lists the purchaser’s regions in order', async (t) => {
  const ctx = await fixture(t);
  const first = purchase(PLOT, 148_940_000);
  const second = purchase(SECOND_PLOT, 1, ZeroHash, GEOMETRY, 1);
  const unsold = purchase(THIRD_PLOT, 148_940_000);
  await authorize(ctx, first, second, unsold);
  const buyer = ctx.sale.connect(ctx.alice);
  const value = HARVEST + parseUnits('0.000001', 18);

  assert.equal(await ctx.atlas.atlasRegionCount(), 0n);
  assert.deepEqual(Array.from(await ctx.atlas.getPurchasedRegions(ctx.alice.address)), []);
  await rejectsWith(ctx.atlas.getRegionGeometry(PLOT), ctx.atlas, 'BoundaryNotPublished');
  await rejectsWith(buyer.buyRegions.staticCall([first, second], { value: value - 1n }),
    buyer, 'IncorrectPayment');
  await rejectsWith(buyer.buyRegions.staticCall([first, { ...second, areaM2: 2 }], { value }),
    buyer, 'RegionNotForSale');
  await rejectsWith(buyer.buyRegions.staticCall([{ ...first, geometry: gzipSync('[]') }], { value: HARVEST }),
    buyer, 'RegionNotForSale');

  await (await buyer.buyRegions([first, second], { value })).wait();
  assert.equal(await ctx.atlas.atlasRegionCount(), 2n);
  assert.deepEqual(Array.from(await ctx.atlas.getPurchasedRegions(ctx.alice.address)), [PLOT, SECOND_PLOT]);
  const regions = await buyer.getRegions([PLOT, SECOND_PLOT, THIRD_PLOT]);
  assert.equal(regions[0].owner, ctx.alice.address);
  assert.equal(regions[1].owner, ctx.alice.address);
  assert.equal(regions[1].plot.crop.varietyId, 1n);
  assert.equal(regions[2].owner, ZeroAddress);
  assert.equal(regions[2].areaM2, 0n);
  await rejectsWith(ctx.atlas.getRegionGeometry(THIRD_PLOT), ctx.atlas, 'BoundaryNotPublished');
  assert.equal(await buyer.saleProceeds(), value);
  await rejectsWith(buyer.connect(ctx.bob).buyRegions.staticCall([first], { value: HARVEST }),
    buyer, 'RegionAlreadyOwned');
});

test('holds paid ownership indefinitely through replanting and credits the selected crop token', async (t) => {
  const ctx = await fixture(t);
  const item = purchase(PLOT, 148_940_000, ZeroHash, GEOMETRY, 5);
  await authorize(ctx, item);
  const buyer = ctx.sale.connect(ctx.alice);
  await (await buyer.buyRegions([item], { value: HARVEST })).wait();
  await at(ctx, (await ctx.ethers.provider.getBlock('latest')).timestamp + DAY * 4000);
  await ctx.provider.request({ method: 'evm_mine' });
  await rejectsWith(ctx.farm.plant.staticCall(PLOT, 9), ctx.farm, 'PlotAlreadyPlanted');
  await (await ctx.farm.harvest(PLOT)).wait();
  const token = await ctx.ethers.getContractAt('PepperCropToken', await ctx.view.getCropToken(5));
  assert.equal(await token.balanceOf(ctx.alice.address), HARVEST);
  await (await ctx.farm.plant(PLOT, 9)).wait();
  const [region] = await buyer.getRegions([PLOT]);
  assert.equal(region.owner, ctx.alice.address);
  assert.equal(region.plot.crop.varietyId, 9n);
  assert.equal(await buyer.saleProceeds(), HARVEST);
  await rejectsWith(buyer.withdrawSaleProceeds.staticCall(ctx.bob.address), buyer, 'Ownable__NotOwner');
  const previous = await ctx.ethers.provider.getBalance(ctx.bob.address);
  await (await ctx.sale.withdrawSaleProceeds(ctx.bob.address)).wait();
  assert.equal(await buyer.saleProceeds(), 0n);
  const current = await ctx.ethers.provider.send('eth_getBalance', [ctx.bob.address, 'latest']);
  assert.equal(BigInt(current), previous + HARVEST);
});

test('restores the full sold boundary across code chunks including the centre', async (t) => {
  const ctx = await fixture(t);
  const geometry = gzipSync(Buffer.alloc(41_000, '0'), { level: 0 });
  const item = purchase(PLOT, 148_940_000, ZeroHash, geometry);
  item.coordinates = [2_352_200, 48_856_600, 2_200_000, 48_800_000, 2_450_000, 48_950_000];
  await authorize(ctx, item);
  await (await ctx.sale.connect(ctx.alice).buyRegions([item], { value: HARVEST })).wait();
  assert.equal(await ctx.atlas.getRegionGeometry(PLOT), '0x' + geometry.toString('hex'));
  const [entry] = await ctx.atlas.getAtlasPage(0, 1);
  assert.equal(entry.id, PLOT);
  assert.equal(entry.name, 'Test region');
  assert.deepEqual(Array.from(entry.coordinates), item.coordinates.map(BigInt));
});

test('rejects parent-child overlap in either order, including within one checkout', async (t) => {
  const ctx = await fixture(t);
  const otherParent = id('OTHER_PARENT');
  const otherChild = id('OTHER_CHILD');
  const parent = purchase(PLOT, 148_940_000);
  const child = purchase(SECOND_PLOT, 148_940_000, PLOT);
  const parentTwo = purchase(otherParent, 148_940_000);
  const childTwo = purchase(otherChild, 148_940_000, otherParent);
  await authorize(ctx, parent, child, parentTwo, childTwo);
  const buyer = ctx.sale.connect(ctx.alice);
  const otherBuyer = ctx.sale.connect(ctx.bob);
  await rejectsWith(buyer.buyRegions.staticCall([parent, child], { value: 2n * HARVEST }),
    buyer, 'RegionOverlapsSoldLand');
  await (await buyer.buyRegions([child, parentTwo], { value: 2n * HARVEST })).wait();
  await rejectsWith(otherBuyer.buyRegions.staticCall([parent], { value: HARVEST }),
    buyer, 'RegionOverlapsSoldLand');
  await rejectsWith(otherBuyer.buyRegions.staticCall([childTwo], { value: HARVEST }),
    buyer, 'RegionOverlapsSoldLand');
});

test('owns a georeferenced village, moves workers around structures and mints field harvests', async t => {
  const ctx = await fixture(t);
  const town = {
    ...purchase(PLOT, 148_940_000),
    coordinates: [28_960_000, 41_010_000, 28_000_000, 40_000_000, 29_000_000, 42_000_000],
  };
  await authorize(ctx, town);
  await (await ctx.sale.connect(ctx.alice).buyRegions([town], { value: HARVEST })).wait();
  const initialCrop = (await ctx.sale.getRegions([PLOT]))[0].plot.crop;
  const village = ctx.village;
  await rejectsWith(village.connect(ctx.bob).establishVillage.staticCall(PLOT, 28_960_000, 41_010_000), village, 'NotVillageOwner');
  await rejectsWith(village.establishVillage.staticCall(PLOT, 29_100_000, 41_010_000), village, 'InvalidVillageSite');
  await (await village.establishVillage(PLOT, 28_960_000, 41_010_000)).wait();

  const start = await village.getVillage(PLOT);
  assert.equal(start.established, true);
  assert.equal(start.lngE6, 28_960_000n);
  assert.equal(start.latE6, 41_010_000n);
  assert.deepEqual(start.workers.map(unit => unit.to), [83n, 85n]);
  assert.equal(start.buildings[0].kind, 3n);
  await rejectsWith(village.establishVillage.staticCall(PLOT, 28_960_000, 41_010_000), village, 'VillageAlreadyEstablished');
  await rejectsWith(village.moveVillageWorker.staticCall(PLOT, 0, 169), village, 'InvalidVillageCell');
  await rejectsWith(village.buildVillage.staticCall(PLOT, 0, 84, 1), village, 'VillageCellOccupied');
  await rejectsWith(village.removeVillageStructure.staticCall(PLOT, 84), village, 'VillageProtectedBuilding');

  // The hall and second villager block the direct line. A five-step detour is available.
  await (await village.moveVillageWorker(PLOT, 0, 86)).wait();
  const moving = (await village.getVillage(PLOT)).workers[0];
  const route = Array.from(getBytes((await village.getVillageOrders(PLOT)).paths[0]));
  assert.equal(route.length, 6);
  assert.equal(route[0], 83);
  assert.equal(route.at(-1), 86);
  assert.ok(!route.includes(84) && !route.includes(85));
  for (let index = 1; index < route.length; index++) {
    const [a, b] = [route[index - 1], route[index]];
    assert.equal(Math.abs(a % 13 - b % 13) + Math.abs(Math.floor(a / 13) - Math.floor(b / 13)), 1);
  }
  assert.equal(moving.arrivesAt - moving.startedAt, 5n);
  await rejectsWith(village.buildVillage.staticCall(PLOT, 0, 71, 1), village, 'VillageWorkerMoving');
  await rejectsWith(village.moveVillageWorker.staticCall(PLOT, 1, 86), village, 'VillageCellOccupied');
  await at(ctx, moving.arrivesAt);

  await (await village.buildVillage(PLOT, 0, 55, 1)).wait();
  const construction = (await village.getVillageOrders(PLOT)).construction[1];
  assert.ok(construction > BigInt((await ctx.ethers.provider.getBlock('latest')).timestamp));
  await rejectsWith(village.sowVillageField.staticCall(PLOT, 1, 55, 7), village, 'VillageConstructionInProgress');
  await at(ctx, construction);
  await (await village.buildVillage(PLOT, 0, 58, 2)).wait();
  await rejectsWith(village.connect(ctx.bob).sowVillageField.staticCall(PLOT, 1, 55, 7), village, 'NotVillageOwner');

  await (await village.sowVillageField(PLOT, 1, 55, 7)).wait();
  const planted = await village.getVillage(PLOT);
  const field = planted.buildings.find(building => building.cell === 55n);
  assert.equal(field.crop.varietyId, 7n);
  assert.equal(field.crop.plantedAt, planted.workers[1].arrivesAt);
  assert.equal(field.crop.readyAt - field.crop.plantedAt, BigInt(DAY));
  await rejectsWith(village.removeVillageStructure.staticCall(PLOT, 55), village, 'VillageFieldAlreadyPlanted');
  await rejectsWith(village.harvestVillageField.staticCall(PLOT, 1, 55), village, 'VillageFieldNotReady');

  await at(ctx, field.crop.readyAt);
  await (await village.moveVillageWorker(PLOT, 1, 160)).wait();
  await at(ctx, (await village.getVillage(PLOT)).workers[1].arrivesAt);
  await (await village.harvestVillageField(PLOT, 1, 55)).wait();
  const token = await ctx.ethers.getContractAt('PepperCropToken', await ctx.view.getCropToken(7));
  assert.equal(await token.balanceOf(ctx.alice.address), 0n);
  await at(ctx, (await village.getVillage(PLOT)).workers[1].arrivesAt);
  await (await village.harvestVillageField(PLOT, 1, 55)).wait();
  assert.equal(await token.balanceOf(ctx.alice.address), HARVEST);
  assert.equal((await village.getVillage(PLOT)).buildings.find(building => building.cell === 55n).harvests, 1n);
  await (await village.removeVillageStructure(PLOT, 55)).wait();
  await (await village.removeVillageStructure(PLOT, 58)).wait();
  assert.deepEqual((await village.getVillage(PLOT)).buildings.map(building => building.cell), [84n]);
  assert.equal((await ctx.sale.getRegions([PLOT]))[0].plot.crop.readyAt, initialCrop.readyAt);
});

test('a village can recover a trapped worker by removing an empty structure', async t => {
  const ctx = await fixture(t);
  const town = purchase(PLOT, 148_940_000);
  await authorize(ctx, town);
  await (await ctx.sale.connect(ctx.alice).buyRegions([town], { value: HARVEST })).wait();
  await (await ctx.village.establishVillage(PLOT, 0, 0)).wait();
  for (const cell of [82, 70, 96]) await (await ctx.village.buildVillage(PLOT, 0, cell, 2)).wait();
  await rejectsWith(ctx.village.moveVillageWorker.staticCall(PLOT, 0, 81), ctx.village, 'VillageRouteBlocked');
  await rejectsWith(ctx.village.connect(ctx.bob).removeVillageStructure.staticCall(PLOT, 82), ctx.village, 'NotVillageOwner');
  await (await ctx.village.removeVillageStructure(PLOT, 82)).wait();
  await (await ctx.village.moveVillageWorker(PLOT, 0, 81)).wait();
  const { paths } = await ctx.village.getVillageOrders(PLOT);
  assert.deepEqual(Array.from(getBytes(paths[0])), [83, 82, 81]);
});

test('builds and sows the chosen pepper in one order, with no field or route left by a rejected seed order', async t => {
  const ctx = await fixture(t);
  const town = purchase(PLOT, 148_940_000);
  await authorize(ctx, town);
  await (await ctx.sale.connect(ctx.alice).buyRegions([town], { value: HARVEST })).wait();
  const village = ctx.village;
  await (await village.establishVillage(PLOT, 0, 0)).wait();
  const before = (await village.getVillage(PLOT)).toArray(true);
  await rejectsWith(village.buildAndSowVillageField.staticCall(PLOT, 0, 55, 12), village, 'UnknownVariety');
  assert.deepEqual((await village.getVillage(PLOT)).toArray(true), before);
  await (await village.buildAndSowVillageField(PLOT, 0, 55, 11)).wait();
  const state = await village.getVillage(PLOT);
  const field = state.buildings.find(item => item.cell === 55n);
  const planned = (await village.getVillageOrders(PLOT)).construction[1];
  assert.equal(field.kind, 1n);
  assert.equal(field.crop.varietyId, 11n);
  assert.equal(field.crop.plantedAt, planned);
  assert.equal(planned, state.workers[0].arrivesAt);
  assert.equal(field.crop.readyAt, planned + BigInt(DAY));
  await at(ctx, planned + BigInt(3650 * DAY));
  await ctx.provider.request({ method: 'evm_mine' });
  await (await village.buildAndSowVillageField(PLOT, 1, 58, 0)).wait();
  assert.equal((await village.getVillage(PLOT)).buildings[2].crop.varietyId, 0n);
});

test('buys a region, establishes its village and records only the chosen starter in one transaction', async t => {
  const ctx = await fixture(t);
  const coordinates = [0, 0, -1_000_000, -1_000_000, 1_000_000, 1_000_000];
  const lots = [PLOT, SECOND_PLOT, THIRD_PLOT].map(id => ({ ...purchase(id, 148_940_000), coordinates, variety: 11 }));
  await authorize(ctx, ...lots);
  const base = { lngE6: 0, latE6: 0, kind: 2, cell: 70, sow: false, arenaLngE6: 0, arenaLatE6: 0, team: 0 };
  const arena = { ...base, kind: 4, arenaLngE6: 3_000, team: 21 };
  const field = { ...base, kind: 1, sow: true };
  await rejectsWith(ctx.village.buyRegionAndBuild.staticCall(lots[2], { ...arena, arenaLngE6: 0 }, { value: HARVEST }),
    ctx.village, 'InvalidArenaSite');
  assert.equal((await ctx.sale.getRegions([THIRD_PLOT]))[0].owner, ZeroAddress);
  assert.equal(await ctx.sale.saleProceeds(), 0n);
  for (const [index, plan] of [base, field, arena].entries()) {
    await (await ctx.village.buyRegionAndBuild(lots[index], plan, { value: HARVEST })).wait();
  }
  assert.equal(await ctx.sale.saleProceeds(), 3n * HARVEST);
  assert.deepEqual((await ctx.sale.getRegions([PLOT, SECOND_PLOT, THIRD_PLOT])).map(row => row.plot.crop.readyAt), [0n, 0n, 0n]);
  assert.deepEqual((await ctx.village.getVillage(PLOT)).buildings.map(building => building.kind), [3n, 2n]);
  const planted = (await ctx.village.getVillage(SECOND_PLOT)).buildings[1];
  assert.equal(planted.kind, 1n);
  assert.equal(planted.crop.varietyId, 11n);
  assert.ok(planted.crop.readyAt > 0n);
  assert.deepEqual((await ctx.village.getVillage(THIRD_PLOT)).buildings.map(building => building.kind), [3n]);
  assert.equal((await ctx.village.getVillageArenas(THIRD_PLOT))[0].team, 21n);
});

test('builds a team stadium on four cells, routes around it and frees its footprint on removal', async t => {
  const ctx = await fixture(t);
  const town = purchase(PLOT, 148_940_000);
  await authorize(ctx, town);
  await (await ctx.sale.connect(ctx.alice).buyRegions([town], { value: HARVEST })).wait();
  const village = ctx.village;
  await (await village.establishVillage(PLOT, 0, 0)).wait();
  await rejectsWith(village.connect(ctx.bob).buildVillageStadium.staticCall(PLOT, 0, 41, 21), village, 'NotVillageOwner');
  await rejectsWith(village.buildVillageStadium.staticCall(PLOT, 0, 41, 70), village, 'InvalidStadiumTeam');
  await rejectsWith(village.buildVillageStadium.staticCall(PLOT, 0, 51, 21), village, 'InvalidVillageCell');
  await rejectsWith(village.buildVillageStadium.staticCall(PLOT, 0, 156, 21), village, 'InvalidVillageCell');
  await rejectsWith(village.buildVillageStadium.staticCall(PLOT, 0, 70, 21), village, 'VillageCellOccupied');
  await (await village.buildVillageStadium(PLOT, 0, 41, 21)).wait();
  const state = await village.getVillage(PLOT);
  assert.deepEqual(state.buildings.map(({ cell, kind }) => [cell, kind]), [[84n, 3n], [41n, 4n]]);
  const { construction, stadiumTeams } = await village.getVillageOrders(PLOT);
  assert.deepEqual(Array.from(stadiumTeams), [0n, 21n]);
  assert.equal(construction[1], state.workers[0].arrivesAt);
  const footprint = [41, 42, 54, 55];
  for (const cell of footprint) {
    await rejectsWith(village.moveVillageWorker.staticCall(PLOT, 1, cell), village, 'VillageCellOccupied');
    await rejectsWith(village.buildVillage.staticCall(PLOT, 1, cell, 1), village, 'VillageCellOccupied');
  }
  await at(ctx, construction[1]);
  await (await village.moveVillageWorker(PLOT, 0, 45)).wait();
  const { paths } = await village.getVillageOrders(PLOT);
  assert.ok(Array.from(getBytes(paths[0])).every(cell => !footprint.includes(cell)));
  await (await village.removeVillageStructure(PLOT, 41)).wait();
  await (await village.buildVillage(PLOT, 1, 55, 1)).wait();
  assert.deepEqual(Array.from((await village.getVillageOrders(PLOT)).stadiumTeams), [0n, 0n]);
});

test('records full-size stadiums by coordinates and rejects intersections with the village, arenas or land edges', async t => {
  const ctx = await fixture(t);
  const town = { ...purchase(PLOT, 148_940_000), coordinates: [0, 84_000_000, -1_000_000, 83_000_000, 1_000_000, 85_000_000] };
  await authorize(ctx, town);
  await (await ctx.sale.connect(ctx.alice).buyRegions([town], { value: HARVEST })).wait();
  const village = ctx.village;
  await (await village.establishVillage(PLOT, 0, 84_000_000)).wait();
  const original = await village.getVillage(PLOT);
  const lng = 18_000;
  const lat = 84_000_000;
  await rejectsWith(village.buildVillageArena.staticCall(PLOT, 0, 0, lat, 21), village, 'InvalidArenaSite');
  await rejectsWith(village.buildVillageArena.staticCall(PLOT, 0, 998_000, lat, 21), village, 'InvalidArenaSite');
  await rejectsWith(village.connect(ctx.bob).buildVillageArena.staticCall(PLOT, 0, lng, lat, 21), village, 'NotVillageOwner');
  await (await village.buildVillageArena(PLOT, 0, lng, lat, 21)).wait();
  assert.deepEqual((await village.getVillage(PLOT)).toArray(true), original.toArray(true));
  assert.deepEqual((await village.getVillageArenas(PLOT)).map(arena => [...arena]), [[18_000n, 84_000_000n, 21n]]);
  await rejectsWith(village.buildVillageArena.staticCall(PLOT, 0, lng + 9_000, lat, 16), village, 'InvalidArenaSite');
  await (await village.buildVillageArena(PLOT, 0, lng + 14_000, lat, 16)).wait();
  await (await village.removeVillageArena(PLOT, lng, lat)).wait();
  assert.deepEqual((await village.getVillageArenas(PLOT)).map(arena => [...arena]), [[32_000n, 84_000_000n, 16n]]);
  await (await village.buildVillageArena(PLOT, 0, lng, lat, 21)).wait();
  await (await village.buildVillageStadium(PLOT, 0, 80, 30)).wait();
  const legacyWorker = (await village.getVillage(PLOT)).workers[0];
  await at(ctx, legacyWorker.arrivesAt);
  await ctx.provider.request({ method: 'evm_mine' });
  await rejectsWith(village.expandVillageStadium.staticCall(PLOT, 0, 80, lng, lat), village, 'InvalidArenaSite');
  assert.equal((await village.getVillageOrders(PLOT)).stadiumTeams[1], 30n);
  await (await village.expandVillageStadium(PLOT, 0, 80, 50_000, lat)).wait();
  assert.deepEqual((await village.getVillage(PLOT)).buildings.map(building => building.cell), [84n]);
  assert.deepEqual((await village.getVillageArenas(PLOT)).at(-1).toArray(), [50_000n, 84_000_000n, 30n]);
});

async function harvestFixture(t) {
  const ctx = await fixture(t);
  const town = purchase(PLOT, 148_940_000);
  await authorize(ctx, town);
  await (await ctx.sale.connect(ctx.alice).buyRegions([{ ...town, variety: 2 }], { value: HARVEST })).wait();
  const village = ctx.village;
  await (await village.establishVillage(PLOT, 0, 0)).wait();
  for (const [worker, cell, variety] of [[0, 82, 0], [0, 70, 11], [1, 86, 0], [1, 72, 7]]) {
    await (await village.buildAndSowVillageField(PLOT, worker, cell, variety)).wait();
  }
  const picks = (await village.getVillage(PLOT)).buildings.slice(1).map(({ cell, crop }) =>
    ({ cell, variety: crop.varietyId, readyAt: crop.readyAt }));
  return { ...ctx, picks, token: await ctx.ethers.getContractAt('PepperCropToken', await ctx.view.getCropToken(0), ctx.alice) };
}

test('collects up to four exact crops and optionally replants once without increasing the emission rate', async t => {
  const ctx = await harvestFixture(t);
  const { picks, village, alice, bob, token, farm } = ctx;
  const collect = (list, repeat = false) => village.collectVillageCrops.staticCall(PLOT, list, repeat);
  await rejectsWith(collect([]), village, 'InvalidHarvestOrder');
  await rejectsWith(collect([...picks, picks[0]]), village, 'InvalidHarvestOrder');
  await rejectsWith(village.connect(bob).collectVillageCrops.staticCall(PLOT, picks, false), village, 'NotVillageOwner');
  await at(ctx, picks[3].readyAt - 1n);
  await ctx.provider.request({ method: 'evm_mine' });
  await rejectsWith(collect(picks), village, 'VillageFieldNotReady');
  await rejectsWith(collect([picks[0], picks[0]], true), village, 'InvalidHarvestOrder');
  await rejectsWith(collect([picks[0], { ...picks[1], variety: 5 }]), village, 'InvalidHarvestOrder');
  await at(ctx, picks[3].readyAt);
  await (await village.collectVillageCrops(PLOT, picks, true)).wait();
  assert.equal(await token.balanceOf(alice.address), 2n * HARVEST);
  assert.equal(await farm.harvestCollection(alice.address), 1n | 2048n | 128n);
  await (await token.transfer(bob.address, HARVEST)).wait();
  assert.equal(await farm.harvestCollection(bob.address), 0n);
  const fields = (await village.getVillage(PLOT)).buildings.slice(1);
  fields.forEach((field, i) => {
    assert.equal(field.harvests, 1n);
    assert.equal(field.crop.varietyId, picks[i].variety);
    assert.equal(field.crop.readyAt, picks[3].readyAt + BigInt(DAY));
  });
  await (await farm.harvest(PLOT)).wait();
  assert.equal(await farm.harvestCollection(alice.address), 1n | 2048n | 128n | 4n);
  await at(ctx, fields[0].crop.readyAt);
  await ctx.provider.request({ method: 'evm_mine' });
  await rejectsWith(collect(picks), village, 'InvalidHarvestOrder');
  const next = picks.map(pick => ({ ...pick, readyAt: fields[0].crop.readyAt }));
  await (await ctx.admin.setFarmingPaused(true)).wait();
  await rejectsWith(collect(next), village, 'FarmingPaused');
  await (await ctx.admin.setFarmingPaused(false)).wait();
  await (await village.collectVillageCrops(PLOT, next, false)).wait();
  assert.equal(await token.totalSupply(), 4n * HARVEST);
  await rejectsWith(collect(next), village, 'InvalidHarvestOrder');
});

test('decades of inactivity do not accumulate rewards or prevent a new village cycle', async t => {
  const ctx = await harvestFixture(t);
  const { picks, village, token, alice } = ctx;
  await at(ctx, picks[3].readyAt + BigInt(80 * 365 * DAY));
  await (await village.collectVillageCrops(PLOT, picks, true)).wait();
  assert.equal(await token.balanceOf(alice.address), HARVEST * 2n);
  const field = (await village.getVillage(PLOT)).buildings[1];
  assert.equal(field.crop.readyAt - field.crop.plantedAt, BigInt(DAY));
  assert.equal(field.harvests, 1n);
});

test('keeps distinct residence IDs on purchase and construction without allowing arbitrary kinds', async t => {
  const ctx = await fixture(t);
  const { village } = ctx;
  const item = purchase(PLOT, 148_940_000);
  await authorize(ctx, item);
  const plan = { lngE6: 0, latE6: 0, kind: 5, cell: 82, sow: false, arenaLngE6: 0, arenaLatE6: 0, team: 0 };
  for (const kind of [0, 3, 16, 255]) {
    await rejectsWith(village.buyRegionAndBuild.staticCall(item, { ...plan, kind }, { value: HARVEST }),
      village, 'InvalidVillageBuilding');
  }
  await (await village.buyRegionAndBuild(item, plan, { value: HARVEST })).wait();
  for (const kind of [0, 3, 4, 16, 255]) {
    await rejectsWith(village.buildVillage.staticCall(PLOT, 0, 70, kind), village, 'InvalidVillageBuilding');
  }
  for (let kind = 9; kind <= 15; kind++) {
    await village.buildVillage.staticCall(PLOT, 0, 70, kind);
  }
  for (const [cell, kind] of [[56, 6], [58, 7], [60, 8], [62, 2]]) {
    await ctx.provider.send('evm_increaseTime', [60]);
    await ctx.provider.send('evm_mine', []);
    await (await village.buildVillage(PLOT, 0, cell, kind)).wait();
  }
  const buildings = (await village.getVillage(PLOT)).buildings;
  assert.deepEqual(buildings.map(b => b.kind), [3n, 5n, 6n, 7n, 8n, 2n]);
  assert.ok(buildings.every(b => b.crop.readyAt === 0n));
});

test('caps issuance across the region and village and recirculates exactly the delivered variety', async t => {
  const ctx = await fixture(t);
  const { farm, village, alice, bob, diamondAddress } = ctx;
  await buyBarePlot(ctx);
  const token = await ctx.ethers.getContractAt('PepperCropToken', await ctx.view.getCropToken(0), alice);
  for (let i = 0; i < 5; i++) {
    await (await farm.plant(PLOT, 0)).wait();
    await at(ctx, (await ctx.view.getPlot(PLOT)).crop.readyAt);
    await (await farm.harvest(PLOT)).wait();
  }
  const cap = 5n * HARVEST;
  assert.equal(await token.totalSupply(), cap);
  const collect = async () => {
    const field = (await village.getVillage(PLOT)).buildings.find(b => b.cell === 70n);
    await at(ctx, field.crop.readyAt);
    await (await village.collectVillageCrops(PLOT, [[70, field.crop.readyAt, 0]], true)).wait();
  };
  await (await village.buildAndSowVillageField(PLOT, 0, 70, 0)).wait();
  await collect();
  assert.equal(await token.totalSupply(), cap);
  assert.equal((await farm.farmEconomy(alice.address)).harvests, 6n);
  await assert.rejects(farm.supplyProject.staticCall(bob.address, 0, 1));
  await (await token.approve(diamondAddress, HARVEST)).wait();
  await rejectsWith(farm.supplyProject.staticCall(ZeroAddress, 0, 1), farm, 'InvalidDelivery');
  await rejectsWith(farm.supplyProject.staticCall(bob.address, 0, 0), farm, 'InvalidDelivery');
  await (await farm.supplyProject(bob.address, 0, 1)).wait();
  assert.deepEqual(Array.from(await farm.projectSupport(bob.address, alice.address)), [1n, 1n]);
  assert.deepEqual(Array.from(await farm.projectSupport(bob.address, bob.address)), [1n, 0n]);
  assert.equal(await token.allowance(alice.address, diamondAddress), 0n);
  assert.equal(await token.balanceOf(diamondAddress), HARVEST);
  assert.equal((await farm.farmEconomy(alice.address)).returned[0], 1n);
  await collect();
  await collect();
  assert.equal(await token.totalSupply(), cap);
  assert.equal(await token.balanceOf(alice.address), cap);
  assert.equal(await token.balanceOf(diamondAddress), 0n);
  assert.equal((await farm.farmEconomy(alice.address)).returned[0], 0n);
});
