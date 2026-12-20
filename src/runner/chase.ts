import type { Hunter, RunState } from './api';

const smooth = (n: number) => {
  const t = Math.max(0, Math.min(1, n));
  return t*t*(3-2*t);
};

export class Chase {
  kind?: Hunter;
  side = 1;
  gap = 175;
  attack = 0;
  swallowed = 0;
  surprise = 0;
  catchTime = -1;
  catchAge = -1;
  private age = 10;
  private pressure = 0;
  private hit = -1;

  step(info: RunState, dt: number, width: number, screenX: number, remainingHeight: number, reduced: boolean) {
    if (!info.hunter || info.duel) return;
    this.kind = info.hunter;
    if (this.hit !== info.hits) {
      this.side = screenX>width*.55 ? -1 : 1;
      this.age = info.caughtMS ? (1100-info.caughtMS)/1000 : 10;
      this.hit = info.hits;
    }
    const t = this.age;
    this.age += dt;
    this.catchAge = t>=0 && t<1.1 ? t : -1;
    this.catchTime = reduced ? -1 : this.catchAge;
    this.pressure += ((info.chaseMM ?? 0)/100000-this.pressure)*(1-Math.exp(-dt*7));
    this.attack = smooth(t/.32)*(1-smooth((t-.56)/.53));
    this.swallowed = smooth((t-.24)/.15)*(1-smooth((t-.62)/.31));
    this.surprise = Math.max(this.attack, smooth(info.stumbleMS/800));
    const space = Math.min(269,remainingHeight*.89);
    const size = Math.min(232,space*.83,width*.50);
    const near = size*.92;
    this.gap = (space - (space-near)*this.pressure)*(1-this.attack) + (size*.56)*this.attack;
    if (reduced) {
      this.attack = 0;
      this.gap = Math.max(this.gap, near);
      this.swallowed = 0;
      this.surprise *= .4;
    }
  }
}

// The server-generated run ID supplies a stable formation on resume.
export function hunterPack(run: string, leader: Hunter) {
  let roll = 17;
  for (let i=0; i<run.length; i++) roll = (Math.imul(roll,31)+run.charCodeAt(i)) >>> 0;
  const count=9+roll%3;
  return Array<Hunter>(count).fill(leader);
}

// Coordinates relative to the chase area. Keep a gap at the vanishing point
// and stagger the flanks so heads stay visible above the nearer shoulders.
export function flankOffset(i:number,count:number) {
  if(i<=4) return (i%2 ? -1 : 1)*(i<=2 ? .345 : .16);
  return .82*((i-5)/(count-6)-.5);
}
