import { smooth } from './motion';

export interface FirePoint { x: number; y: number }
export interface Breath { strength: number; reach: number; hit: boolean }

export function fireBreath(mm: number, catchAge: number, reduced: boolean): Breath {
  if (catchAge >= 0 && catchAge < 1.1) {
    return {
      strength: smooth((catchAge - .08) / .20) * (1 - smooth((catchAge - .68) / .38)),
      reach: smooth((catchAge - .08) / .29),
      hit: catchAge >= .37 && catchAge < 1.05,
    };
  }
  const cycle = Math.max(0, mm / 1000) % 48;
  return {
    strength: smooth((cycle - 10) / 4) * (1 - smooth((cycle - 21) / 5)) * (reduced ? .74 : 1),
    reach: smooth((cycle - 10) / 7),
    hit: false,
  };
}

// Draw in screen space so the jet can leave the sprite and reach the runner.
export class FireBreath {
  private layer = document.createElement('canvas');
  private ctx = this.layer.getContext('2d');
  private firing = false;

  constructor(parent: HTMLElement, private jet: HTMLImageElement) {
    this.layer.className = 'hunter-fire';
    this.layer.setAttribute('aria-hidden', 'true');
    this.layer.hidden = true;
    parent.append(this.layer);
  }

  hide() { this.layer.hidden = true; this.firing = false; }
  dispose() { this.layer.remove(); }

  draw(width: number, height: number, from: FirePoint, target: FirePoint, breath: Breath, now: number, reduced: boolean) {
    const ctx = this.ctx;
    if (!ctx || breath.strength < .02 || breath.reach < .02) { this.hide(); return false; }
    const started = !this.firing;
    this.firing = true;
    this.layer.hidden = false;
    const scale = Math.min(1.4, 1080 / Math.max(width, height, 1));
    const w = Math.round(width * scale), h = Math.round(height * scale);
    if (this.layer.width !== w || this.layer.height !== h) {
      this.layer.width = w;
      this.layer.height = h;
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const dx = target.x - from.x, dy = target.y - from.y;
    const span = Math.max(1, Math.hypot(dx, dy) * breath.reach);
    const time = reduced ? 0 : now / 95;
    ctx.save();
    ctx.translate(from.x, from.y);
    ctx.rotate(Math.atan2(dy, dx));
    const spread = Math.min(52, 16 + span * .22) * (.64 + .36 * breath.strength);
    const glow = (x:number,r:number,opacity:number) => {
      const light=ctx.createRadialGradient(x,0,0,x,0,r);
      light.addColorStop(0,'#fffad3');
      light.addColorStop(.24,'#ffae23');
      light.addColorStop(.53,'#ff420083');
      light.addColorStop(1,'#fc200000');
      ctx.globalAlpha=breath.strength*opacity;
      ctx.fillStyle=light;
      ctx.fillRect(x-r,-r,r*2,r*2);
    };
    glow(0,28,.92);
    for(let j=1;j<=6;j++) glow(span*j/6,spread*(.55+j*.11),this.jet.naturalWidth ? .35 : .9);
    if(this.jet.naturalWidth) {
      // Two staggered layers of advected turbulent flame. The narrow core
      // travels faster than the cooling outer eddies.
      for(let i=0;i<2;i++) {
        const frame=reduced ? i*12 : Math.floor(now*(i ? .048 : .032)+i*11)%32;
        const radius=spread*(i ? .94 : 1.45);
        ctx.globalAlpha=breath.strength*(breath.hit ? 1 : .78)*(i ? .67 : 1);
        ctx.globalCompositeOperation=i ? 'lighter' : 'source-over';
        ctx.drawImage(this.jet,frame%4*256,Math.floor(frame/4)*128,256,128,-6,-radius,span*1.19+9,2*radius);
      }
    }
    glow(span,spread*.92,breath.hit ? .79 : .37);
    if (!reduced) for (let i=0;i<40;i++) {
      const t=(time*(.11+.012*(i%7))+i*.618)%1;
      const y=Math.sin(i*21)*spread*(.12+t*t)*1.28;
      ctx.globalAlpha=breath.strength*Math.sin(t*Math.PI);
      ctx.fillStyle=i%3 ? '#ffd369' : '#fff2b3';
      ctx.fillRect(t*span*1.23,y,2+(1-t)*6,1.45);
    }
    ctx.restore();
    if (breath.hit) {
      const glow = ctx.createRadialGradient(target.x, target.y, 5, target.x, target.y, 63);
      glow.addColorStop(0, '#ffd2707a');
      glow.addColorStop(.5, '#ff651b47');
      glow.addColorStop(1, '#ff401000');
      ctx.globalAlpha = breath.strength;
      ctx.fillStyle = glow;
      ctx.fillRect(target.x - 63, target.y - 63, 126, 126);
      ctx.globalAlpha = 1;
    }
    return started;
  }
}
