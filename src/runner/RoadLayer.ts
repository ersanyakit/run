import type { Drop, Obstacle, RunState } from './api';
import { getFruitBadge } from '../game/cropArt';
import { PEPPERS } from '../game/peppers';
import { smooth } from './motion';

export type Ground = { x: number; y: number; spacing: number };
export type Projection = (distance: number) => Ground;
const badge = { regular:'', rare:'◆', gold:'★', magnet:'M', double:'2×', bonus:'+' };

function pepperNode() {
  const el = document.createElement('div');
  el.className = 'road-token';
  el.append(document.createElement('img'), document.createElement('b'));
  return el;
}

function gateNode() {
  const el = document.createElement('div');
  el.className = 'road-gate';
  for (let i=0;i<3;i++) el.append(document.createElement('i'));
  return el;
}

// Recycle a bounded set of screen-space objects. Projecting directly avoids
// individual map move listeners and marker layout on every camera update.
class Pool {
  private readonly nodes: HTMLElement[] = [];
  private used = 0;
  constructor(private layer: HTMLElement, private create: () => HTMLElement) {}
  next() {
    let node = this.nodes[this.used++];
    if (!node) {
      node = this.create();
      this.nodes.push(node);
      this.layer.append(node);
    }
    if (node.hidden) node.hidden = false;
    return node;
  }
  end() {
    for (let i=this.used;i<this.nodes.length;i++) {
      if (!this.nodes[i].hidden) this.nodes[i].hidden = true;
    }
    this.used = 0;
  }
}

export class RoadLayer {
  private fruit: Pool;
  private gates: Pool;
  constructor(private layer: HTMLElement, private reduced: boolean) {
    this.fruit = new Pool(layer,pepperNode);
    this.gates = new Pool(layer,gateNode);
  }

  draw(state: RunState, mm: number, project: Projection, runner: Ground, lift: number, airborne: boolean) {
    const gates = state.obstacles;
    let i=0, j=0;
    // The street forecast advances only forwards. Merge both sorted lists.
    while (i<state.drops.length || j<(gates?.length ?? 0)) {
      const d = state.drops[i], gate = gates?.[j];
      const nextGate = gate && (!d || gate.at < d.at);
      const gap = (nextGate ? gate.at : d.at) - mm;
      if (gap > 48000) break;
      if (nextGate) j++; else i++;
      if (gap < -350) continue;
      const ground = project(Math.max(0,gap)/1000);
      const scale = Math.min(1.15, Math.max(.29, ground.spacing / runner.spacing));
      if (nextGate) this.gate(gate,ground,scale,gap);
      else this.pepper(d,state,ground,runner,scale,gap,lift,airborne);
    }
    this.fruit.end();
    this.gates.end();
  }

  private gate(gate: Obstacle, ground: Ground, scale: number, gap: number) {
    const el = this.gates.next();
    if (el.dataset.kind!==gate.kind || el.dataset.mask!==String(gate.mask)) {
      el.dataset.kind=gate.kind;
      el.dataset.mask=String(gate.mask);
      el.setAttribute('aria-label','Chiliz ' + gate.kind);
      for (let i=0;i<3;i++) {
        const part = el.children[i] as HTMLElement;
        part.hidden = !(gate.mask & (1<<i));
        part.textContent = gate.kind === 'dodge' ? '×' : i === 1 ? 'Chiliz' : gate.kind === 'jump' ? '⌃' : '⌄';
      }
    }
    // The open space below a bar is lower than a standing runner.
    const width = Math.max(ground.spacing*3.1,72*scale);
    el.style.width=width/scale+'px';
    el.style.transform=`translate3d(${ground.x}px,${ground.y}px,0) scale(${scale}) translate(-50%,-100%)`;
    // Keep the next sign readable beneath the avatar and flying pickups.
    el.style.zIndex = gap<1800 && gate.kind==='slide' ? '60'
      : gap<24000 ? '50' : String(49-Math.floor(gap/1000));
  }

  private pepper(d: Drop, state: RunState, point: Ground, runner: Ground, scale: number, gap: number, lift: number, airborne: boolean) {
    const el = this.fruit.next();
    const kind = d.kind ?? 'regular';
    if (el.dataset.variety!==d.variety || el.dataset.kind!==kind) {
      el.dataset.kind=kind;
      el.dataset.variety=d.variety;
      const img = el.firstElementChild as HTMLImageElement;
      img.src = getFruitBadge(d.variety) ?? '';
      img.alt = PEPPERS[d.variety].name + ' · ' + kind;
      el.lastElementChild!.textContent=badge[kind];
    }
    const reach = this.reduced ? 2200 : state.magnetMS>0 ? 12500 : 6200;
    const within = state.magnetMS>0 || airborne || Math.abs(state.lane-d.lane)*900 <= state.radius;
    const pull = within ? smooth((reach-gap)/(reach-400)) : 0;
    const arc = this.reduced ? 0 : Math.sin(pull*Math.PI);
    const x = point.x+(d.lane-1)*point.spacing;
    const y = point.y-(25+(d.lift??0))*scale;
    const tx = x+(runner.x-x)*pull;
    const ty = y+(runner.y-65-lift-y)*pull-arc*38;
    const size = scale*(1+.09*arc-.68*pull**3);
    el.style.transform=`translate3d(${tx}px,${ty}px,0) scale(${size}) rotate(${arc*30}deg)`;
    el.style.zIndex = pull>.03 ? '61' : String(49-Math.floor(gap/1000));
    const pulling = String(pull > 0);
    if (el.dataset.pulling !== pulling) el.dataset.pulling = pulling;
  }

  clear() { this.layer.replaceChildren(); }
}

// A map-independent, low-cost projection for missing tiles or WebGL.
export function flatProjection(width: number, height: number, distance: number): Ground {
  const scale=1/(1+distance/11);
  return {x:width*.5,y:height*(.305+.355*scale),spacing:Math.min(67,width*.16)*scale};
}
