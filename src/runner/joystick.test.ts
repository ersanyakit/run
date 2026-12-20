import assert from 'node:assert/strict';
import test from 'node:test';
import { stick, StickDrag } from './joystick';
import { RunSteering } from './runnerPath';

test('thumb jitter is a tap, a hold or a flick returning to zero is not', () => {
  const drag = new StickDrag(48);
  drag.sample(5, -4);
  assert.ok(drag.tapped(120));
  assert.ok(!drag.tapped(360));
  drag.sample(35, -15);
  assert.equal(drag.lane, 2);
  drag.sample(0, 0);
  assert.equal(drag.lane, 1);
  assert.ok(!drag.tapped(160));
});

test('diagonal reach, lane hysteresis and fast reversals scale with the pad', () => {
  for (const size of [106, 120, 144]) {
    const r = size * stick.travel;
    const drag = new StickDrag(r);
    drag.sample(3*r, -3*r);
    assert.ok(Math.abs(Math.hypot(drag.x, drag.y) - r) < 1e-6);
    assert.equal(drag.angle, Math.PI/4);
    assert.equal(drag.lane, 2);
    drag.sample(.21*r, 0);
    assert.equal(drag.lane, 2);
    drag.sample(-.55*r, 0);
    assert.equal(drag.lane, 0);
    drag.sample(.1*r, -r);
    assert.equal(drag.lane, 1);
    assert.ok(drag.active);
    drag.sample(.12*r, 0);
    assert.ok(!drag.active);
  }
});

test('a down action engages once and requires a deliberate pull', () => {
  const drag = new StickDrag(50);
  let count = 0;
  for (const [x,y] of [[0,18],[0,36],[17,24],[0,16],[0,50],[0,0],[0,38]]) {
    const before = drag.reversing;
    drag.sample(x,y);
    if (!before && drag.reversing) count++;
    if (y===18) assert.ok(!drag.reversing);
  }
  assert.equal(count,2);
});

test('holding at neutral blocks tilt without queuing a road turn', () => {
  const steering = new RunSteering();
  steering.touching = true;
  steering.move(-1);
  steering.cancel();
  assert.ok(steering.active);
  assert.equal(steering.direction(100), undefined);
  steering.touching = false;
  assert.ok(!steering.active);
});
