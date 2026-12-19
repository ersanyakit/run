import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getLandPriceUnits, regionPriceWei } from './landPricing';
import { collectionProgress, cropProgress, timeLeft } from './production';
import { PepperVariety } from './peppers';

test('prices paid regions in integer wei and rounds each boundary before a batch sum', () => {
  const micro = 10n ** 12n;
  assert.equal(regionPriceWei(1n), micro);
  assert.equal(regionPriceWei(148_940_000n), 10n ** 18n);
  assert.equal(regionPriceWei(148_940_001n), 10n ** 18n + micro);
  assert.equal(regionPriceWei(5_455_280_608n), 36_627_371n * micro);
  assert.equal(regionPriceWei(148_940_000_000_000n), 1_000_000n * 10n ** 18n);
  assert.equal(regionPriceWei(1n) + regionPriceWei(1n), 2n * micro);
  assert.throws(() => regionPriceWei(-1n), RangeError);
  assert.throws(() => regionPriceWei(2n ** 64n), RangeError);
  for (const area of [1, 149, 148940001, 5455280608, 1_124_875_870_162, 148_940_000_000_000]) {
    assert.equal(regionPriceWei(BigInt(area)), BigInt(getLandPriceUnits(area, undefined, 'region')) * micro);
  }
});

test('growth uses construction and planting times and never rounds into an early harvest', () => {
  const field = { constructionReadyAt: 70, plantedAt: 100, readyAt: 86500 };
  assert.equal(cropProgress(field, 69).phase, 'building');
  assert.equal(cropProgress(field, 70).phase, 'waiting');
  assert.equal(cropProgress({ ...field, readyAt: 0 }, 80).phase, 'empty');
  assert.equal(cropProgress(field, 100).percent, 0);
  assert.equal(cropProgress(field, 43300).percent, 50);
  assert.deepEqual(cropProgress(field, 86499), { phase: 'growing', percent: 99, remaining: 1 });
  assert.deepEqual(cropProgress(field, 86500), { phase: 'ready', percent: 100, remaining: 0 });
  assert.equal(cropProgress(field, 10 ** 10).phase, 'ready');
  assert.equal(timeLeft(86400), '24 sa 0 dk');
  assert.equal(timeLeft(.1), '1 sn');
});

test('permanent collection counts unique crop IDs, even when the wallet balance changes', () => {
  assert.equal(collectionProgress(0).target, 3);
  assert.deepEqual(collectionProgress(2049).earned, [PepperVariety.Kapia, PepperVariety.Purple]);
  assert.equal(collectionProgress(7).target, 6);
  assert.equal(collectionProgress(63).target, 12);
  assert.equal(collectionProgress(4095).rank, 'Hasat ustası');
  assert.equal(collectionProgress(4095).target, undefined);
});
