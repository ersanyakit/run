import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, SRGBColorSpace, TextureLoader } from 'three';
import type { Character } from './api';
import portraits from './portraits.webp';

// Atlas landmarks in pixels: facial midline, eyes, top of skull, chin, half width.
// Project onto a sculpted front hemisphere so the profile survives turns.
const landmarks:Record<Character,number[]>={
  sumo:[219,205,70,392,123], sheikh:[631,188,28,365,100], athlete:[1048,200,21,374,104],
  bald:[222,598,423,783,106], mei:[632,633,448,784,100], blonde:[1050,607,437,775,116],
  noor:[220,1046,880,1209,97], mali:[628,1066,876,1228,99], max:[1055,1039,867,1215,111],
};
const image=new TextureLoader().load(portraits);
image.colorSpace=SRGBColorSpace;

export function runnerFace(id:Character) {
  const [cx,eyes,top,chin,width]=landmarks[id];
  const vertices:number[]=[],uv:number[]=[],indices:number[]=[];
  const cols=36,rows=36;
  const broad=id==='sumo'||id==='blonde';
  for(let j=0;j<=rows;j++) {
    const v=j/rows;
    const y=.35-.675*v;
    const radius=.273*Math.sqrt(Math.max(0,1-(2*v-1)**2))*(broad ? 1.03 : 1-.16*v*v);
    for(let i=0;i<=cols;i++) {
      const angle=(i/cols-.5)*Math.PI;
      const x=radius*Math.sin(angle);
      const ridge=Math.exp(-((x/.046)**2)-((y+.07)/.093)**2);
      const muzzle=Math.exp(-((x/.12)**2)-((y+.17)/.096)**2);
      const z=-.015-(radius*1.09+.066*ridge+.044*muzzle+.057*v)*Math.cos(angle);
      vertices.push(x,y,z);
      const py=v<.5 ? top+(eyes-top)*2*v : eyes+(chin-eyes)*(2*v-1);
      uv.push((cx-x*width/.273)/1254,1-py/1254);
      const k=j*(cols+1)+i;
      if(i<cols&&j<rows) indices.push(k,k+1,k+cols+1,k+1,k+cols+2,k+cols+1);
    }
  }
  const mesh=new BufferGeometry();
  mesh.setAttribute('position',new Float32BufferAttribute(vertices,3));
  mesh.setAttribute('uv',new Float32BufferAttribute(uv,2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return new Mesh(mesh,new MeshStandardMaterial({map:image,roughness:.83,emissiveMap:image,emissive:0x919191}));
}
