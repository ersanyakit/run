import { metersFromFarmPoint, offsetFarmPoint, pointInFarmBounds, pointInFarmPolygon, type FarmBounds, type FarmPolygon } from './farmFootprint';

type Point = [number, number];
type Location = { lat: number; lng: number };

interface PlantSite {
  east: number;
  north: number;
  row: number;
  col: number;
}

export interface CropBedOptions {
  maxPlants?: number;
  insideOnly?: boolean;
  overview?: boolean;
}

export interface CropBeds {
  angle: number;
  spacing: number;
  soilSpacing: number;
  phase: number;
  plants: PlantSite[];
  scale: number;
  largeField: boolean;
}

const LARGE_FIELD_SPACING = 30;
export const FIELD_PLANT_BUDGET = 128;
export const OVERVIEW_PLANT_BUDGET = 48;
const PLANT_SCALE = 0.5;
const PLANT_MARGIN = 7.5 * PLANT_SCALE;
const STAGGER = 0.22;

export function getCropBeds(
  origin: Location,
  bounds: FarmBounds,
  areaM2: number,
  footprint?: FarmPolygon,
  options?: CropBedOptions,
): CropBeds {
  const size = Math.sqrt(areaM2);
  if (!footprint) {
    const spacing = size * 0.222;
    const plants = Array.from({ length: options?.maxPlants === 0 ? 0 : 4 }, (_, row) =>
      Array.from({ length: 4 }, (_, col) => ({
        east: (col - 1.5) * spacing + (row % 2 ? 0.05 : -0.05) * spacing,
        north: (row - 1.5) * spacing,
        row,
        col,
      }))).flat();
    return {
      angle: 0, spacing, soilSpacing: spacing, phase: -1.5 * spacing, plants, scale: PLANT_SCALE, largeField: false,
    };
  }

  // Follow the longer direction of the field, including bends and angled parcels.
  const boundary = footprint[0].map(([lng, lat]) => metersFromFarmPoint(origin, lng, lat));
  let east2 = 0, north2 = 0, cross = 0;
  for (let i = 1; i < boundary.length; i++) {
    const [x, y] = boundary[i - 1];
    const [u, v] = boundary[i];
    const length = Math.hypot(u - x, v - y);
    const east = (x + u) / 2;
    const north = (y + v) / 2;
    east2 += length * east * east;
    north2 += length * north * north;
    cross += length * east * north;
  }
  const angle = Math.hypot(east2 - north2, 2 * cross) > (east2 + north2) * 0.12
    ? Math.atan2(2 * cross, east2 - north2) / 2 : 0;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const bedSpacing = size / 6.5;

  if (bedSpacing > LARGE_FIELD_SPACING) {
    // Reuse a grid anchored at the plot origin throughout the visible area.
    const [[south, west], [north, east]] = bounds;
    const corners: Point[] = [[west, south], [west, north], [east, south], [east, north]];
    const rotated = corners.map(([lng, lat]) => {
      const [x, y] = metersFromFarmPoint(origin, lng, lat);
      return [x * cos + y * sin, -x * sin + y * cos] as const;
    });
    const minU = Math.min(...rotated.map(point => point[0])), maxU = Math.max(...rotated.map(point => point[0]));
    const minV = Math.min(...rotated.map(point => point[1])), maxV = Math.max(...rotated.map(point => point[1]));
    const spanU = Math.max(1, maxU - minU);
    const spanV = Math.max(1, maxV - minV);
    const soilSpacing = Math.max(4, Math.min(14, Math.sqrt(spanU * spanV) / 3500));
    const maxPlants = Math.max(0, options?.maxPlants ?? (options?.overview ? OVERVIEW_PLANT_BUDGET : FIELD_PLANT_BUDGET));
    if (!maxPlants) return { angle, spacing: soilSpacing, soilSpacing, phase: 0, plants: [], scale: PLANT_SCALE, largeField: true };
    const insideOnly = Boolean(options?.insideOnly);
    // Allow for the corners and gaps of an irregular boundary, then cap the
    // accepted sites. Quantized pitches keep rows stable during small pans.
    const sampleBudget = maxPlants * (options?.overview ? 4 : 2);
    const sitesPerAxis = Math.max(1, Math.floor(Math.sqrt(sampleBudget)) - 1);
    const desiredPitch = Math.max(soilSpacing, spanU / (sitesPerAxis * 0.9), spanV / sitesPerAxis);
    const pitch = 8 * 1.25 ** Math.max(0, Math.ceil(Math.log(desiredPitch / 8) / Math.log(1.25)));
    const scale = options?.overview ? Math.max(PLANT_SCALE, pitch * 0.036) : PLANT_SCALE;
    const margin = options?.overview ? 8 * scale : PLANT_MARGIN;
    const plants: PlantSite[] = [];
    for (let row = Math.ceil(minV / pitch); row <= Math.floor(maxV / pitch); row++) {
      const v = row * pitch;
      for (let col = Math.ceil(minU / (pitch * 0.9)); col <= Math.floor(maxU / (pitch * 0.9)); col++) {
        const u = (col + (row % 2) * STAGGER) * pitch * 0.9;
        const eastward = u * cos - v * sin;
        const northward = u * sin + v * cos;
        const point = offsetFarmPoint(origin, eastward, northward);
        if (!pointInFarmBounds(point.lng, point.lat, bounds)) continue;
        if (insideOnly) {
          const inside = [[0, 0], [-margin, 0], [margin, 0], [0, -margin], [0, margin]].every(([dx, dy]) => {
            const edge = offsetFarmPoint(origin, eastward + dx, northward + dy);
            return pointInFarmPolygon(edge.lng, edge.lat, footprint);
          });
          if (!inside) continue;
        }
        plants.push({ east: eastward, north: northward, row, col });
      }
    }
    const visiblePlants = plants.length <= maxPlants ? plants
      : Array.from({ length: maxPlants }, (_, index) => plants[Math.floor(index * plants.length / maxPlants)]);
    return { angle, spacing: pitch, soilSpacing, phase: 0, plants: visiblePlants, scale, largeField: true };
  }

  const [[south, west], [north, east]] = bounds;
  const corners: Point[] = [[west, south], [west, north], [east, south], [east, north]];
  const bedExtent = corners.map(([lng, lat]) => {
    const [x, y] = metersFromFarmPoint(origin, lng, lat);
    return [x * cos + y * sin, -x * sin + y * cos];
  });
  const along = bedExtent.map(point => point[0]);
  const across = bedExtent.map(point => point[1]);
  const spacing = bedSpacing;
  const plantSpacing = spacing * 0.9;
  const margin = Math.max(spacing * 0.24, PLANT_MARGIN);
  const plants: PlantSite[] = [];
  if (options?.maxPlants === 0) return { angle, spacing, soilSpacing: spacing, phase: 0, plants, scale: PLANT_SCALE, largeField: false };
  for (let row = Math.ceil(Math.min(...across) / spacing); row <= Math.floor(Math.max(...across) / spacing); row++) {
    const v = row * spacing;
    for (let col = Math.ceil(Math.min(...along) / plantSpacing); col <= Math.floor(Math.max(...along) / plantSpacing); col++) {
      const u = (col + (row % 2) * STAGGER) * plantSpacing;
      const eastward = u * cos - v * sin;
      const northward = u * sin + v * cos;
      const inside = [[0, 0], [-margin, 0], [margin, 0], [0, -margin], [0, margin]].every(([dx, dy]) => {
        const point = offsetFarmPoint(origin, eastward + dx, northward + dy);
        return pointInFarmPolygon(point.lng, point.lat, footprint);
      });
      if (inside) plants.push({ east: eastward, north: northward, row, col });
    }
  }
  if (!plants.length && pointInFarmPolygon(origin.lng, origin.lat, footprint)) {
    plants.push({ east: 0, north: 0, row: 0, col: 0 });
  }
  return { angle, spacing, soilSpacing: spacing, phase: 0, plants, scale: PLANT_SCALE, largeField: false };
}
