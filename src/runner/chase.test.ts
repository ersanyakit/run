import assert from 'node:assert/strict';
import test from 'node:test';
import { Chase, hunterPack, flankOffset } from './chase';
import type { RunState } from './api';

test('a near miss closes the gap, then the hunter bites once and releases the runner', () => {
  for (const fps of [30,60,120]) {
    const chase = new Chase();
    const info = {hunter:'wolf',speedMM:11000,hits:0,stumbleMS:0} as RunState;
    const step = () => chase.step(info,1/fps,390,195,285,false);
    step();
    const gap = chase.gap;
    info.hits++;
    info.chaseMM=92000;
    for (let i=0;i<fps;i++) step();
    assert.ok(chase.gap<gap-40);
    info.hits++;
    info.chaseMM=0;
    info.caughtMS=1020;
    let swallowed=0;
    for (let i=0;i<fps*2;i++) {
      step();
      if (chase.swallowed>.98) swallowed++;
    }
    assert.ok(swallowed/fps>.18 && swallowed/fps<.32);
    assert.ok(chase.gap>gap-1 && !chase.swallowed && !chase.attack);
  }
});

test('a run resumes the same nine to eleven pursuers of one species', () => {
  const counts = new Set<number>();
  for (const leader of ['lion','reaper','bear','dinosaur','wolf','snake','dragon'] as const) {
    for (let i=0;i<40;i++) {
      const id = 'run'+i;
      const pack = hunterPack(id,leader);
      counts.add(pack.length);
      assert.equal(pack[0],leader);
      assert.ok(pack.every(kind=>kind===leader));
      assert.deepEqual(pack,hunterPack(id,leader));
    }
  }
  assert.deepEqual([...counts].sort((a,b)=>a-b),[9,10,11]);
});

test('capture only runs once per catch and respects reduced motion', () => {
  for (const kind of ['lion','reaper','bear','dinosaur','wolf','snake','dragon'] as const) {
    const chase=new Chase();
    const info={hunter:kind,hits:1,stumbleMS:860,caughtMS:860} as RunState;
    chase.step(info,.02,390,270,240,false);
    assert.equal(chase.catchTime,.24);
    assert.equal(chase.side,-1);
    for(let i=0;i<60;i++) chase.step(info,.02,390,120,240,false);
    assert.equal(chase.catchTime,-1);
    assert.equal(chase.swallowed,0);
    info.hits++;
    chase.step(info,.02,390,120,240,true);
    assert.equal(chase.catchTime,-1);
    assert.equal(chase.attack,0);
    assert.equal(chase.swallowed,0);
  }
});

test('the rear rank fills both edges with distinct, evenly spaced positions', () => {
  for (const count of [9,10,11]) {
    const offsets=Array.from({length:count-5},(_,j)=>flankOffset(j+5,count));
    assert.equal(offsets[0],-.41);
    assert.equal(offsets.at(-1),.41);
    for(let j=1;j<offsets.length;j++) assert.ok(offsets[j]-offsets[j-1]>.15);
  }
});
