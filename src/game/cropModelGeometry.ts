import { createCropMesh, type CropFruit, type CropModelPlot } from './cropModels';
import { FRUIT_ATLAS_ANCHOR_Y, FRUIT_ATLAS_COLUMNS, FRUIT_ATLAS_ROWS, FRUIT_ATLAS_VARIETIES } from './cropIllustration';

export const STRIDE = 8;
const QUAD = [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]] as const;
export type CropExtent = [east: number, south: number, height: number];

export function buildCropVertices(plot: CropModelPlot, textured: boolean) {
  const fruits: CropFruit[] = [];
  const mesh = createCropMesh(plot, textured ? fruit => fruits.push(fruit) : undefined);
  const meshCount = mesh.length / 6;
  const fruitCount = fruits.length * QUAD.length;
  const vertices = new Float32Array((meshCount + fruitCount) * STRIDE);
  const extent: CropExtent = [0, 0, 0];
  for (let index = 0; index < meshCount; index++) {
    const source = index * 6;
    const target = index * STRIDE;
    for (let component = 0; component < 6; component++) vertices[target + component] = mesh[source + component];
    extent[0] = Math.max(extent[0], Math.abs(mesh[source]));
    extent[1] = Math.max(extent[1], Math.abs(mesh[source + 1]));
    extent[2] = Math.max(extent[2], Math.abs(mesh[source + 2]));
  }

  const varietyIndex = FRUIT_ATLAS_VARIETIES.indexOf(plot.variety);
  let offset = meshCount * STRIDE;
  for (const fruit of fruits) {
    const tile = varietyIndex + (fruit.ripe ? FRUIT_ATLAS_VARIETIES.length : 0);
    const lean = fruit.laidDown ? Math.PI / 2.3 : fruit.mirrored ? -0.13 : 0.13;
    const cos = Math.cos(lean);
    const sin = Math.sin(lean);
    // Billboards rotate with the camera, so include their maximum reach on each axis.
    const reach = fruit.size * 1.1;
    extent[0] = Math.max(extent[0], Math.abs(fruit.x) + reach);
    extent[1] = Math.max(extent[1], Math.abs(fruit.y) + reach);
    extent[2] = Math.max(extent[2], Math.abs(fruit.top) + reach);
    for (const [u, v] of QUAD) {
      const x = (u - 0.5) * fruit.size;
      const z = (FRUIT_ATLAS_ANCHOR_Y - v) * fruit.size;
      vertices.set([
        fruit.x, fruit.y, fruit.top,
        ((tile % FRUIT_ATLAS_COLUMNS) + (fruit.mirrored ? 1 - u : u)) / FRUIT_ATLAS_COLUMNS,
        (Math.floor(tile / FRUIT_ATLAS_COLUMNS) + v) / FRUIT_ATLAS_ROWS, 0,
        x * cos - z * sin, x * sin + z * cos,
      ], offset);
      offset += STRIDE;
    }
  }
  return { vertices, meshCount, fruitCount, extent };
}

