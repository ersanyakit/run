import { MercatorCoordinate } from 'maplibre-gl';
import type { CustomLayerInterface, CustomRenderMethodInput, Map as WorldMap } from 'maplibre-gl';
import type { CropModelPlot } from './cropModels';
import { buildCropVertices, STRIDE, type CropExtent } from './cropModelGeometry';
import type { CropMeshRequest, CropMeshResult } from './cropModelWorker';
import { drawFruitAtlas } from './cropIllustration';
import { REGION_DETAIL_ZOOM, REGION_MODEL_MIN_ZOOM } from './farmMapOverview';

const VERTEX_SOURCE = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 material;
layout(location=2) in vec2 fruitOffset;
uniform mat4 matrix;
uniform bool useFruitSprite;
uniform vec2 cameraRight;
out vec3 shade;
void main() {
  vec3 point = position;
  if (useFruitSprite) point += vec3(cameraRight * fruitOffset.x, fruitOffset.y);
  gl_Position = matrix * vec4(point, 1.0);
  shade = material;
}`;

const FRAGMENT_SOURCE = `#version 300 es
precision mediump float;
in vec3 shade;
out vec4 fragment;
uniform bool useFruitSprite;
uniform sampler2D fruitAtlas;
void main() {
  if (!useFruitSprite) {
    fragment = vec4(shade, 1.0);
    return;
  }
  vec4 fruit = texture(fruitAtlas, shade.xy);
  if (fruit.a < 0.48) discard;
  fragment = vec4(fruit.rgb, 1.0);
}`;

// The matrix already includes plot origin and meter scale. Test the local
// bounds against the clip planes so even large plots stay visible at the edge.
function outsideViewport(matrix: Float32Array, [east, south, height]: CropExtent) {
  for (let axis = 0; axis < 2; axis++) {
    for (let sign = -1; sign <= 1; sign += 2) {
      const farthest = matrix[15] + sign * matrix[12 + axis]
        + Math.abs(matrix[3] + sign * matrix[axis]) * east
        + Math.abs(matrix[7] + sign * matrix[4 + axis]) * south
        + Math.abs(matrix[11] + sign * matrix[8 + axis]) * height;
      if (farthest < 0) return true;
    }
  }
  return false;
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

interface CropDrawBuffer {
  key: string;
  origin: MercatorCoordinate;
  extent: CropExtent;
  meshCount: number;
  fruitCount: number;
  overviewZoom?: number;
  buffer: WebGLBuffer | null;
  pending?: Float32Array;
}

type CropMeshJob = { key: string; plot: CropModelPlot };
export type CropLayerPlot = CropModelPlot & { layoutKey: string };

export class CropModelLayer implements CustomLayerInterface {
  readonly id = 'farm-crop-models';
  readonly type = 'custom';
  readonly renderingMode = '3d';

  private map?: WorldMap;
  private gl?: WebGL2RenderingContext;
  private program?: WebGLProgram;
  private matrixUniform: WebGLUniformLocation | null = null;
  private spriteUniform: WebGLUniformLocation | null = null;
  private cameraRightUniform: WebGLUniformLocation | null = null;
  private fruitAtlasUniform: WebGLUniformLocation | null = null;
  private fruitAtlas?: HTMLCanvasElement;
  private fruitTexture?: WebGLTexture;
  private readonly matrix = new Float32Array(16);
  private readonly buffers = new Map<number, CropDrawBuffer>();
  private pendingPlots = new Map<number, CropMeshJob>();
  private readonly retired = new Set<WebGLBuffer>();
  private worker?: Worker;
  private building?: CropMeshJob;

  onAdd(map: WorldMap, gl: WebGL2RenderingContext) {
    const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SOURCE);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SOURCE);
    const program = vertex && fragment ? gl.createProgram() : null;
    if (program && vertex && fragment) {
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
        this.program = program;
        this.matrixUniform = gl.getUniformLocation(program, 'matrix');
        this.spriteUniform = gl.getUniformLocation(program, 'useFruitSprite');
        this.cameraRightUniform = gl.getUniformLocation(program, 'cameraRight');
        this.fruitAtlasUniform = gl.getUniformLocation(program, 'fruitAtlas');
      } else {
        gl.deleteProgram(program);
      }
    }
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    this.map = map;
    this.gl = gl;
    this.fruitAtlas = drawFruitAtlas();
    if (this.program && typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./cropModelWorker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (event: MessageEvent<CropMeshResult>) => {
          const job = this.building;
          this.building = undefined;
          if (job) this.acceptMesh(job, event.data);
          this.map?.triggerRepaint();
        };
        this.worker.onerror = () => {
          this.worker?.terminate();
          this.worker = undefined;
          this.building = undefined;
          this.map?.triggerRepaint();
        };
      } catch {
        // The renderer can still build a mesh when workers are unavailable.
      }
    }
  }

  syncPlots(plots: CropLayerPlot[]) {
    if (!this.gl || !this.program) return;
    const pending = new Map<number, CropMeshJob>();
    const slots = new Set<number>();
    for (const plot of plots) {
      slots.add(plot.slot);
      const key = `${plot.layoutKey}:${plot.variety}:${plot.stage.level}`;
      if (this.buffers.get(plot.slot)?.key !== key) pending.set(plot.slot, { key, plot });
    }
    this.pendingPlots = pending;
    for (const [slot, { buffer }] of this.buffers) {
      if (slots.has(slot)) continue;
      if (buffer) this.retired.add(buffer);
      this.buffers.delete(slot);
    }
    this.map?.triggerRepaint();
  }

  private acceptMesh({ key, plot }: CropMeshJob, { vertices, meshCount, fruitCount, extent }: CropMeshResult) {
    if (this.pendingPlots.get(plot.slot)?.key !== key) return;
    const current = this.buffers.get(plot.slot);
    const buffer = vertices.length ? current?.buffer ?? null : null;
    if (!vertices.length && current?.buffer) this.retired.add(current.buffer);
    const origin = MercatorCoordinate.fromLngLat([plot.cell.centerLng, plot.cell.centerLat]);
    this.buffers.set(plot.slot, {
      key, origin, extent, meshCount, fruitCount, buffer, overviewZoom: plot.overviewZoom,
      pending: vertices.length ? vertices : undefined,
    });
    this.pendingPlots.delete(plot.slot);
  }

  render(gl: WebGL2RenderingContext, { defaultProjectionData }: CustomRenderMethodInput) {
    if (!this.program || !this.map) return;
    for (const buffer of this.retired) gl.deleteBuffer(buffer);
    this.retired.clear();
    const zoom = this.map.getZoom();
    if (zoom < REGION_MODEL_MIN_ZOOM) return;

    const world = defaultProjectionData.mainMatrix;
    gl.activeTexture(gl.TEXTURE0);
    if (this.fruitAtlas && this.pendingPlots.size && !this.map.isMoving()) {
      const texture = gl.createTexture();
      if (texture) {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        const flipY = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
        const premultiply = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.fruitAtlas);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.generateMipmap(gl.TEXTURE_2D);
        this.fruitTexture = texture;
        this.fruitAtlas = undefined;
      }
    }
    if (!this.fruitAtlas && !this.building && this.pendingPlots.size && !this.map.isMoving()) {
      const job = this.pendingPlots.values().next().value!;
      const request: CropMeshRequest = { plot: job.plot, textured: Boolean(this.fruitTexture) };
      if (this.worker) {
        this.building = job;
        this.worker.postMessage(request);
      } else {
        this.acceptMesh(job, buildCropVertices(request.plot, request.textured));
        if (this.pendingPlots.size) this.map.triggerRepaint();
      }
    }
    if (this.fruitTexture) gl.bindTexture(gl.TEXTURE_2D, this.fruitTexture);
    gl.useProgram(this.program);
    gl.uniform1i(this.fruitAtlasUniform, 0);
    const bearing = this.map.getBearing() * Math.PI / 180;
    gl.uniform2f(this.cameraRightUniform, Math.cos(bearing), Math.sin(bearing));
    gl.disable(gl.CULL_FACE);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.enableVertexAttribArray(2);
    for (const plot of this.buffers.values()) {
      const { origin, extent, meshCount, fruitCount, overviewZoom } = plot;
      if (!meshCount && !fruitCount) continue;
      if (overviewZoom === undefined ? zoom < REGION_DETAIL_ZOOM : zoom >= Math.min(REGION_DETAIL_ZOOM, overviewZoom + 2)) continue;
      const scale = origin.meterInMercatorCoordinateUnits();
      for (let i = 0; i < 12; i++) this.matrix[i] = world[i] * scale;
      for (let row = 0; row < 4; row++) {
        this.matrix[12 + row] = world[row] * origin.x + world[4 + row] * origin.y + world[12 + row];
      }
      if (outsideViewport(this.matrix, extent)) continue;

      if (plot.pending) {
        plot.buffer ??= gl.createBuffer();
        if (plot.buffer) {
          gl.bindBuffer(gl.ARRAY_BUFFER, plot.buffer);
          gl.bufferData(gl.ARRAY_BUFFER, plot.pending, gl.STATIC_DRAW);
          plot.pending = undefined;
        }
      }
      const { buffer } = plot;
      if (!buffer) continue;
      gl.uniformMatrix4fv(this.matrixUniform, false, this.matrix);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE * 4, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, STRIDE * 4, 12);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, STRIDE * 4, 24);
      gl.uniform1i(this.spriteUniform, 0);
      gl.drawArrays(gl.TRIANGLES, 0, meshCount);
      if (fruitCount) {
        gl.uniform1i(this.spriteUniform, 1);
        gl.drawArrays(gl.TRIANGLES, meshCount, fruitCount);
      }
    }
    gl.disableVertexAttribArray(0);
    gl.disableVertexAttribArray(1);
    gl.disableVertexAttribArray(2);
  }

  onRemove(_map: WorldMap, gl: WebGL2RenderingContext) {
    this.worker?.terminate();
    this.worker = undefined;
    this.building = undefined;
    for (const { buffer } of this.buffers.values()) {
      if (buffer) gl.deleteBuffer(buffer);
    }
    for (const buffer of this.retired) gl.deleteBuffer(buffer);
    this.retired.clear();
    this.buffers.clear();
    if (this.program) gl.deleteProgram(this.program);
    if (this.fruitTexture) gl.deleteTexture(this.fruitTexture);
    this.fruitAtlas = undefined;
    this.fruitTexture = undefined;
    this.pendingPlots.clear();
    this.program = undefined;
    this.gl = undefined;
    this.map = undefined;
  }
}
