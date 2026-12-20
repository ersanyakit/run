import assert from 'node:assert/strict';
import test from 'node:test';
import { hudCount, hudDistance, totalDistance } from './distance';

test('compact counters leave leaderboard precision intact', () => {
  assert.equal(hudDistance(98123000),'98,123 m');
  assert.equal(hudDistance(123456000),'123 km');
  assert.equal(hudCount(123456),'123K');
  assert.equal(totalDistance(123456000),'123.456 km');
});

test('leaderboard displays completed metres across runs, switching units at one kilometre', () => {
  assert.equal(totalDistance(0), '0 m');
  assert.equal(totalDistance(200700 + 300700), '501 m');
  assert.equal(totalDistance(999999), '999 m');
  assert.equal(totalDistance(1000000), '1 km');
  assert.equal(totalDistance(400300 + 400300 + 200600), '1.001 km');
  assert.equal(totalDistance(38120700), '38.12 km');
});
