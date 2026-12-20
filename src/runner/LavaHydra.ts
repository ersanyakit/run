import { skull } from './FirePack';
import atlas from './hunters/hydra.webp';
import { hydraTrail, sceneLengthMM } from './scenes';
import type { FirePoint } from './FireBreath';
import type { Chase } from './chase';

const clamp = (n:number) => Math.min(1,Math.max(0,n));
const smooth = (n:number) => clamp(n)**2*(3-2*clamp(n));
const heads = [
  [62,145,85,.16], [191,104,88,.77], [111,61,115,.0],
  [202,183,85,.56], [105,209,84,.36],
];

// Advance the encounter by distance. Only the head strike uses the catch clock.
export class LavaHydra {
  private image = new Image();
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d');
  private brood = document.createElement('canvas');
  private background = this.brood.getContext('2d');
  private last = -Infinity;
  private followX?: number;
  presence = 0;
  mouth?: FirePoint;

  constructor(parent:HTMLElement) {
    this.image.src=atlas;
    this.canvas.width=660;
    this.canvas.height=800;
    this.canvas.hidden=true;
    this.canvas.className='lava-hydra';
    this.canvas.setAttribute('aria-hidden','true');
    this.brood.hidden=true;
    this.brood.className='lava-hydra';
    this.brood.setAttribute('aria-hidden','true');
    parent.before(this.brood,this.canvas);
  }

  hide() { this.brood.hidden=true; this.canvas.hidden=true; this.presence=0; this.followX=undefined; this.mouth=undefined; }
  dispose() { this.brood.remove(); this.canvas.remove(); }

  draw(mm:number, now:number, width:number, height:number, reduced:boolean,
    runnerX:number, runnerY:number, chase:Chase, leading:boolean, breath:number) {
    const metres=(mm%sceneLengthMM)/1000;
    const pass=Math.floor(metres/240);
    const t=(metres%240)/100;
    const ctx=this.ctx;
    const attack=leading ? chase.attack : 0;
    const trail = smooth(hydraTrail(mm));
    if ((t>=1 && !trail && !attack && !breath) || !ctx || !this.image.naturalWidth) { this.hide(); return; }
    const dt=(now-this.last)/1000;
    if (!attack && !breath && dt<.032) return;
    this.last=now;
    const side = (pass+Math.floor(pass/2))%2 ? -1 : 1;
    const rise = smooth(t/.17);
    const depart = smooth((t-.76)/.24);
    const follow = reduced ? Number(leading) : Math.max(trail,attack*.48);
    this.presence = smooth((follow-.31)/.23);
    const mix = (a:number,b:number) => a+(b-a)*follow;
    const room = height-runnerY;
    const roadSize = Math.min(width*.53,height*.39,360)*(reduced ? 1 : .78+.32*t);
    const threat = clamp(1-chase.gap/Math.min(269,room*.89));
    const size = Math.min(room*.84,width*.65,315)*(1+.11*threat+.23*attack);
    const w = mix(roadSize,size);
    this.canvas.hidden=false;
    this.canvas.style.width=w+'px';
    const offset = reduced ? 0 : roadSize*(.035+.78*depart);
    const roadside = side>0 ? -offset : width-roadSize+offset;
    const sway = reduced ? 0 : Math.sin(metres*.28)*size*.047;
    // The coils trail a lane change while the leading head tracks the player.
    const target = Math.min(width-size*.34,Math.max(size*.34,runnerX-side*size*.075));
    this.followX = reduced || this.followX===undefined ? target :
      this.followX+(target-this.followX)*(1-Math.exp(-dt*6));
    const behind = this.followX+sway-size*(side>0 ? .39 : .61)-side*size*.19*attack;
    // Swing wide around the runner before turning onto the road.
    const turn = t<1 ? Math.sin(follow*Math.PI) : 0;
    const x = mix(roadside,behind)-side*turn*size*.32;
    const stride = reduced ? 0 : Math.cos(metres*.53)*size*.022;
    const bottom = runnerY+Math.min(room*.95,size*1.15)-size*(.24*threat+.03*attack)+stride;
    const retreat = t>1.9 ? (1-follow)*size*.76 : 0;
    const y = mix(height*(reduced ? .55 : .46+.18*Math.min(t,1)**2)-roadSize*400/330,bottom-size*361/330)+retreat+turn*size*.16;
    this.canvas.style.transform='translate3d('+x+'px,'+y+'px,0) scaleX('+side+')';
    this.canvas.style.opacity=String(rise*Math.max(1-depart,follow));
    const aimX = ((side>0 ? runnerX-x : x+w-runnerX)/w)*330;
    const aimY = (runnerY-58-y)*330/w;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,330,400);
    ctx.fillStyle='#140713aa';
    ctx.beginPath();
    ctx.ellipse(117,361,113,20,0,0,Math.PI*2);
    ctx.fill();
    const time = reduced ? 0 : metres*.099;
    const baseX=157+follow*Math.sin(time*3)*14, baseY=263;
    const tracking = clamp((aimX-120)/120)*32;
    for (const [hx,hy,size,delay] of heads) {
      const wave = time*2.15+delay*8;
      const beat = (t+delay)%1;
      const central = delay === 0;
      const strike = central ? attack*.17 : 0;
      const fire = central && leading ? Math.max(breath, attack*.6) :
        reduced ? 0 : smooth((beat-.28)/.06)*(1-smooth((beat-.42)/.075))*(1-attack);
      const reach = (hx + Math.sin(wave)*(10+follow*7) + fire*10+tracking*follow)*(1-strike)+(aimX-size*.31)*strike;
      const idleY = baseY+(hy-baseY)*(reduced ? 1 : rise)+Math.sin(wave*1.4)*7+follow*(11+40*attack);
      const top = idleY*(1-strike)+Math.max(size*.45,aimY-size*.07)*strike;
      const endX=reach-size*.17, endY=top+size*.31;
      // Draw the overlapping plates from the shoulder towards each skull.
      for(let j=0;j<=14;j++) {
        const u=j/14, curve=Math.sin(Math.PI*u);
        const radius=28-13*u;
        const px=baseX+(endX-baseX)*u+curve*(23*Math.sin(wave*.6+u*3)-19);
        const py=baseY+(endY-baseY)*u;
        ctx.drawImage(this.image,18,695,431,467,px-radius,py-radius,2*radius,2*radius);
      }
      const tilt = Math.cos(wave)*.10-fire*.32-follow*.22*(1-strike);
      const jaw = skull(ctx,false,reach,top,size,tilt,fire);
      if (central) {
        const fraction = jaw.x / 330;
        this.mouth = { x: x + w*(side > 0 ? fraction : 1-fraction), y: y + w*jaw.y/330 };
      }
    }
    ctx.drawImage(this.image,454,670,797,545,follow*(6+5*Math.sin(time*3)),219,225,154);
    // Reuse the animated five-headed leader at lower resolution behind it.
    // Only the leader casts fire and interacts with the runner.
    const bg=this.background;
    this.brood.hidden=this.presence===0;
    if(bg && !this.brood.hidden) {
      const span=Math.min(width,room*2.1,720);
      const depth=Math.min(room,340);
      const resolution=Math.min(2,900/span);
      const bw=Math.ceil(span*resolution), bh=Math.ceil(depth*resolution);
      if(this.brood.width!==bw || this.brood.height!==bh) {
        this.brood.width=bw;
        this.brood.height=bh;
        this.brood.style.width=span+'px';
      }
      this.brood.style.transform='translate3d('+((width-span)/2)+'px,'+runnerY+'px,0)';
      this.brood.style.opacity=String(this.presence);
      bg.setTransform(resolution,0,0,resolution,0,0);
      bg.clearRect(0,0,span,depth);
      for(let i=0;i<6;i++) {
        const far=i<4;
        const direction=i%2 ? -1 : 1;
        const scale=Math.min(span*.27,depth*.34)*(far ? 1 : 1.48);
        const bob=reduced ? 0 : Math.sin(time*2+i*3.7)*.025;
        bg.save();
        bg.globalAlpha=far ? .86 : 1;
        bg.translate(span*(.5-direction*(far ? i<2 ? .385 : .135 : .31)),depth*((far ? .06 : .32)+bob));
        bg.scale(direction,1);
        bg.drawImage(this.canvas,-scale*.41,0,scale,scale*400/330);
        bg.restore();
      }
    }
    if (reduced) return;
    ctx.fillStyle='#ffda73';
    for(let i=0;i<32;i++){
      const age = (time*.45+i*.619)%1;
      ctx.globalAlpha = Math.sin(age*Math.PI);
      ctx.fillRect(120+113*Math.sin(i*8)+age*27,359-age*310,2,3);
    }
    ctx.globalAlpha=1;
  }
}
