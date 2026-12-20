import pursuit from './hunters/pursuit.webp';
import bear from './hunters/bear.webp';
import dinosaur from './hunters/dinosaur.webp';
import lion from './hunters/lion.webp';
import wolf from './hunters/wolf.webp';
import reaper from './hunters/reaper.webp';
import { FirePack } from './FirePack';
import type { Hunter } from './api';
import { flankOffset, hunterPack, type Chase } from './chase';

const sheets = { bear, dinosaur, lion, wolf, reaper };
export const isFireHunter = (kind?: Hunter): kind is 'dragon' | 'snake' => kind === 'dragon' || kind === 'snake';


const rows = { wolf:0, bear:1, lion:2, dinosaur:3 };
const cadence = { wolf:2.13, bear:1.64, lion:1.96, dinosaur:1.52, reaper:.81, dragon:1.18, snake:1.34 };

class HunterSprite {
  readonly root = document.createElement('div');
  private figure = document.createElement('span');
  private shadow = document.createElement('i');
  private dust = document.createElement('b');
  private lastFrame = -1;
  private sideView = false;

  constructor(readonly kind:Hunter) {
    this.root.className = 'hunter-shadow';
    this.root.dataset.kind = kind;
    this.root.setAttribute('aria-hidden','true');
    this.root.append(this.shadow,this.dust,this.figure);
  }

  draw(x:number, gap:number, size:number, elapsed:number, reduced:boolean, attack=0, time=-1) {
    const {kind} = this;
    const phase = (elapsed*cadence[kind])%1;
    const step = (phase*2)%1;
    const ghost = kind==='reaper';
    if (isFireHunter(kind)) return;
    const frame = ghost && time>=0
      ? (time<.14 ? 3 : time<.29 ? 4 : time<.42 ? 5 : time<.66 ? 6 : 7)
      : time>=.21 && time<.54 ? 0 : Math.floor(phase*8);
    // Show the three-quarter lunge only during the leader's bite.
    const sideView = ghost || attack>.28;
    if (this.lastFrame!==frame || this.sideView!==sideView) {
      if (this.lastFrame<0 || this.sideView!==sideView) {
        this.figure.style.backgroundImage = 'url("' + (sideView ? sheets[kind] : pursuit) + '")';
        this.figure.style.backgroundSize = sideView ? '400% 200%' : '400% 400%';
        this.sideView=sideView;
      }
      const column = frame % 4 * 100/3;
      const row = sideView ? (frame>=4 ? 100 : 0) :
        rows[kind as keyof typeof rows]*100/3;
      this.figure.style.backgroundPosition = column+'% '+row+'%';
      this.lastFrame=frame;
    }
    const lift = reduced ? 0 : ghost ? 9+6*Math.sin(phase*2*Math.PI) :
      (1-attack)*(5-5*Math.cos((step-.27)*Math.PI*2));
    const hand = phase<.5 ? 1 : -1;
    const flip = sideView ? (ghost || x<0 ? 1 : -1) : hand;
    this.figure.style.transform='translateY('+(-lift)+'px) scaleX('+flip+')';
    this.shadow.style.opacity=String(.89-.032*lift);
    if (!reduced && !ghost) {
      const age=(step+.74)%1;
      this.dust.style.opacity=String(.46*(1-age)**2);
      this.dust.style.transform='translate3d('+(-hand*(17+age*15))+'px,'+(-17*age)+'px,0) scale('+(.6+age)+')';
    }
    this.root.style.transform='translate3d('+x+'px,'+gap+'px,0) scale('+size/200+')';
  }
}

// The two flanks frame the runner. Their feet recede towards the road's
// vanishing point, leaving space for the leader to close the last gap.
export class HunterPack {
  readonly root = document.createElement('div');
  private sprites: HunterSprite[] = [];
  private fire?: FirePack;
  private kind?: Hunter;
  private count=0;
  private run = '';
  private elapsed = 0;

  draw(chase: Chase, run: string, dt: number, width: number, screenX: number, room: number, speed:number, reduced:boolean, heat:number) {
    if (!chase.kind) return;
    if (this.run !== run || this.kind !== chase.kind) {
      this.run = run;
      this.kind=chase.kind;
      const pack=hunterPack(run,chase.kind);
      this.count=pack.length;
      this.sprites=isFireHunter(chase.kind) ? [] : pack.map(kind=>new HunterSprite(kind));
      this.fire=isFireHunter(chase.kind) ? new FirePack() : undefined;
      this.root.replaceChildren(...(this.fire ? [this.fire.canvas] : this.sprites.map(s=>s.root).reverse()));
    }
    this.elapsed += dt*(.69+Math.min(16,speed)*.029);
    const count = this.count;
    if(this.fire) return this.fire.draw(chase,count,this.elapsed,width,screenX,room,reduced,heat);
    const spread = Math.min(width*.99,room*1.98,665);
    const mid = width/2 - screenX;
    const drift = Math.max(-.073*spread,Math.min(.073*spread,-mid*.27));
    const depth = Math.max(50,Math.min(room-12,325));
    const threat = Math.min(1,Math.max(0,1-chase.gap/Math.min(269,room*.89)));
    for (let i=1;i<count;i++) {
      const rear=i>=5;
      const scale=rear ? .31 : i>=3 ? .42 : .52;
      const size=Math.min(depth*scale,spread*scale*.65);
      const sway=reduced ? 0 : Math.sin(this.elapsed*2.3+i*37)*size*.034;
      const x=mid+spread*flankOffset(i,count)+drift*(rear ? .18 : .45)+sway;
      const row=rear ? .335 : i>=3 ? .604 : .726;
      const gap=depth*(row-(rear ? .04 : .095)*threat)+(reduced ? 0 : Math.sin(this.elapsed*2+i)*size*.041);
      this.sprites[i].draw(x,gap,size,this.elapsed*(.968+.019*i)+i*.371,reduced);
    }
    const base = Math.min(235,depth*.715,spread*.46);
    const attack = chase.attack;
    const size = base+(Math.min(276,width*.65,room*1.42)-base)*attack;
    // Bring the muzzle to the runner's chest. Mirror on the right lane
    // so the leader has room to lunge even on narrow phones.
    const ghost = chase.kind==='reaper';
    const jaw = ghost ? 0 : chase.side*size*.41;
    // Frame zero's jaw centre is measured from the sprite's ground anchor.
    const mouthHeight = {lion:.685,wolf:.70,dinosaur:.74,bear:.73,reaper:.58,dragon:.55,snake:.55};
    const contact = size*mouthHeight[chase.kind]-58;
    const recoil = chase.swallowed*Math.sin(Math.max(0,chase.catchTime-.33)*31)*size*.042;
    const x = (mid+drift)*(1-attack)+jaw*attack;
    const gap = depth*(.968-.19*threat)*(1-attack)+contact*attack+recoil*Number(chase.catchTime>.49);
    this.sprites[0].draw(x,gap,size,this.elapsed,reduced,attack,chase.catchTime);
  }
}
