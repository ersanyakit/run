import assert from 'node:assert/strict';
import test from 'node:test';
import { FollowCamera, bufferDelay, compression, defaultSlideDuration, jumpDuration, jumpLift, moveLane, slideBlend, swipeAction } from './motion';

test('one swipe resolves by its dominant axis, with a dead zone for street taps', () => {
  assert.equal(swipeAction(14, -13), undefined);
  assert.equal(swipeAction(-25, -9), 'left');
  assert.equal(swipeAction(19, 7), 'right');
  assert.equal(swipeAction(12, -17), 'jump');
  assert.equal(swipeAction(-12, 21), 'slide');
});

test('lanes settle quickly without overshoot at mobile refresh rates', () => {
  for (const hz of [30, 60, 90, 120]) {
    let lane = 1;
    for (let i = 0; i < .2*hz; i++) {
      const next = moveLane(lane, 2, 1/hz);
      assert.ok(next >= lane && next <= 2);
      lane = next;
    }
    assert.ok(lane > 1.97);
    for (let i = 0; i < .35*hz; i++) lane = moveLane(lane, 0, 1/hz);
    assert.ok(lane >= 0 && lane < .02);
  }
});

test('jump anticipates, reaches its apex and lands without sinking', () => {
  assert.equal(jumpLift(-1), 0);
  assert.ok(compression(26) > 0);
  assert.equal(jumpLift(32), 0);
  assert.equal(jumpLift(376), 1);
  assert.ok(Math.abs(jumpLift(200)-jumpLift(552)) < 1e-6);
  assert.equal(jumpLift(jumpDuration), 0);
  assert.ok(compression(jumpDuration+60) > 0);
  assert.equal(compression(jumpDuration+160), 0);
});

test('slide eases in and releases at the duration set by the server', () => {
  for (const duration of [defaultSlideDuration, 640, 920]) {
    assert.equal(slideBlend(0, duration), 0);
    assert.ok(slideBlend(44, duration) > 0);
    assert.equal(slideBlend(160, duration), 1);
    assert.ok(slideBlend(duration-45, duration) < .5);
    assert.equal(slideBlend(duration, duration), 0);
  }
});

test('braking and camera follow have the same timing across frame rates', () => {
  const samples = [30, 60, 90, 120].map(hz => {
    const follow = new FollowCamera();
    let lane = 1;
    for (let i = 0; i < hz/10; i++) {
      lane = moveLane(lane, 2, 1/hz);
      follow.step(1/hz, 2, 1, 0, 0, 12);
    }
    assert.ok(lane > 1.85 && lane < 2);
    assert.ok(follow.x < 0 && follow.x > -8);
    assert.ok(follow.y > 0 && follow.y < 22);
    return [lane, follow.x, follow.y, follow.pitch];
  });
  for (const sample of samples) {
    sample.forEach((value, i) => assert.ok(Math.abs(value - samples[0][i]) < 1e-8));
  }
});

test('rapid steering reverses during flight without altering the jump clock', () => {
  let lane = moveLane(1, 0, .045);
  assert.ok(lane < 1);
  const first = lane;
  lane = moveLane(lane, 2, .04);
  assert.ok(lane > first);
  assert.ok(jumpLift(85) > 0);
  assert.ok(moveLane(lane, 1, .19) >= .999);
});

test('buffer accepts one action near recovery but filters early repeats', () => {
  assert.equal(bufferDelay(50, 0, -Infinity, 660), undefined);
  assert.equal(bufferDelay(599, 0, -Infinity, 660), undefined);
  assert.equal(bufferDelay(600, 0, -Infinity, 660), 120);
  assert.equal(bufferDelay(710, 0, -Infinity, 660), 10);
  assert.equal(bufferDelay(720, 0, -Infinity, 660), 0);
  assert.equal(bufferDelay(590, -Infinity, 0, 660), 70);
  assert.equal(bufferDelay(590, -Infinity, 0, 820), undefined);
});

test('upward swipe cancels a slide immediately, never an existing jump', () => {
  for (const ms of [0, 100, 225, 542, 660, 700]) {
    assert.equal(bufferDelay(ms, -Infinity, 0, 660, 'jump'), 0);
  }
  assert.equal(bufferDelay(225, 0, -Infinity, 660, 'jump'), undefined);
});
