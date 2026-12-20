import fury from './hunters/fury.webp';
import { flankOffset, type Chase } from './chase';

const atlas = new Image();
atlas.src = fury;
type Ctx = CanvasRenderingContext2D;

// Local +x points down the open jaws. Return the same transformed socket
// used by the muzzle light, including the pitch of the skull.
export function skull(ctx: Ctx, cobra: boolean, x:number, y:number, size:number, pitch:number, heat:number) {
  const mx = size*(cobra ? .25 : .29), my = size*(cobra ? -.06 : .039);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(pitch);
  if (atlas.naturalWidth) {
    ctx.drawImage(atlas,cobra ? 639 : 0,0,cobra ? 600 : 627,600,-size/2,-size*.48,size,size*.96);
  }
  if (heat>.01) {
    ctx.globalCompositeOperation='lighter';
    const r=size*(.13+.26*heat);
    const light=ctx.createRadialGradient(mx,my,0,mx,my,r);
    light.addColorStop(0,'#fff9ad');
    light.addColorStop(.38,'#ff5400bb');
    light.addColorStop(1,'#ff250000');
    ctx.fillStyle=light;
    ctx.globalAlpha*=heat;
    ctx.fillRect(mx-r,my-r,2*r,2*r);
  }
  ctx.restore();
  return {x:x+mx*Math.cos(pitch)-my*Math.sin(pitch),y:y+mx*Math.sin(pitch)+my*Math.cos(pitch)};
}

function wing(ctx:Ctx, x:number, y:number, side:number, beat:number) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(side,1);
  ctx.rotate(-.4+beat*.48);
  ctx.drawImage(atlas,0,625,620,628,-129,-116,141,132);
  ctx.restore();
}

export class FirePack {
  readonly canvas=document.createElement('canvas');
  private ctx=this.canvas.getContext('2d');

  constructor() {
    this.canvas.style.cssText='position:absolute;pointer-events:none';
    this.canvas.setAttribute('aria-hidden','true');
  }

  draw(chase:Chase,count:number,elapsed:number,width:number,screenX:number,room:number,reduced:boolean,heat:number) {
    const ctx=this.ctx;
    if (!ctx || !atlas.naturalWidth) return;
    const cobra=chase.kind==='snake';
    const depth=Math.min(335,room);
    const span=Math.min(width,depth*2.22,720);
    const ratio=Math.min(2,1050/span);
    const w=Math.ceil(span*ratio),h=Math.ceil((depth+50)*ratio);
    const left=width/2-screenX-span/2;
    if(this.canvas.width!==w || this.canvas.height!==h) {
      this.canvas.width=w;
      this.canvas.height=h;
      this.canvas.style.width=span+'px';
      this.canvas.style.height=(depth+50)+'px';
      this.canvas.style.top='-50px';
    }
    this.canvas.style.left=left+'px';
    ctx.setTransform(ratio,0,0,ratio,-left*ratio,50*ratio);
    ctx.clearRect(left,-50,span,depth+50);
    const threat=Math.max(0,1-chase.gap/Math.min(269,room*.89));
    const focus=Math.max(span*.32,Math.min(span*.68,-left));
    // One additional escort fills the space opposite the attacking leader.
    for(let i=count-1;i>=-1;i--) {
      const lead=i===-1;
      const companion=i===0;
      const rear=i>=5;
      const offset=lead ? 0 : companion ? chase.side*.105 : flankOffset(i,count);
      const side=lead ? chase.side : offset<0 ? 1 : -1;
      const phase=reduced ? 0 : elapsed*(cobra ? 4 : 6.3)*(1+i*.035)+i*2.41;
      const lunge=lead && !reduced ? Math.max(chase.attack,heat*.7) : 0;
      const size=Math.min(depth*.64,span*.47)*(lead ? 1+.21*lunge : companion ? .67 : rear ? .32 : i>2 ? .46 : .57);
      const x=left+(lead ? focus-side*size*(.48-.14*lunge) : span*(.5+offset));
      const bob=Math.sin(phase);
      const y=depth*((lead ? .86 : companion ? .765 : rear ? .27 : i>2 ? .525 : .63)-(rear ? .035 : .105)*threat)+size*.035*bob;
      ctx.save();
      ctx.globalAlpha=lead ? 1 : rear ? .88 : .97;
      ctx.translate(x,y);
      ctx.scale(side*size/200,size/200);
      const shade=ctx.createRadialGradient(0,0,0,0,0,95);
      shade.addColorStop(0,'#10070bd9');
      shade.addColorStop(1,'#10070b00');
      ctx.save();
      ctx.scale(1,.19);
      ctx.fillStyle=shade;
      ctx.fillRect(-96,-96,192,192);
      ctx.restore();
      if(!cobra) {
        wing(ctx,13,-52,-1,Math.cos(phase));
        wing(ctx,-6,-51,1,Math.cos(phase));
      }
      ctx.drawImage(atlas,628,632,626,619,-96,-98,178,109);
      const hx=8+Math.sin(phase*.86)*(cobra ? 19 : 7)+lunge*23;
      const hy=-116+bob*7-lunge*19;
      const angle=Math.atan2(-57-y-hy*size/200,Math.max(1,-side*x-hx*size/200));
      // The heavy neck trails the skull, with an S bend travelling to its tip.
      for(let j=0;j<=12;j+=rear ? 3 : lead ? 1 : 2) {
        const t=j/12;
        const cx=-12+(hx+11)*t+Math.sin(t*Math.PI)*(18*Math.sin(phase-3*t)-16);
        const cy=-37+(hy+60)*t;
        const r=38-12*t;
        ctx.drawImage(atlas,727,904,225,195,cx-r,cy-r,r*2,r*2);
      }
      const mouth=skull(ctx,cobra,hx,hy,cobra ? 123 : 128,Math.max(-1.18,angle)*(lead ? .69+.29*Math.max(lunge,heat) : .77),lead ? heat : 0);
      ctx.restore();
      if(lead) return {x:x+side*mouth.x*size/200,y:y+mouth.y*size/200};
    }
  }
}
