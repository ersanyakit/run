import { angleDelta } from '../game/streets';
import { walkDelta } from '../game/walking';
import type { RunnerPath } from './runnerPath';

const step = .5;
const offset = 3.2;
const range = 38;
const radius = 5;
export const runIn = 6;

export function guideGeometry(path: RunnerPath, requested: number | undefined, travelled: number) {
  // Sample on a fixed distance grid so the bend and chevrons stay put as the
  // camera approaches. Only the copy used by forecast advances.
  const route = path.forecast(requested);
  const origin = path.position;
  const samples: { x: number; y: number; heading: number }[] = [];
  const first = Math.ceil(travelled / step) * step;
  // Extend along the incoming street behind the runner. The visible bend
  // keeps its full radius even on the last frame before a turn.
  for (let i = -runIn / step; i < 0; i++) {
    const d = first - travelled + i * step;
    samples.push({ x: d * Math.sin(path.heading), y: -d * Math.cos(path.heading), heading: path.heading });
  }
  let turn = 0;
  for (let i = 0; i <= range / step; i++) {
    const { point, heading } = route(first - travelled + i * step);
    const previous = samples.at(-1)?.heading ?? path.heading;
    const change = angleDelta(heading - previous);
    // A guide ends before a hairpin or the next turn in the opposite
    // direction. Folding the strip back on itself would reverse its arrows.
    if (Math.abs(change) > 2.65 || (turn && Math.sign(turn) * change < -.45)) break;
    const delta = angleDelta(heading - path.heading);
    if (!turn && Math.abs(delta) > .4) turn = Math.sign(delta);
    const { east, north } = walkDelta(origin, point);
    samples.push({ x: east, y: -north, heading });
  }
  if (samples.length < runIn / step + 5) return;
  const side = -(turn || Math.sign(requested ?? 0) || 1);
  const vertices = new Float32Array(samples.length * 2 * 4);
  let length = first - runIn;
  let lastX = 0, lastY = 0;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    // Rotate the road normal progressively around a corner, extending the
    // outside edge into an arc instead of cutting diagonally across a street.
    let angle = p.heading, x = p.x, y = p.y;
    for (let j = -radius; j <= radius; j++) {
      const sample = samples[Math.max(0, Math.min(samples.length - 1, i + j))];
      const weight = 1 / (radius * 2 + 1);
      angle += angleDelta(sample.heading - p.heading) * weight;
      x += (sample.x - p.x) * weight;
      y += (sample.y - p.y) * weight;
    }
    x += side * offset * Math.cos(angle);
    y += side * offset * Math.sin(angle);
    if (i) length += Math.hypot(x - lastX, y - lastY);
    lastX = x;
    lastY = y;
    const base = i * 8;
    vertices[base] = vertices[base + 4] = x;
    vertices[base + 1] = vertices[base + 5] = y;
    vertices[base + 2] = .07;
    vertices[base + 6] = 1.86;
    vertices[base + 3] = vertices[base + 7] = length;
  }
  return { origin, heading: path.heading, vertices, end: length };
}
