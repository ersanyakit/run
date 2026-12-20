import assert from 'node:assert/strict';
import test from 'node:test';
import { pickupStrike } from './gamelan';

test('pickup accents follow the lead including tempo changes, rests and loop wrap', () => {
  const length = 35.507708;
  const firstBar = 4 * 60 / 156;
  const next = pickupStrike(firstBar - .03, length);
  assert.ok(Math.abs(next.delay - .03) < .001);
  assert.ok(Math.abs(next.hz - 880.5) < 1);
  const finalRest = pickupStrike(length - .12, length);
  assert.equal(finalRest.hz, 0);
  const wrapped = pickupStrike(length - .02, length);
  assert.ok(Math.abs(wrapped.delay - .02) < .001);
  assert.ok(Math.abs(wrapped.hz - 770.07) < .01);
  for (let t = 0; t < length * 2; t += .01) {
    const { delay } = pickupStrike(t, length);
    assert.ok(delay >= .011 && delay < .122);
  }
});
