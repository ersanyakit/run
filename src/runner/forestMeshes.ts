import type { Scene } from './scenes';
import type { Plant } from './forest';

type Point = [number, number, number];
const tau = Math.PI*2;
const offset = ([x,y,z]: Point, a: number, r: number, h: number): Point =>
  [x+r*Math.cos(a),y+r*Math.sin(a),z+h];

// Build five reusable, double-sided meshes once. Vertex colour encodes the
// sunlit tops, shaded undersides and ribs without a shadow-map pass.
export function foliage(kind: Plant, scene: Scene = 'forest') {
  const vertices: number[] = [];
  const emit = (p: Point, rgb: number, light: number, wind=0, u=0, v=0) => {
    vertices.push(...p, (rgb>>16)*light/255, ((rgb>>8)&255)*light/255, (rgb&255)*light/255, wind, u, v);
  };
  function stem(a: Point, b: Point, width: number, tip: number, colour: number, sides=6) {
    for (let i=0;i<sides;i++) {
      const t = tau*i/sides, next = tau*(i+1)/sides;
      const lo = offset(a,t,width,0), hi = offset(b,t,tip,0);
      const lo2 = offset(a,next,width,0), hi2 = offset(b,next,tip,0);
      const shade = .78+.28*Math.sin(t+.9);
      emit(lo,colour,shade*.75); emit(lo2,colour,shade*.75); emit(hi,colour,shade);
      emit(lo2,colour,shade*.75); emit(hi2,colour,shade); emit(hi,colour,shade);
    }
  }
  function shadow(r: number) {
    for (let i=0;i<12;i++) {
      emit([0,0,.035],0x082e2d,1,-.67);
      emit(offset([0,0,.035],i*tau/12,r,0),0x082e2d,1,-.001);
      emit(offset([0,0,.035],(i+1)*tau/12,r,0),0x082e2d,1,-.001);
    }
  }
  // A folded leaf follows an arch. Sweep the outer edge towards the tip
  // in separate tapered blades on the palm, or join it on a banana leaf.
  function leaf(root: Point, angle: number, length: number, rise: number, arch: number,
    width: number, rgb: number, split=false) {
    const steps = split ? 10 : 6;
    const spine = (t: number) => offset(root, angle, length*t, rise*t+4*arch*t*(1-t));
    const edge = (t: number, side: number, cut: number) => {
      const w = width*Math.pow(Math.max(0,Math.sin(t*Math.PI)),.72)*cut;
      return offset(spine(t+(split ? .12 : .025)*w/width), angle+side*Math.PI/2, side*w*.09+w, -.48*w);
    };
    for (let i=0;i<steps;i++) {
      const t=i/steps, u=(i+1)/steps;
      const a=spine(t), b=spine(u);
      for (const side of [-1,1]) {
        const left=edge(t,side,1), right=edge(u,side,split ? .68 : 1);
        const light=(.57+.55*t+.075*side)*(1+.09*Math.sin(angle*7+i));
        emit(a,rgb,light*1.18,t); emit(left,rgb,light*.78,t); emit(b,rgb,light*1.18,u);
        emit(b,rgb,light*1.18,u); emit(right,rgb,light,u); emit(left,rgb,light*.78,t);
      }
    }
  }
  function fans(root: Point, count: number, length: number, width: number, height: number, split=false) {
    const palette = split ? [0x228c54,0x50b849,0x82c93e] : [0x168165,0x47b74e,0x93d440];
    for (let i=0;i<count;i++) {
      const level=i/count;
      const len=length*(1-.53*level+.12*Math.cos(i*4));
      const h=height*(level*1.46-(split ? .87 : .24));
      leaf(root, i*2.4, len, h, height*(split ? .57 : .4),width*(1-.24*level),palette[Math.floor(level*3)],split);
    }
  }
  function crown(center: Point, radius: number, height: number, rgb: number, phase: number) {
    // Keep identical normals and positions at shared vertices, including
    // the UV seam. Round off the silhouette without flattening the treetops.
    const sides = 13, rings = 6;
    function vertex(i: number, j: number) {
      const a = i*tau/sides+phase;
      const lat = Math.PI*(j/rings-.5);
      const c=Math.cos(lat), z=Math.sin(lat);
      const wave = Math.sin(4*a+phase+lat)*.08+Math.cos(6*a-2*lat)*.05;
      const r = radius*c*(1+wave*c);
      const p = offset(center,a,r,height*(z+c*(.09*Math.sin(3*a)+wave)));
      const light = .81+.45*z+.22*c*Math.cos(a+.68)+wave*c;
      emit(p,rgb,light,1.2,1+3*i/sides,j/rings*1.5);
    }
    for (let i=0;i<sides;i++) {
      for (let j=0;j<rings;j++) {
        if (j>0) { vertex(i,j); vertex(i+1,j); vertex(i,j+1); }
        if (j<rings-1) { vertex(i,j+1); vertex(i+1,j+1); vertex(i+1,j); }
      }
    }
  }
  const base: Point=[0,0,0];
  if (scene === 'desert') {
    if (kind==='kapok') {
      shadow(4.2);
      // Wind-carved sandstone, with a wider cap and sediment bands.
      let z=0, radius=3.75;
      for (const [height,r,colour] of [[2,2.4,0xaa5231],[.45,2,0xe08145],[2.6,1.8,0xb65c32],
        [.24,2.25,0xffb868],[.5,2.34,0x9d4028],[1.6,2,0xe07736],[.22,1.8,0xffc070]]) {
        stem([0,0,z],[0,0,z+height],radius,r,colour,9);
        z+=height; radius=r;
      }
      stem([0,0,z],[0,0,z+.28],radius,0,0xffbc6e,9);
    } else if (kind==='palm' || kind==='banana') {
      const h=kind==='palm' ? 4.3 : 2;
      shadow(h*.45);
      const cactus=(x:number,l:number,top:number) => {
        stem([x,0,l],[x,0,top],h*.069,h*.065,0x429875,10);
        stem([x,0,top],[x,0,top+h*.05],h*.065,0,0x9ccc60,10);
        for(let i=0;i<3;i++) leaf([x,0,top+h*.04],i*2,.16,.16,.02,.08,0xff4553);
      };
      cactus(0,0,h);
      for(const a of [-1,1]) {
        const z=h*(.42+.09*a), x=a*h*.2;
        stem([0,0,z],[x,0,z+h*.09],h*.075,h*.068,0x2a7960,8);
        cactus(x,z+h*.075,z+h*.35);
      }
    } else {
      shadow(.86);
      for(let i=0;i<9;i++) leaf(base,i*2.4,.76-.055*i,.24+i*.084,.06,.095,kind==='fern'?0xc48b39:0x5b9778);
    }
  } else if (scene==='snow') {
    if (kind==='kapok' || kind==='palm' || kind==='banana') {
      const h = kind==='kapok' ? 10 : kind==='palm' ? 6.7 : 2.9;
      const tiers = kind==='banana' ? 3 : 5;
      shadow(.31*h);
      stem(base,[0,0,h*.81],h*.039,h*.012,0x513d43);
      // Layer the snow on the branch fans, leaving a fringe of needles visible.
      for(let k=0;k<tiers;k++) {
        const z=h*(.11+.61*k/(tiers-1)), radius=h*(.27-.16*k/(tiers-1));
        const top: Point=[0,0,z+.31*h];
        const ring = (i:number, cap:boolean) => {
          const a=i*tau/18+k*2.4;
          const fringe = i%2 ? .8 : 1+.07*Math.sin(5*a);
          return offset(base,a,radius*fringe*(cap ? .94 : 1),z+radius*(1-fringe+(cap ? .18 : 0)));
        };
        for(let i=0;i<18;i++) {
          const light=.84+.15*Math.cos(i*tau/18+k*2.4+.7)+(i%2)*.06;
          const a=ring(i,false), b=ring(i+1,false), c=ring(i,true), d=ring(i+1,true);
          const green = kind==='palm' ? 0x206877 : 0x145461;
          emit(a,green,.57); emit(b,green,.57); emit(c,green,light);
          emit(c,green,light); emit(d,green,light); emit(b,green,.57);
          emit(c,0xbadef9,light); emit(d,0xbadef9,light); emit(top,0xfaffff,light*1.18);
        }
      }
    } else if (kind==='fern') {
      shadow(.94);
      stem(base,[0,0,.43],.84,.64,0x577698,7);
      stem([0,0,.39],[.06,0,.64],.71,.48,0xcceaff,7);
      stem([.06,0,.64],[.08,0,.73],.48,0,0xffffff,7);
    } else {
      shadow(.78);
      for (let i=0;i<5;i++) {
        const p=offset(base,i*2,i*.105,0), tip=offset(p,i*2,.12*i,1.23-i*.18);
        stem(p,tip,.15,.17,0x54cfea,5);
        stem(tip,offset(tip,i*2,.055*i,.24),.17,0,0xe9ffff,5);
      }
    }
  } else if (scene==='inferno') {
    const h={kapok:9,palm:6,banana:2.7,fern:.92,flower:1.25}[kind];
    shadow(h*.56);
    for(let i=0;i<4;i++) {
      const length=h*(1-i*.19);
      const foot=offset(base,i*2,h*.09*i,0);
      let start=foot,r=length*.22;
      for(const [t,w,c] of [[.31,.16,0x2b142b],[.34,.158,0xff7720],[.64,.1,0x49172a],[.66,.096,0xff4a0a],[1,0,0x230f29]]) {
        const tip=offset(foot,i*2,t*t*length*.24,t*length);
        stem(start,tip,r,length*w,c,5); start=tip; r=length*w;
      }
      leaf(foot,i*2,.48,h*.46,.11,.17,0xff4a06);
      leaf(foot,i*2+.3,.34,h*.32,.08,.13,0xffcc27);
    }
  } else if (scene==='heaven') {
    if(kind==='palm' || kind==='kapok') {
      const h=kind==='kapok'?9:5;
      shadow(2.4);
      stem(base,[0,0,h],.72,.56,0xfff5ea,14);
      for (const z of [0,.5,h-.5,h]) {
        stem([0,0,z],[0,0,z+.25],.96,.93,0xffbf4b,14);
      }
      for(let i=0;i<8;i++) {
        const a=i*tau/8;
        stem(offset(base,a,.71,0),offset(base,a,.55,h),.075,.06,0xffdfa4);
        leaf([0,0,h],a,1.5,1.5,.45,.42,0xffda68);
      }
      crown([0,0,h+.92],.77,.97,0xfffdee,1);
    } else if (kind==='banana') {
      for(let i=0;i<4;i++) crown(offset(base,i*2,1,.7+.5*Math.sin(i*2)),1.75,1.2,0xfffaff,i);
    } else {
      for(let i=0;i<8;i++) leaf(base,i*2.4,1-.08*i,.48+i*.094,.22,.24,kind==='fern'?0x81dcde:0xffc7ee);
      stem(base,[0,0,1.4],.06,.01,0xffcc52);
    }
  } else if (kind==='kapok') {
    shadow(4.9);
    const fork: Point=[.23,-.19,5.6];
    stem(base,fork,.65,.32,0x794737,8);
    for (let i=0;i<5;i++) {
      const a=i*tau/5;
      stem(offset(base,a,1.22,-.05),[0,0,1.6],.24,.32,0x684134,4);
      const b=offset(fork,a,2.85,1.5+Math.cos(i*4)*1.3);
      stem(fork,b,.26,.11,0x785035,5);
      crown(b,3.25,2.1, i%2 ? 0x278556 : 0x389747,a);
      if (i%2===0) {
        const vine=offset(b,a,1.8,0);
        stem(offset(vine,a,.22,-3.2-i*.3),vine,.014,.044,0x3f8336,3);
      }
    }
    crown([.4,0,9.1],4.3,2.65,0x68ae3f,.9);
    fans([.2,.12,2.4],7,1.55,.26,1.22);
  } else if (kind==='palm') {
    shadow(3.7);
    let from=base;
    for (let i=1;i<=9;i++) {
      const t=i/9;
      const to: Point=[1.1*t*t, .36*Math.sin(t*3), 7.9*t];
      stem(from,to,.31-.14*t,.25-.12*t,i%2 ? 0xae7246 : 0x90633d);
      from=to;
    }
    fans(from,14,4.1,.63,3.1,true);
  } else if (kind==='banana') {
    shadow(2.55);
    stem(base,[0,0,1.24],.17,.09,0x638832);
    fans([0,0,1.22],11,2.55,.54,2.7);
  } else {
    shadow(1.48);
    fans([0,0,.16],10,1.32,.24,1.08);
    if (kind==='flower') {
      for (let i=0;i<3;i++) {
        const tip=offset(base,i*2.4,.47,1.3+.34*Math.sin(i*5));
        stem(base,tip,.021,.01,0x59943d,3);
        for (let j=0;j<4;j++) {
          leaf(offset(tip,0,0,-.11*j),i+j*Math.PI,.22,.33,.025,.095,j ? 0xff5624 : 0xffbf2e);
        }
      }
    }
  }
  return new Float32Array(vertices);
}

// A seamless canopy surface. Bake overlapping pairs of leaves once, then
// rely on mipmaps to suppress shimmer on the distant crowns.
export function canopyTexture() {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 256;
  const ctx = tile.getContext('2d')!;
  ctx.fillStyle = '#515151';
  ctx.fillRect(0,0,256,256);
  let seed = 18371;
  const random = () => (seed = Math.imul(1664525,seed)+1013904223 >>> 0)/4294967296;
  for (let i=0;i<490;i++) {
    const x=random()*256, y=random()*256, angle=random()*Math.PI, size=6+random()*10;
    const shade = 93+random()*66;
    for (const dx of [0,x<128 ? 256 : -256]) for (const dy of [0,y<128 ? 256 : -256]) {
      if (Math.abs(x+dx-128)>151 || Math.abs(y+dy-128)>151) continue;
      ctx.setTransform(1,0,0,1,x+dx,y+dy);
      ctx.rotate(angle);
      for (const side of [-1,1]) {
        const value = Math.floor(shade+side*12);
        ctx.fillStyle = 'rgb('+value+','+value+','+value+')';
        ctx.beginPath();
        ctx.moveTo(-size,0);
        ctx.quadraticCurveTo(0,size*.85*side,size,0);
        ctx.fill();
      }
    }
  }
  return tile;
}
