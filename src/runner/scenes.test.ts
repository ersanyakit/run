import assert from 'node:assert/strict';
import test from 'node:test';
import { fireBreath } from './FireBreath';
import { hydraTrail, newSceneCycle, sceneAt, sceneLengthMM } from './scenes';
import { foliage } from './forestMeshes';

test('five alternating dragon pursuits end before the next scene', () => {
  for (let i=0;i<5;i++) {
    const start=i*480_000;
    assert.equal(hydraTrail(start+40_000),0);
    assert.equal(hydraTrail(start+62_000),.5);
    assert.equal(hydraTrail(start+100_000),1);
    assert.equal(hydraTrail(start+202_000),.5);
    assert.equal(hydraTrail(start+215_000),0);
    assert.equal(hydraTrail(start+340_000),0);
    assert.equal(hydraTrail(2*sceneLengthMM+start+100_000),1);
  }
  assert.equal(hydraTrail(sceneLengthMM-1),0);
});

test('scene boundaries, resume, loop and duel isolation', () => {
  const cycle = ['forest','desert','inferno','heaven','snow'];
  for (const [index,name] of cycle.entries()) {
    const mm = index*2500000;
    assert.equal(sceneAt(mm),name);
    assert.equal(sceneAt(mm+2499999),name);
    assert.equal(sceneAt(mm+cycle.length*2500000),name);
    assert.equal(sceneAt(mm,true),'forest');
    for(const kind of ['kapok','palm','banana','flower','fern'] as const) {
      const mesh=foliage(kind,sceneAt(mm));
      assert.ok(mesh.length>0 && mesh.length%27===0 && mesh.every(Number.isFinite));
    }
  }
});

test('solo entries rotate across reloads and skip the scene last played', () => {
  const starts = Array.from({length:5}, () => newSceneCycle('first-player').opening);
  assert.equal(new Set(starts).size,5);
  for(let i=0;i<30;i++) {
    const cycle = newSceneCycle('second-player');
    const after = sceneAt(2500000,false,cycle.opening);
    assert.equal(sceneAt(2499999,false,cycle.opening),cycle.opening);
    assert.equal(sceneAt(2500000,true,cycle.opening),'forest');
    assert.notEqual(after,cycle.opening);
    cycle.remember(after);
    const next = newSceneCycle('second-player');
    assert.notEqual(next.opening,cycle.opening);
    assert.notEqual(next.opening,after);
  }
});

test('warning breath aims across the road and a confirmed fire attack reaches its target', () => {
  assert.equal(fireBreath(0, -1, false).strength, 0);
  assert.equal(fireBreath(17_000, -1, false).reach, 1);
  assert.equal(fireBreath(17_000, -1, false).hit, false);
  assert.equal(fireBreath(17_000, .11, false).hit, false);
  for (const reduced of [false, true]) {
    const lethal = fireBreath(30_000, .5, reduced);
    assert.equal(lethal.reach, 1);
    assert.equal(lethal.hit, true);
    assert.ok(lethal.strength > .9);
    assert.ok(fireBreath(30_000, 1.09, reduced).strength < .01);
  }
});
