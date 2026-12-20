import atlas from './hunters/hydra.webp';
import { hydraTrail, sceneLengthMM } from './scenes';
import type { Chase } from './chase';

const clamp = (n:number) => Math.min(1,Math.max(0,n));
const smooth = (n:number) => clamp(n)**2*(3-2*clamp(n));
const heads = [
  [62,145,66,.16], [176,93,77,.77], [111,61,82,.0],
  [197,178,69,.56], [105,209,73,.36],
];

// Advance the encounter by distance. Only the head strike uses the catch clock.
export class LavaHydra {
  private image = new Image();
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d');
  private last = -Infinity;
  private followX?: number;
  presence = 0;

  constructor(parent:HTMLElement) {
    this.image.src=atlas;
    this.canvas.width=660;
    this.canvas.height=800;
    this.canvas.hidden=true;
    this.canvas.className='lava-hydra';
    this.canvas.setAttribute('aria-hidden','true');
    parent.before(this.canvas);
  }

  hide() { this.canvas.hidden=true; this.presence=0; this.followX=undefined; }
  dispose() { this.canvas.remove(); }

  draw(mm:number, now:number, width:number, height:number, reduced:boolean,
    runnerX:number, runnerY:number, chase:Chase, leading:boolean) {
    const metres=(mm%sceneLengthMM)/1000;
    const pass=Math.floor(metres/240);
    const t=(metres%240)/100;
    const ctx=this.ctx;
    const attack=leading ? chase.attack : 0;
    const trail = smooth(hydraTrail(mm));
    if ((t>=1 && !trail && !attack) || !ctx || !this.image.naturalWidth) { this.hide(); return; }
    const dt=(now-this.last)/1000;
    if (!attack && dt<.032) return;
    this.last=now;
    const side = (pass+Math.floor(pass/2))%2 ? -1 : 1;
    const rise = smooth(t/.17);
    const depart = smooth((t-.76)/.24);
    const follow = reduced ? Number(leading) : Math.max(trail,attack);
    this.presence = follow;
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
    const behind = this.followX+sway-size*(side>0 ? .39 : .61);
    // Swing wide around the runner before turning onto the road.
    const turn = t<1 ? Math.sin(follow*Math.PI) : 0;
    const x = mix(roadside,behind)-side*turn*size*.32;
    const stride = reduced ? 0 : Math.cos(metres*.53)*size*.022;
    const bottom = runnerY+Math.min(room*.95,size*1.15)-size*(.24*threat+.08*attack)+stride;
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
    const time = reduced ? 0 : t*7;
    const baseX=157+follow*Math.sin(time*3)*14, baseY=263;
    const tracking = clamp((aimX-120)/120)*32;
    for (const [hx,hy,size,delay] of heads) {
      const wave = time*2.15+delay*8;
      const beat = (t+delay)%1;
      const strike = delay===0 ? attack : 0;
      const fire = reduced ? 0 : smooth((beat-.28)/.06)*(1-smooth((beat-.42)/.075))*(1-attack);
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
      ctx.save();
      ctx.translate(reach,top);
      ctx.rotate(Math.cos(wave)*.1-fire*.34-follow*.19*(1-strike));
      const open = fire>.09 || (strike>.25 && (chase.catchTime<.33 || chase.catchTime>.51));
      ctx.drawImage(this.image,open ? 628 : 4,32,606,545,-size/2,-size*.45,size,size*.9);
      if (fire>.09) {
        ctx.globalCompositeOperation='lighter';
        ctx.translate(size*.33,size*.06);
        for (let k=0;k<38;k++) {
          const age = (time*2.7+k*.618)%1;
          const px = age*fire*89;
          const py = Math.sin(k*3.1)*age*15-age*age*24;
          ctx.fillStyle = k%3 ? '#ff5316' : '#ffca4a';
          ctx.globalAlpha=fire*(1-age)*.86;
          ctx.beginPath();
          ctx.arc(px,py,2+fire*(1-age)*5,0,Math.PI*2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    ctx.drawImage(this.image,454,670,797,545,follow*(6+5*Math.sin(time*3)),219,225,154);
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
