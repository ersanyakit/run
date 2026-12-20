import { scenes, type Scene } from './scenes';
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as WorldMap } from 'maplibre-gl';
import { walkDelta } from '../game/walking';
import type { FarmPolygon } from '../game/farmFootprint';
import { angleDelta, distance, type Streets } from '../game/streets';
import type { VillagePoint } from '../game/village';
import { grove, type Plant } from './forest';
import { canopyTexture, foliage } from './forestMeshes';

const vertex = `#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec4 tint;
layout(location=2) in vec4 root;
layout(location=3) in vec3 variation;
layout(location=4) in vec2 texCoord;
out vec2 uv;
uniform mat4 matrix;
uniform vec4 viewer;
uniform float time;
uniform vec4 fog;
out vec4 colour;
void main(){
  uv = texCoord;
  vec2 delta = root.xy-viewer.xy;
  float depth = dot(delta,viewer.zw);
  float side = abs(dot(delta,vec2(-viewer.w,viewer.z)));
  float range = length(delta);
  // Lower vegetation between the chase camera and the runner at bends.
  float clear = smoothstep(-13.,-5.,depth) * smoothstep(2.,6.,max(side,depth));
  float size = root.z * clear * (1.-smoothstep(root.w-15.,root.w-6.,range));
  vec3 p = point;
  p.xy = mat2(variation.x, variation.y, -variation.y, variation.x) * p.xy;
  if (tint.w > 0.) p.x += .065 * tint.w * sin(time + root.x*.63 + root.y*.28);
  gl_Position = matrix * vec4(vec3(root.xy,0.)+size*p,1.);
  vec3 sunlight = mix(vec3(.69,.86,1.10),vec3(1.20,1.08,.72),variation.z);
  vec3 rgb = tint.rgb * mix(vec3(1.),sunlight,fog.w);
  float mist = smoothstep(11.,100.,range);
  rgb = mix(rgb,fog.rgb,mist*.83);
  float alpha = tint.w < 0. ? -tint.w : 1.;
  colour = vec4(rgb*alpha,alpha);
}`;

const fragment = `#version 300 es
precision mediump float;
in vec4 colour;
in vec2 uv;
uniform sampler2D canopy;
out vec4 result;
void main(){
  result=colour;
  if (uv.x > .5) {
    float light = texture(canopy,uv).r;
    result.rgb *= .49 + 1.04*light;
  }
}`;

type Batch = {
  kind: Plant;
  vao: WebGLVertexArrayObject;
  mesh: WebGLBuffer;
  instances: WebGLBuffer;
  vertices: number;
  count: number;
};

// Use the existing MapLibre WebGL context. Geometry is static and each
// species is drawn in one call, even at the widest field of view.
export class JungleLayer implements CustomLayerInterface {
  readonly id = 'runner-jungle';
  readonly type = 'custom';
  readonly renderingMode = '3d';
  private map?: WorldMap;
  private origin?: VillagePoint;
  private previous?: VillagePoint;
  private bearing = 0;
  private wide = false;
  private water: FarmPolygon[] = [];
  private program?: WebGLProgram;
  private canopy?: WebGLTexture;
  private batches: Batch[] = [];
  private matrix = new Float32Array(16);
  private matrixUniform: WebGLUniformLocation | null = null;
  private viewerUniform: WebGLUniformLocation | null = null;
  private timeUniform: WebGLUniformLocation | null = null;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private streets?: Streets;
  private scene: Scene = 'forest';
  private uploaded?: Scene;
  private fog: WebGLUniformLocation | null = null;
  private meshes = new Map<Scene, Map<Plant, Float32Array>>();

  setScene(scene: Scene) {
    this.scene = scene;
  }

  private geometry(kind: Plant) {
    let group = this.meshes.get(this.scene);
    if (!group) this.meshes.set(this.scene, group=new Map());
    let data = group.get(kind);
    if (!data) group.set(kind, data=foliage(kind,this.scene));
    return data;
  }

  setStreets(streets: Streets) {
    this.streets = streets;
    this.previous = undefined;
  }

  onAdd(map: WorldMap, gl: WebGL2RenderingContext) {
    this.map = map;
    this.origin = map.getCenter();
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
      const shader=gl.createShader(type);
      if (!shader) { gl.deleteProgram(program); return; }
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      console.warn('Forest unavailable',gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return;
    }
    this.program = program;
    this.uploaded = this.scene;
    this.fog = gl.getUniformLocation(program,'fog');
    this.canopy = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.canopy);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canopyTexture());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.bindTexture(gl.TEXTURE_2D,null);
    this.matrixUniform = gl.getUniformLocation(program,'matrix');
    this.viewerUniform = gl.getUniformLocation(program,'viewer');
    this.timeUniform = gl.getUniformLocation(program,'time');
    for (const kind of ['fern','flower','banana','palm','kapok'] as const) {
      const data = this.geometry(kind);
      const vao = gl.createVertexArray(), mesh = gl.createBuffer(), instances = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh);
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      const attribute = (slot: number, size: number, offset: number, instanced=false) => {
        gl.enableVertexAttribArray(slot);
        gl.vertexAttribPointer(slot,size,gl.FLOAT,false,instanced ? 28 : 36,offset);
        gl.vertexAttribDivisor(slot,instanced ? 1 : 0);
      };
      attribute(0,3,0);
      attribute(1,4,12);
      attribute(4,2,28);
      gl.bindBuffer(gl.ARRAY_BUFFER,instances);
      attribute(2,4,0,true);
      attribute(3,3,16,true);
      this.batches.push({kind,vao,mesh,instances,vertices:data.length/9,count:0});
    }
    gl.bindVertexArray(null);
  }

  render(gl: WebGL2RenderingContext, {defaultProjectionData}: CustomRenderMethodInput) {
    const {map,streets,program} = this;
    if (!map || !streets || !program || !this.canopy || !this.origin) return;
    const center=map.getCenter(), bearing=map.getBearing()*Math.PI/180;
    const wide = gl.drawingBufferWidth > gl.drawingBufferHeight;
    if (!this.previous || distance(center,this.previous)>5 || Math.abs(angleDelta(bearing-this.bearing))>.23 || wide!==this.wide) {
      if (distance(this.origin,center)>1200) this.origin=center;
      this.previous=center;
      this.bearing=bearing;
      this.wide=wide;
      this.water.length = 0;
      for (const feature of map.querySourceFeatures('openmaptiles',{sourceLayer:'water'})) {
        const shape = feature.geometry;
        if (shape.type==='Polygon') this.water.push(shape.coordinates as FarmPolygon);
        if (shape.type==='MultiPolygon') this.water.push(...shape.coordinates as FarmPolygon[]);
      }
      const scene=grove(this.origin,center,bearing,streets,this.water,wide);
      for (const batch of this.batches) {
        const items=scene[batch.kind];
        batch.count=items.length/7;
        gl.bindBuffer(gl.ARRAY_BUFFER,batch.instances);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(items),gl.DYNAMIC_DRAW);
      }
    }
    // Precompose the origin in double precision to avoid jitter at street zoom.
    const anchor=MercatorCoordinate.fromLngLat(this.origin);
    const scale=anchor.meterInMercatorCoordinateUnits();
    const world=defaultProjectionData.mainMatrix;
    for (let i=0;i<12;i++) this.matrix[i]=world[i]*scale;
    for (let i=0;i<4;i++) this.matrix[12+i]=world[i]*anchor.x+world[4+i]*anchor.y+world[12+i];
    const {east,north}=walkDelta(this.origin,center);
    if (this.scene !== this.uploaded) {
      for (const batch of this.batches) {
        const data=this.geometry(batch.kind);
        gl.bindBuffer(gl.ARRAY_BUFFER,batch.mesh);
        gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
        batch.vertices=data.length/9;
      }
      this.uploaded=this.scene;
    }
    gl.useProgram(program);
    const [red, green, blue] = scenes[this.scene].mist;
    // Keep the snow cool even on the sunlit side of the grove.
    gl.uniform4f(this.fog, red, green, blue, this.scene==='snow' ? .25 : 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.canopy);
    gl.uniformMatrix4fv(this.matrixUniform,false,this.matrix);
    gl.uniform4f(this.viewerUniform,east,-north,Math.sin(bearing),-Math.cos(bearing));
    gl.uniform1f(this.timeUniform,this.reduced ? 0 : performance.now()*.0016);
    gl.disable(gl.CULL_FACE);
    for (const batch of this.batches) {
      if (!batch.count) continue;
      gl.bindVertexArray(batch.vao);
      gl.drawArraysInstanced(gl.TRIANGLES,0,batch.vertices,batch.count);
    }
    gl.bindVertexArray(null);
  }

  onRemove(_map: WorldMap, gl: WebGL2RenderingContext) {
    for (const batch of this.batches) {
      gl.deleteBuffer(batch.mesh);
      gl.deleteBuffer(batch.instances);
      gl.deleteVertexArray(batch.vao);
    }
    this.batches.length=0;
    if (this.canopy) gl.deleteTexture(this.canopy);
    this.canopy = undefined;
    if (this.program) gl.deleteProgram(this.program);
    this.program=undefined;
    this.previous=this.map=undefined;
  }
}
