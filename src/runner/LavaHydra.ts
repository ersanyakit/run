import atlas from './hunters/hydra.webp';
import { sceneLengthMM } from './scenes';

const clamp = (n:number) => Math.min(1,Math.max(0,n));
const smooth = (n:number) => clamp(n)**2*(3-2*clamp(n));
const heads = [
  [62,145,66,.16], [176,93,77,.77], [111,61,82,.0],
  [197,178,69,.56], [105,209,73,.36],
];

// A roadside encounter on the lava stretch. The animation advances with
// distance, so a paused or resumed run keeps the same pose and bank.
export class LavaHydra {
  private image = new Image();
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d');
  private last = -Infinity;

  constructor(parent:HTMLElement) {
    this.image.src=atlas;
    this.canvas.width=660;
    this.canvas.height=800;
    this.canvas.hidden=true;
    this.canvas.className='lava-hydra';
    this.canvas.setAttribute('aria-hidden','true');
    parent.before(this.canvas);
  }

  hide() { this.canvas.hidden=true; }
  dispose() { this.canvas.remove(); }

  draw(mm:number, now:number, width:number, height:number, reduced:boolean) {
    const metres=(mm%sceneLengthMM)/1000;
    const pass=Math.floor(metres/240);
    const t=(metres%240)/100;
    const ctx=this.ctx;
    if (t<0 || t>=1 || !ctx || !this.image.naturalWidth) { this.hide(); return; }
    if (now-this.last<32) return;
    this.last=now;
    const side = pass%2 ? -1 : 1;
    const rise = smooth(t/.17);
    const depart = smooth((t-.76)/.24);
    const w = Math.min(width*.53,height*.39,360)*(reduced ? 1 : .78+.32*t);
    this.canvas.hidden=false;
    this.canvas.style.width=w+'px';
    const offset = reduced ? 0 : w*(.035+.78*depart);
    const x = side>0 ? -offset : width-w+offset;
    const y = height*(reduced ? .55 : .46+.18*t*t)-w*400/330;
    this.canvas.style.transform='translate3d('+x+'px,'+y+'px,0) scaleX('+side+')';
    this.canvas.style.opacity=String(rise*(1-depart));
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,330,400);
    ctx.fillStyle='#140713aa';
    ctx.beginPath();
    ctx.ellipse(117,361,113,20,0,0,Math.PI*2);
    ctx.fill();
    const time = reduced ? 0 : t*7;
    const baseX=157, baseY=263;
    for (const [hx,hy,size,delay] of heads) {
      const wave = time*2.15+delay*8;
      const beat = (t+delay)%1;
      const fire = reduced ? 0 : smooth((beat-.28)/.06)*(1-smooth((beat-.42)/.075));
      const reach = hx + Math.sin(wave)*10 + fire*10;
      const top = baseY+(hy-baseY)*(reduced ? 1 : rise)+Math.sin(wave*1.4)*7;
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
      ctx.rotate(Math.cos(wave)*.1-fire*.34);
      ctx.drawImage(this.image,fire>.09 ? 628 : 4,32,606,545,-size/2,-size*.45,size,size*.9);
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
    ctx.drawImage(this.image,454,670,797,545,0,219,225,154);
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
