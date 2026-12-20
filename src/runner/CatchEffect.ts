import type { Chase } from './chase';

const unit = (n:number) => Math.min(1,Math.max(0,n));

// One short-lived drawing surface. The sprites and the impact use the same
// catch clock so dropped frames cannot postpone the bite or the recovery.
export class CatchEffect {
  private layer = document.createElement('canvas');
  private ctx = this.layer.getContext('2d');
  private pose = document.createElement('canvas');
  private captured = false;
  private drops = Array.from({length:64},(_,i)=>{
    const angle=i*2.4+Math.random()*.42;
    return { dx:Math.cos(angle), dy:Math.sin(angle), size:.7+Math.random()**2*5, speed:52+Math.random()*220 };
  });

  constructor(host:HTMLElement) {
    this.layer.className='catch-effect';
    this.layer.setAttribute('aria-hidden','true');
    this.pose.width=320;
    this.pose.height=352;
    host.append(this.layer);
  }

  draw(chase:Chase, width:number, height:number, x:number, y:number, actor?:HTMLCanvasElement, hydra=false) {
    const ctx=this.ctx, t=chase.catchTime;
    if (!ctx || t<0 || !width || !height) return;
    const scale=Math.min(1.5,1200/Math.max(width,height));
    const w=Math.round(width*scale), h=Math.round(height*scale);
    if (this.layer.width!==w || this.layer.height!==h) {
      this.layer.width=w;
      this.layer.height=h;
    }
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.clearRect(0,0,width,height);
    const cut=!hydra && chase.kind==='reaper';
    const impact=t-.30;
    if (cut && actor && !this.captured && t>=.26 && t<.47) {
      // Copy the freshly rendered pose before WebGL clears its back buffer.
      this.pose.getContext('2d')?.drawImage(actor,0,0,320,352);
      this.captured=true;
    }
    if (impact>=0) {
      const alpha=unit(impact/.045)*unit((.78-impact)/.42);
      ctx.save();
      ctx.scale(width,height);
      const shade=ctx.createRadialGradient(.5,.5,.26,.5,.5,.68);
      shade.addColorStop(0,'#b3000000');
      shade.addColorStop(.58,'#c407163b');
      shade.addColorStop(1,'#780212ed');
      ctx.globalAlpha=alpha;
      ctx.fillStyle=shade;
      ctx.fillRect(0,0,1,1);
      ctx.restore();
      // Blood on the lens stays near the edges and drips down after impact.
      for (let i=0;i<40;i++) {
        const d=this.drops[i];
        const edge=i%2 ? width : 0;
        const px=edge+(i%2 ? -1 : 1)*(i*37%79)*Math.min(1,width/450);
        const py=height*((i*79%101)/101)+impact*impact*d.speed*.53;
        ctx.fillStyle=i%3 ? '#920418' : '#df0b20';
        ctx.globalAlpha=.86*alpha;
        ctx.beginPath();
        ctx.ellipse(px,py,d.size*1.28,d.size*(1.5+impact),d.dx*.45,0,Math.PI*2);
        ctx.fill();
        ctx.fillRect(px-d.size*.48,py-impact*impact*40,d.size*.96,impact*impact*40);
        ctx.fillRect(px+d.dx*12,py+12,d.size*.52,d.size*.6);
      }
      ctx.globalAlpha=1;
    }
    ctx.save();
    ctx.translate(x,y-58);
    if (cut) this.slash(ctx,impact);
    else if (!hydra) this.bite(ctx,t,chase,width,height-y);
    if (impact>=0 && impact<.46) {
      ctx.globalAlpha=unit((.46-impact)/.22);
      for (let i=0;i<this.drops.length;i++) {
        const d=this.drops[i], r=impact*d.speed*1.8;
        ctx.fillStyle=i%2 ? '#a4030b' : '#fa2032';
        ctx.beginPath();
        ctx.ellipse(d.dx*r,d.dy*r+520*impact*impact-110*impact,d.size*1.7,d.size*.61,Math.atan2(d.dy,d.dx),0,Math.PI*2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private slash(ctx:CanvasRenderingContext2D, t:number) {
    ctx.rotate(-.56);
    if (this.captured && t>=0 && t<.32) {
      for (const side of [-1,1]) {
        ctx.save();
        ctx.globalAlpha=1-unit(t/.32);
        ctx.translate(side*t*139,side*t*69+t*t*210);
        ctx.rotate(side*t*.72);
        ctx.beginPath();
        ctx.rect(-120,0,240,side*150);
        ctx.clip();
        ctx.rotate(.56);
        ctx.drawImage(this.pose,-70,-87,140,154);
        ctx.restore();
      }
    }
    if (t<-.11 || t>.26) return;
    ctx.globalAlpha=unit((.26-t)/.18);
    ctx.scale(1,unit((.27-t)/.25));
    const end=185-370*unit((t+.11)/.19);
    ctx.beginPath();
    ctx.moveTo(185,-14);
    ctx.quadraticCurveTo(0,24,end,-12);
    ctx.quadraticCurveTo(0,-6,185,-14);
    ctx.shadowColor='#53dfff';
    ctx.shadowBlur=12;
    ctx.fillStyle='#efffff';
    ctx.fill();
    ctx.shadowBlur=0;
    ctx.strokeStyle='#80ebff';
    ctx.stroke();
  }

  private bite(ctx:CanvasRenderingContext2D, t:number, chase:Chase, width:number, room:number) {
    if (t<.26 || t>.49) return;
    const dinosaur=chase.kind==='dinosaur';
    const size=Math.min(276,width*.65,room*1.42);
    ctx.globalAlpha=unit((t-.26)/.045)*unit((.49-t)/.12);
    const close=unit((t-.26)/.10);
    const jawWidth=size*(dinosaur ? .00148 : .00112);
    ctx.scale(chase.side*jawWidth,jawWidth);
    ctx.rotate(.18);
    // Both rows hinge at the cheek, with a longer snout for the dinosaur.
    ctx.translate(49,0);
    for (const side of [-1,1]) {
      ctx.save();
      ctx.rotate(-side*(.44*(1-close)+.07));
      ctx.translate(-49,0);
      ctx.scale(1,side);
      ctx.translate(0,-9);
      ctx.fillStyle='#420819';
      ctx.beginPath();
      ctx.moveTo(-61,11);
      ctx.quadraticCurveTo(-6,-56,61,11);
      ctx.quadraticCurveTo(0,-18,-61,11);
      ctx.fill();
      for(let i=-4;i<=4;i++) {
        const x=i*12+(side<0?3:-3), y=x*x*.004-7;
        const length=Math.abs(i)===3 ? 29 : dinosaur ? 19 : 13;
        ctx.beginPath();
        ctx.moveTo(x-6,y);
        ctx.quadraticCurveTo(x-6,y+length*.69,x*.91,y+length);
        ctx.lineTo(x+6,y);
        ctx.closePath();
        ctx.fillStyle='#fff4cc';
        ctx.fill();
        ctx.strokeStyle='#6c251d';
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  dispose() { this.layer.remove(); }
}
