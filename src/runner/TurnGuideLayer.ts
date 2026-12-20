import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as WorldMap } from 'maplibre-gl';
import { angleDelta } from '../game/streets';
import type { RunnerPath } from './runnerPath';
import { guideGeometry, runIn } from './turnGuide';

const vertex = `#version 300 es
layout(location=0) in vec4 position;
uniform mat4 matrix;
out vec2 uv;
void main() {
  gl_Position = matrix * vec4(position.xyz, 1.);
  uv = vec2(position.w, float(gl_VertexID % 2));
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec3 fade;
out vec4 color;
void main() {
  float along = uv.x / 1.92;
  float h = abs(uv.y - .5);
  // Outline a forward chevron on each panel. Screen-space derivatives
  // soften the contour when the wall is nearly edge-on.
  float x = fract(along) - .5;
  float edge = max(abs(x + .78 * (h - .175)) - .116, h - .35);
  float footprint = fwidth(along);
  float aa = clamp(.5 * max(footprint, fwidth(uv.y)), .006, .12);
  float light = 1. - smoothstep(.018, .028 + aa, abs(edge));
  float halo = exp(-abs(edge) * 19.);
  float rail = smoothstep(.468, .496, h);
  float visibility = 1. - smoothstep(.14, .43, footprint);
  float shine = light * visibility;
  vec3 base = vec3(.008, .13, .075) * (.8 + h * .7);
  vec3 glow = vec3(.03, 1., .075) * (halo * .72 * visibility + rail * .68);
  float alpha = mix(.69, 1., max(shine, rail)) * fade.z;
  alpha *= smoothstep(0., 1.5, uv.x - fade.x) * smoothstep(0., 4., fade.y - uv.x);
  vec3 rgb = mix(base + glow, vec3(.81, 1., .73), shine);
  color = vec4(rgb * alpha, alpha);
}`;

export class TurnGuideLayer implements CustomLayerInterface {
  readonly id = 'runner-turn-guide';
  readonly type = 'custom';
  readonly renderingMode = '2d';
  private program?: WebGLProgram;
  private buffer?: WebGLBuffer;
  private matrix = new Float32Array(16);
  private matrixUniform: WebGLUniformLocation | null = null;
  private fadeUniform: WebGLUniformLocation | null = null;
  private geometry?: ReturnType<typeof guideGeometry>;
  private dirty = false;
  private start = 0;
  private lastBuild = -Infinity;
  private lastRequest?: number;
  private wasNavigating = false;
  private opacity = 0;
  private lastActive = 0;

  update(path: RunnerPath, requested: number | undefined, metres: number, now: number, live: boolean) {
    if (!live) {
      this.clear();
    } else if (requested !== undefined || path.navigating) {
      // A fixed mesh follows the camera automatically. Rebuild for changes
      // in steering or route and as new street segments enter the horizon.
      if (requested !== this.lastRequest || this.wasNavigating ||
          path.navigating || metres - this.lastBuild >= 1 || this.opacity < 1) {
        this.geometry = guideGeometry(path, requested, metres);
        this.dirty = true;
        this.lastBuild = metres;
        this.lastRequest = requested;
        this.wasNavigating = path.navigating;
      }
      this.lastActive = now;
      this.opacity = 1;
    } else if (this.geometry) {
      // Keep the last world-space bend in view while the camera turns.
      this.opacity = Math.max(0, 1 - (now - this.lastActive) / 650);
      if (!this.opacity) this.clear();
    }
    // Clip the incoming wall when entering the new street. Otherwise the
    // rotating camera can expose its back and show arrows pointing the other way.
    const turned = this.geometry && Math.abs(angleDelta(path.heading - this.geometry.heading)) > .35;
    this.start = metres + (turned ? 3.5 : -runIn);
  }

  clear() {
    this.geometry = undefined;
    this.opacity = 0;
  }

  onAdd(_map: WorldMap, gl: WebGL2RenderingContext) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) { gl.deleteProgram(program); return; }
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('Turn guide unavailable', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return;
    }
    this.program = program;
    this.matrixUniform = gl.getUniformLocation(program, 'matrix');
    this.fadeUniform = gl.getUniformLocation(program, 'fade');
    this.buffer = gl.createBuffer();
    this.dirty = true;
  }

  render(gl: WebGL2RenderingContext, { defaultProjectionData }: CustomRenderMethodInput) {
    if (!this.program || !this.buffer || !this.geometry || !this.opacity) return;
    const { origin, vertices, end } = this.geometry;
    const anchor = MercatorCoordinate.fromLngLat(origin);
    const scale = anchor.meterInMercatorCoordinateUnits();
    const world = defaultProjectionData.mainMatrix;
    // Combine the local origin in double precision before handing coordinates
    // to WebGL. Absolute float coordinates visibly shimmer at street zoom.
    for (let i = 0; i < 12; i++) this.matrix[i] = world[i] * scale;
    for (let i = 0; i < 4; i++) {
      this.matrix[12 + i] = world[i] * anchor.x + world[4 + i] * anchor.y + world[12 + i];
    }
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.matrixUniform, false, this.matrix);
    gl.uniform3f(this.fadeUniform, this.start, end, this.opacity);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    if (this.dirty) {
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
      this.dirty = false;
    }
    gl.disable(gl.CULL_FACE);
    // The route is a navigation overlay. Nearby roofs must not hide it.
    gl.disable(gl.DEPTH_TEST);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, vertices.length / 4);
    gl.disableVertexAttribArray(0);
  }

  onRemove(_map: WorldMap, gl: WebGL2RenderingContext) {
    if (this.program) gl.deleteProgram(this.program);
    if (this.buffer) gl.deleteBuffer(this.buffer);
    this.program = this.buffer = undefined;
  }
}
