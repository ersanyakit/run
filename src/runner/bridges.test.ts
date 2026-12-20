import assert from 'node:assert/strict';
import test from 'node:test';
import { bridges, bridgeCourse, type Bridge, type Room } from './bridges';
import { RunnerPath } from './runnerPath';
import { pointAlong } from './course';
import { distance } from '../game/streets';

test('every bridge has an uninterrupted 400 m race lane', () => {
  for (const track of Object.keys(bridges) as Bridge[]) {
    const course = bridgeCourse({ track, code: 'test' } as Room);
    const path = new RunnerPath(course);
    assert.ok(course.lengthMM >= 400000 && course.lengthMM <= 1500000, track);
    assert.ok(path.advance(400) > 399.99, track);
    assert.ok(distance(pointAlong(course,400000).point, path.position) < .1, track);
  }
});
