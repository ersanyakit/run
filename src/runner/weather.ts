// Render under the gameplay objects. Reuse the track clock and one small
// soft sprite rather than scheduling an animation for every flake or spark.
export class Weather {
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d');
  private sprite = document.createElement('canvas');
  private particles = Array.from({length:240}, () => ({
    x:Math.random(), y:Math.random(), depth:Math.random(), phase:Math.random()*Math.PI*2,
  }));
  private last = -Infinity;
  private mode?: 'inferno' | 'snow';

  constructor(private host: HTMLElement) {
    this.canvas.className = 'track-weather';
    this.canvas.setAttribute('aria-hidden','true');
    this.sprite.width = this.sprite.height = 32;
  }

  draw(scene: 'inferno' | 'snow', now: number, width: number, height: number) {
    if (!this.ctx || !width || !height) return;
    const snow = scene==='snow';
    if (this.mode!==scene) {
      this.mode=scene;
      const brush = this.sprite.getContext('2d');
      if (!brush) return;
      const halo=brush.createRadialGradient(16,16,0,16,16,16);
      halo.addColorStop(0,snow?'white':'#ffffbc');
      halo.addColorStop(.32,snow?'#faffffed':'#ffab35');
      halo.addColorStop(1,snow?'#d2edff00':'#ff320000');
      brush.fillStyle=halo;
      brush.clearRect(0,0,32,32);
      brush.fillRect(0,0,32,32);
      this.host.append(this.canvas);
      this.last=-Infinity;
    }
    if (now-this.last<32) return;
    this.last=now;
    const scale=Math.min(1,1100/Math.max(width,height));
    const w=Math.round(width*scale), h=Math.round(height*scale);
    if (this.canvas.width!==w || this.canvas.height!==h) {
      this.canvas.width=w;
      this.canvas.height=h;
    }
    const ctx=this.ctx, time=now/1000;
    ctx.clearRect(0,0,w,h);
    const count=Math.min(this.particles.length,Math.ceil(w*h/(snow?2200:3900)));
    for(let i=0;i<count;i++) {
      const {x,y,depth,phase}=this.particles[i];
      const z=.18+.82*depth*depth;
      const progress=(y+time*(.046+.24*z))%1;
      const sway=Math.sin(time*(1+z)+phase);
      const px=((x*w+time*z*(snow?43:12)+sway*z*34+w)%(w+24))-12;
      const py=(snow?progress:1-progress)*(h+24)-12;
      const size=(snow?2:4)+z*8;
      ctx.globalAlpha=(.38+.54*z)*(snow?1:.76+.24*Math.sin(time*6+phase));
      ctx.drawImage(this.sprite,px,py,snow?size:size*.61,size);
    }
  }

  dispose() {
    this.canvas.remove();
  }
}
