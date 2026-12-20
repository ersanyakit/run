import assert from 'node:assert/strict';
import test from 'node:test';
import { walkDelta } from '../game/walking';
import { defaultCourse } from './course';
import { RunnerPath } from './runnerPath';
import { guideGeometry } from './turnGuide';

test('chevrons follow the outside of both turns and the runner stays on the centerline', () => {
  for (const sign of [-1, 1]) {
    const path = new RunnerPath(defaultCourse);
    const origin = path.position;
    const angle = sign * Math.PI / 2;
    const strip = guideGeometry(path, angle, 0)!;
    const x = Math.cos(path.heading), y = Math.sin(path.heading);
    const v = strip.vertices;
    assert.ok(sign * (v[0] * x + v[1] * y) < -3);
    assert.ok(sign * (v[v.length - 8] * x + v[v.length - 7] * y) > 10);
    assert.equal(path.position, origin);
    for (let i = 8; i < v.length; i += 8) {
      assert.ok(v[i + 3] > v[i - 5]);
      assert.equal(v[i + 3], v[i + 7]);
      assert.ok(v[i + 2] < v[i + 6]);
      assert.ok(Math.hypot(v[i] - v[i - 8], v[i + 1] - v[i - 7]) < 1.1);
    }
  }
});

test('arrow spacing and bend stay anchored to the same world points while approaching', () => {
  const path = new RunnerPath(defaultCourse);
  const turn = Math.PI / 2;
  const first = guideGeometry(path, turn, 0)!;
  path.advance(14.27, turn);
  const next = guideGeometry(path, turn, 14.27)!;
  const delta = walkDelta(first.origin, next.origin);
  const v = first.vertices, w = next.vertices;
  for (let i = 16 * 8; i <= 42 * 8; i += 8) {
    const j = i + 29 * 8;
    assert.ok(Math.abs(v[j] - w[i] - delta.east) < .01);
    assert.ok(Math.abs(v[j + 1] - w[i + 1] + delta.north) < .01);
    assert.ok(Math.abs(v[j + 3] - w[i + 3]) < .01);
  }
});
