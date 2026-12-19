import { FarmPlot } from './economy';
import { GEO_CELL_LAT_STEP, GEO_CELL_LNG_STEP } from './geo';
import { getCropStage, getPepperVariety } from './peppers';

export type OsmPixelCategory =
  | 'water'
  | 'park'
  | 'highway'
  | 'road'
  | 'building'
  | 'land'
  | 'ink';

/**
 * Stable structural fingerprint for map-relevant plot properties.
 * Changes at crop stage boundaries, where the visible field texture updates.
 */
export function getPlotsMapKey(plots: (FarmPlot | null)[]): string {
  return plots
    .map((p) =>
      p
        ? `${p.slotIndex}:${p.tierId}:${p.level}:${Math.floor(p.stakedPepper)}:${
            p.fertilizerHoursRemaining > 0 ? 1 : 0
          }:${p.geo?.lat ?? ''}:${p.geo?.lng ?? ''}:${p.geo?.areaM2 ?? ''}:${p.geo?.region?.id ?? p.geo?.footprint?.map(ring => ring.join(';')).join('/') ?? ''}:${getPepperVariety(p.pepperVariety)}:${getCropStage(p).level}`
        : '_'
    )
    .join('|');
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygonRings(lng: number, lat: number, rings: number[][][]): boolean {
  if (!rings.length || !pointInRing(lng, lat, rings[0])) return false;
  // Exclude interior islands (holes)
  for (let r = 1; r < rings.length; r++) {
    if (pointInRing(lng, lat, rings[r])) return false;
  }
  return true;
}

export interface SimpleGeoJsonGeometry {
  type: string;
  coordinates: unknown;
}

/**
 * Exact WGS84 point-in-polygon test against MapLibre vector water features (Polygon & MultiPolygon).
 */
export function isLngLatInWaterPolygons(
  lng: number,
  lat: number,
  geometries: SimpleGeoJsonGeometry[]
): boolean {
  for (const geom of geometries) {
    if (geom.type === 'Polygon') {
      const rings = geom.coordinates as number[][][];
      if (pointInPolygonRings(lng, lat, rings)) return true;
    } else if (geom.type === 'MultiPolygon') {
      const polys = geom.coordinates as number[][][][];
      for (const rings of polys) {
        if (pointInPolygonRings(lng, lat, rings)) return true;
      }
    }
  }
  return false;
}

/**
 * Classifies an OpenStreetMap Standard tile pixel into semantic terrain classes
 * so water stays crystal cerulean while urban concrete becomes sunlit emerald farmland.
 */
export function classifyOsmPixel(r: number, g: number, b: number): OsmPixelCategory {
  // 1. Sea, rivers, lakes, canals (#aad3df and coastal AA pixels)
  if (b - r >= 16 && g - r >= 10 && b >= g - 2 && b >= 145) {
    return 'water';
  }

  // 2. Parks, forests, meadows, orchards (#cdebb0, #add19e, #a5d58b)
  if (g - r >= 10 && g >= b + 4) {
    return 'park';
  }

  // 3. Motorways, primary & secondary arteries (#e892a2, #f9b29c, #fcd6a4, #f7fabf)
  if (r >= 220 && Math.max(r, g) - b >= 32 && g > 125) {
    return 'highway';
  }

  // 4. White residential streets & crisp pathways
  if (r >= 245 && g >= 245 && b >= 245) {
    return 'road';
  }

  const luma = 0.299 * r + 0.587 * g + 0.114 * b;

  // 5. Dark text labels, railways, road casings
  if (luma < 135) {
    return 'ink';
  }

  // 6. Urban buildings & grey concrete blocks (#d9d0c9, #c8beb5)
  if (luma < 228) {
    return 'building';
  }

  // 7. Standard land background (#f2efe9, #ededed)
  return 'land';
}

/**
 * Transforms an entire 256x256 OSM ImageData buffer into a vibrant Pokemon GO-inspired
 * sunlit farmland & crystal waterway tile, returning a 65536-byte water mask (1 = water).
 */
export function stylizeOsmTileToPokemonGo(
  data: Uint8ClampedArray,
  tileX: number,
  tileY: number,
  zoom: number
): Uint8Array {
  const size = 256;
  const waterMask = new Uint8Array(size * size);
  const worldTiles = Math.pow(2, zoom);
  const worldPixelSize = size * worldTiles;
  const baseWorldX = tileX * size;
  const baseWorldY = tileY * size;
  const showParcels = zoom >= 14;
  const showCropRows = zoom >= 15;

  // Precompute latitude per scanline (256 trig calls instead of 65,536)
  const rowLat = new Float64Array(size);
  const rowGeoIdx = new Int32Array(size);
  const rowGeoFrac = new Float64Array(size);
  if (showParcels) {
    for (let py = 0; py < size; py++) {
      const n = Math.PI - (2 * Math.PI * (baseWorldY + py)) / worldPixelSize;
      const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
      rowLat[py] = lat;
      const gRow = Math.round(lat / GEO_CELL_LAT_STEP);
      rowGeoIdx[py] = gRow;
      // Normalized [0..1) south-to-north coordinate within the geo cell
      rowGeoFrac[py] = (lat - (gRow - 0.5) * GEO_CELL_LAT_STEP) / GEO_CELL_LAT_STEP;
    }
  }

  for (let py = 0; py < size; py++) {
    const gRow = rowGeoIdx[py];
    const v = rowGeoFrac[py];
    const isRowBorder = showParcels && (v < 0.025 || v > 0.975);
    const cropWave = showCropRows ? Math.sin(v * Math.PI * 10) * 5.5 : 0;
    const waterShimmer = Math.sin((baseWorldY + py) * 0.22) * 5;

    for (let px = 0; px < size; px++) {
      const pIdx = py * size + px;
      const i = pIdx * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      const cat = classifyOsmPixel(r, g, b);

      if (cat === 'water') {
        waterMask[pIdx] = 1;
        // Vibrant Pokemon GO cerulean-turquoise sea & rivers
        data[i] = Math.max(0, Math.min(255, 42 + waterShimmer * 0.6));
        data[i + 1] = Math.max(0, Math.min(255, 186 + waterShimmer));
        data[i + 2] = Math.max(0, Math.min(255, 246 + waterShimmer * 0.5));
        data[i + 3] = 255;
        continue;
      }

      let outR = 114;
      let outG = 222;
      let outB = 102;
      let applyFarmTexture = false;

      if (cat === 'park') {
        // Lush deep emerald park
        outR = 58;
        outG = 191;
        outB = 86;
        applyFarmTexture = true;
      } else if (cat === 'highway') {
        // Sunlit warm golden main road
        outR = 253;
        outG = 232;
        outB = 148;
      } else if (cat === 'road') {
        // Crisp Pokemon GO sunlit mint-ivory walkway
        outR = 236;
        outG = 249;
        outB = 214;
      } else if (cat === 'ink') {
        // Soften black text & road outlines into clean emerald border
        outR = 68;
        outG = 172;
        outB = 82;
      } else if (cat === 'building') {
        // Stylized sunlit pasture patch replacing urban concrete blocks
        outR = 92;
        outG = 204;
        outB = 88;
        applyFarmTexture = true;
      } else {
        // Sunlit vibrant meadow farmland base (#74de66)
        outR = 116;
        outG = 222;
        outB = 102;
        applyFarmTexture = true;
      }

      if (showParcels && applyFarmTexture) {
        const lng = ((baseWorldX + px) / worldPixelSize) * 360 - 180;
        const gCol = Math.round(lng / GEO_CELL_LNG_STEP);
        const u = (lng - (gCol - 0.5) * GEO_CELL_LNG_STEP) / GEO_CELL_LNG_STEP;

        // Subtle sunlit farmland checkerboard per geo parcel
        const checkerDelta = (Math.abs(gRow + gCol) & 1) === 0 ? 6 : -5;
        const isColBorder = u < 0.022 || u > 0.978;
        const borderBoost = isRowBorder || isColBorder ? 15 : 0;
        const delta = checkerDelta + cropWave + borderBoost;

        outR = Math.max(0, Math.min(255, outR + delta * 0.75));
        outG = Math.max(0, Math.min(255, outG + delta));
        outB = Math.max(0, Math.min(255, outB + delta * 0.6));
      }

      data[i] = outR;
      data[i + 1] = outG;
      data[i + 2] = outB;
      data[i + 3] = 255;
    }
  }

  return waterMask;
}
