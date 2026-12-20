import assert from 'node:assert/strict';
import test from 'node:test';
import { Streets } from '../game/streets';
import { grove, type Plant } from './forest';
import { foliage } from './forestMeshes';

const origin = {lng:0,lat:0};
const streets = new Streets(origin, [
  [[0,-.002],[0,.002]], [[-.002,0],[.002,0]],
]);
test('jungle keeps the crossroads and the water clear in both orientations', () => {
  for (const wide of [false,true]) {
    const plants = grove(origin,origin,0,streets,[[[[0,0],[0,.002],[.002,.002],[.002,0],[0,0]]]],wide);
    for (const points of Object.values(plants)) {
      assert.ok(points.length>0);
      assert.equal(points.length%7,0);
      for (let i=0;i<points.length;i+=7) {
        const x=points[i], y=points[i+1];
        assert.ok(Math.min(Math.abs(x),Math.abs(y))>=4.25);
        assert.ok(x<=0 || y>=0);
      }
    }
  }
});
test('moving the window preserves nearby trees, their tint and orientation', () => {
  const before=grove(origin,origin,0,streets,[],false);
  const after=grove(origin,{lng:0,lat:.00005},0,streets,[],true);
  for (const kind of Object.keys(before) as Plant[]) {
    const trees=before[kind], next=after[kind];
    for (let i=0;i<trees.length;i+=7) {
      if (Math.hypot(trees[i],trees[i+1])>20 || trees[i+1]>0) continue;
      const k=next.indexOf(trees[i]);
      assert.deepEqual(trees.slice(i,i+7),next.slice(k,k+7));
    }
    const mesh=foliage(kind);
    assert.ok(mesh.length>0 && mesh.length%27===0 && mesh.every(Number.isFinite));
  }
});
