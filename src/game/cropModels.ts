import type { GeoCell } from './geo';
import { EARTH_RADIUS_METERS, offsetFarmPoint, type FarmPolygon } from './farmFootprint';
import { getCropBeds } from './cropBeds';
import { CROP_INK, CROP_LEAF_LIGHT, CROP_LEAF_SHADE, CROP_STEM } from './cropIllustration';
import { PEPPERS, PepperVariety } from './peppers';
import type { CropStage } from './peppers';

type Vertex = [number, number, number];
type Color = [number, number, number];
type Ring = Vertex[];
type PepperProfile = (typeof PEPPERS)[PepperVariety];

const REGION_CRATE_SCALE = 0.5;
const RAD = Math.PI / 180;

function rgb(hex: string): Color {
  const number = Number.parseInt(hex.slice(1), 16);
  return [(number >> 16) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255];
}

function ring(x: number, y: number, z: number, width: number, depth: number, sides: number, ribs = 0): Ring {
  return Array.from({ length: sides }, (_, index) => {
    const angle = index * Math.PI * 2 / sides;
    const radius = 1 + ribs * Math.cos(4 * angle);
    return [x + Math.cos(angle) * width * radius, y + Math.sin(angle) * depth * radius, z];
  });
}

const FRUIT_PROFILES: Record<PepperProfile['shape'], { rim: number; ribs: number; rings: [number, number][] }> = {
  tapered: { rim: 18, ribs: 0.035, rings: [[0, 0.26], [0.07, 0.72], [0.16, 0.96], [0.28, 1], [0.47, 0.82], [0.64, 0.57], [0.82, 0.3], [0.95, 0.13], [1, 0.02]] },
  oval: { rim: 18, ribs: 0.025, rings: [[0, 0.23], [0.06, 0.68], [0.15, 0.94], [0.32, 1], [0.59, 0.86], [0.79, 0.68], [0.91, 0.48], [0.98, 0.23], [1, 0.05]] },
  blocky: { rim: 24, ribs: 0.17, rings: [[0, 0.38], [0.05, 0.69], [0.14, 0.96], [0.28, 1], [0.58, 0.93], [0.81, 0.88], [0.91, 0.78], [0.98, 0.6], [1, 0.4]] },
  lantern: { rim: 20, ribs: 0.14, rings: [[0, 0.18], [0.09, 0.56], [0.19, 0.94], [0.35, 1], [0.51, 0.83], [0.66, 0.76], [0.81, 0.53], [0.94, 0.26], [1, 0.08]] },
};

export interface CropModelPlot {
  cell: GeoCell;
  areaM2: number;
  footprint?: FarmPolygon;
  variety: PepperVariety;
  stage: CropStage;
  slot: number;
  overviewZoom?: number;
}

export interface CropFruit {
  x: number;
  y: number;
  top: number;
  size: number;
  ripe: boolean;
  mirrored: boolean;
  laidDown: boolean;
}

export function createCropMesh({ cell, areaM2, footprint, variety, stage, overviewZoom }: CropModelPlot, drawFruitSprite?: (fruit: CropFruit) => void): Float32Array {
  const level = stage.level;
  const overview = overviewZoom !== undefined;
  if (level < 3 && !overview) return new Float32Array();

  const vertices: number[] = [];
  const pepper = PEPPERS[variety];
  const foliage = rgb(pepper.foliage);
  const ink = rgb(CROP_INK);
  const leafLight = rgb(CROP_LEAF_LIGHT);
  const leafShade = rgb(CROP_LEAF_SHADE);
  const stemColor = rgb(CROP_STEM);
  const origin = { lat: cell.centerLat, lng: cell.centerLng };
  const { scale, plants, largeField } = getCropBeds(origin, cell.bounds, areaM2, footprint, { insideOnly: true, overview });
  const mercatorY = (lat: number) => Math.asinh(Math.tan(lat * RAD));
  const originY = mercatorY(origin.lat);
  const metersPerRadian = EARTH_RADIUS_METERS * Math.cos(origin.lat * RAD);
  const southAt = (north: number) => {
    const { lat } = offsetFarmPoint(origin, 0, north);
    return (originY - mercatorY(lat)) * metersPerRadian;
  };

  function vertex([x, y, z]: Vertex, color: Color) {
    vertices.push(x * scale, y * scale, z * scale, ...color);
  }

  function triangle(a: Vertex, b: Vertex, c: Vertex, color: Color) {
    vertex(a, color);
    vertex(b, color);
    vertex(c, color);
  }

  function surface(rings: Ring[], color: Color, gloss = color) {
    const count = rings[0].length;
    const shades = Array.from({ length: count }, (_, segment) => {
      const angle = segment * 2 * Math.PI / count + 0.66;
      const light = Math.cos(angle);
      if (light > 0.74) return gloss;
      if (light > -0.18) return color;
      return color.map((channel, i) => channel * 0.52 + ink[i] * 0.48) as Color;
    });
    for (let tier = 0; tier < rings.length - 1; tier++) {
      const upper = rings[tier];
      const lower = rings[tier + 1];
      for (let segment = 0; segment < count; segment++) {
        const next = (segment + 1) % count;
        triangle(upper[segment], upper[next], lower[segment], shades[segment]);
        triangle(upper[next], lower[next], lower[segment], shades[segment]);
      }
    }
    for (const end of [rings[0], rings[rings.length - 1]]) {
      for (let segment = 1; segment < count - 1; segment++) {
        triangle(end[0], end[segment], end[segment + 1], color);
      }
    }
  }

  function leaf(x: number, y: number, z: number, angle: number, length: number, width: number, lift: number, color: Color, shade = leafShade) {
    const point = (distance: number, flank: number, height: number): Vertex => [
      x + Math.cos(angle) * distance - Math.sin(angle) * flank,
      y + Math.sin(angle) * distance + Math.cos(angle) * flank,
      z + height,
    ];
    const base = point(0, 0, 0);
    const tip = point(length, -width * 0.26, lift * 1.18);
    const ridge = point(length * 0.46, 0, lift + width * 0.22);
    if (overview) {
      const outline = [
        base, point(length * 0.3, width, lift * 0.68), point(length * 0.66, width * 0.72, lift),
        tip, point(length * 0.64, -width * 0.67, lift * 0.6), point(length * 0.26, -width * 0.7, lift * 0.25),
      ];
      for (let i = 0; i < outline.length; i++) {
        triangle(ridge, outline[i], outline[(i + 1) % outline.length], i < 3 ? color : shade);
      }
      return;
    }
    const outline = [
      base, point(length * 0.17, width * 0.72, lift * 0.4),
      point(length * 0.34, width, lift * 0.7), point(length * 0.55, width * 0.93, lift * 0.81),
      point(length * 0.79, width * 0.48, lift * 0.97), tip,
      point(length * 0.8, -width * 0.55, lift * 0.77), point(length * 0.59, -width * 0.75, lift * 0.52),
      point(length * 0.36, -width * 0.8, lift * 0.26), point(length * 0.16, -width * 0.53, lift * 0.12),
    ];
    const interior = outline.map(p => p.map((coord, axis) => coord + (ridge[axis] - coord) * 0.18) as Vertex);
    for (let i = 0; i < outline.length; i++) {
      const next = (i + 1) % outline.length;
      triangle(outline[i], outline[next], interior[i], ink);
      triangle(outline[next], interior[next], interior[i], ink);
      triangle(ridge, interior[i], interior[next], i < 5 ? color : shade);
    }
  }

  function fruit(x: number, y: number, top: number, angle: number, size: number, ripe: boolean, lying = false) {
    if (drawFruitSprite) {
      drawFruitSprite({
        x: x * scale,
        y: y * scale,
        top: (top + (lying ? 3 : 1.6)) * scale,
        size: (10 + 0.38 * pepper.length) * size * scale,
        ripe,
        mirrored: Math.cos(angle) < 0,
        laidDown: lying,
      });
      return;
    }
    const profile = FRUIT_PROFILES[pepper.shape];
    const width = (0.65 + 0.66 * pepper.width) * size;
    const length = (3.5 + 0.76 * pepper.length) * size * (pepper.shape === 'blocky' ? 0.8 : 1);
    const curve = length * (pepper.shape === 'tapered' ? 0.52 : 0.12);
    const body = profile.rings.map(([position, radius]) => {
      const drift = lying ? length * position * 0.78 : curve * position ** 1.6;
      const z = top - length * position * (lying ? 0.16 : 0.83);
      return ring(x + drift * Math.cos(angle), y + drift * Math.sin(angle), z,
        width * radius, width * radius * (lying ? 0.68 : 0.83), profile.rim, profile.ribs);
    });
    surface(body, rgb(ripe ? pepper.fruit : '#82ad53'), rgb(ripe ? pepper.highlight : '#c8db70'));

    const calyxSize = Math.max(1, width * 0.48);
    for (let point = 0; point < 4; point++) {
      leaf(x, y, top + 0.25, angle + point * Math.PI / 2, calyxSize, calyxSize * 0.23,
        -0.8 * size, stemColor);
    }
    surface([
      ring(x - Math.cos(angle) * 2.3 * size, y - Math.sin(angle) * 2.3 * size, top + 3.2 * size, 0.62 * size, 0.65 * size, 6),
      ring(x - Math.cos(angle) * 0.45 * size, y - Math.sin(angle) * 0.45 * size, top + 1.9 * size, 0.76 * size, 0.66 * size, 6),
      ring(x, y, top - 0.3 * size, 0.87 * size, 0.75 * size, 6),
    ], stemColor, leafLight);
  }

  function crate(x: number, y: number, size: number) {
    surface([
      ring(x, y, 3.8 * size, 13 * size, 13 * size, 4),
      ring(x, y, 0, 11 * size, 11 * size, 4),
    ], rgb('#c47c49'), rgb('#ffc36f'));
    for (const [dx, dy, angle] of [[-5, -3, 0.2], [1, -5, 0.9], [4, 2, 2.9]]) {
      fruit(x + dx * size, y + dy * size, 6.1 * size, angle, 0.68 * size, true, true);
    }
  }

  if (level === 12) {
    if (!largeField) {
      crate(0, 0, 1);
      return new Float32Array(vertices);
    }
    // Harvested region fields keep crates scattered over the planting rows.
    for (const plant of plants) {
      if ((plant.row + plant.col) % 2) continue;
      crate(plant.east / scale, southAt(plant.north) / scale, REGION_CRATE_SCALE);
    }
    return new Float32Array(vertices);
  }

  if (level < 3) {
    for (const plant of plants) {
      const x = plant.east / scale;
      const y = southAt(plant.north) / scale;
      if (level === 1) {
        surface([ring(x, y, 1.1, 2.5, 1.8, 6), ring(x, y, 0, 2.8, 2, 6)], rgb('#c9aa75'));
      } else {
        const direction = plant.col * 0.7 + plant.row * 0.2;
        leaf(x, y, 0.6, direction, 4.1, 1.4, 1.8, leafLight);
        leaf(x, y, 0.6, direction + 2.7, 3.8, 1.2, 1.4, foliage);
      }
    }
    return new Float32Array(vertices);
  }

  const plantSize = level === 3 ? 0.4 : level === 4 ? 0.63 : 1;
  for (const plant of plants) {
    const x = plant.east / scale;
    const y = southAt(plant.north) / scale;
    const side = (plant.row + plant.col) & 1;
    const angle = side * 2.5 + plant.col * 0.73 + plant.row * 0.21;
    const vigor = plantSize;
    const trunkTop = (level >= 8 ? 21 : 14) * vigor;
    function stemAt(height: number): Vertex {
      const progress = Math.min(1, height / trunkTop);
      const bend = (Math.sin(progress * Math.PI * 2) * 1.65 + progress * 2.3) * vigor;
      return [x + Math.cos(angle) * bend, y + Math.sin(angle) * bend, height];
    }
    const stemTiers = overview ? [0, 0.33, 0.66, 1] : [0, 0.2, 0.42, 0.64, 0.82, 1];
    surface(stemTiers.map(progress => {
      const [stemX, stemY, z] = stemAt(trunkTop * progress);
      const radius = (1.25 - 0.83 * progress) * vigor;
      return ring(stemX, stemY, z, radius, radius * 0.86, overview ? 5 : 7);
    }), stemColor, leafLight);

    const branches = level === 3 ? 2 : level === 4 ? 3 : level >= 8 ? 7 : 5;
    for (let branch = 0; branch < branches; branch++) {
      const height = plantSize * (level >= 8 ? 6.7 + branch * 2.36 : 3.6 + branch * 1.83);
      const direction = angle + branch * 2.37;
      const [stemX, stemY] = stemAt(height);
      leaf(stemX, stemY, height, direction, vigor * (10.2 - branch * 0.58), vigor * (3.75 - branch * 0.21),
        vigor * (1.15 + branch * 0.55), branch % 3 === 0 ? leafLight : foliage);
      if (level >= 5 && branch >= 2) {
        const fork = vigor * 1.05;
        leaf(stemX + Math.cos(direction) * fork, stemY + Math.sin(direction) * fork, height + vigor,
          direction + (branch % 2 ? 0.84 : -0.92), vigor * (6.3 - branch * 0.34),
          vigor * 2.05, vigor * (1.7 + branch * 0.21), branch % 2 ? foliage : leafLight);
      }
    }

    if (level === 6 || level === 7) {
      const open = level === 7;
      const blossom = rgb(variety === PepperVariety.Purple ? '#eacbff' : '#fff2c6');
      const [stemX, stemY, top] = stemAt(trunkTop);
      if (open) {
        for (let petal = 0; petal < 5; petal++) leaf(stemX, stemY, top, petal * 1.256, 2.7, 1.2, 0.9, blossom, rgb('#ecab9a'));
      }
      surface([ring(stemX, stemY, top + 1, 0.9, 0.8, 6), ring(stemX, stemY, top - 0.5, 1.3, 1.2, 6)], rgb(open ? '#f0bd43' : '#bbcc64'));
    }

    if (level >= 8) {
      const size = level === 8 ? 0.36 : level === 9 ? 0.58 : 0.76;
      const ripe = level === 11 || (level === 10 && side === 1);
      function hangingFruit(height: number, direction: number, reach: number, fruitSize: number, isRipe: boolean) {
        const [stemX, stemY] = stemAt(height);
        const dx = Math.cos(direction) * reach;
        const dy = Math.sin(direction) * reach;
        surface([
          ring(stemX, stemY, height, 0.42, 0.34, 5),
          ring(stemX + dx * 0.55, stemY + dy * 0.55, height + 0.95, 0.34, 0.3, 5),
          ring(stemX + dx, stemY + dy, height - 0.2, 0.26, 0.22, 5),
        ], stemColor, leafLight);
        fruit(stemX + dx, stemY + dy, height - 1.7, direction, fruitSize, isRipe);
      }
      hangingFruit(16.9, angle, 5.4, size, ripe);
      if (level >= 10) {
        hangingFruit(14.4, angle + 2.65, 4.5, size * 0.7, level === 11 || !ripe);
      }
    }
  }

  return new Float32Array(vertices);
}
