import { metersFromFarmPoint, offsetFarmPoint, type FarmPolygon } from './farmFootprint';
import { getCropBeds } from './cropBeds';
import { CROP_INK, drawCropIllustration, drawFruitBadge } from './cropIllustration';
import type { CropModelPlot } from './cropModels';
import type { CropStage, PepperVariety } from './peppers';

const drawings = new Map<string, string>();

function getDrawing(key: string, width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const cached = drawings.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  draw(ctx);
  const url = canvas.toDataURL();
  drawings.set(key, url);
  return url;
}

export function getFruitBadge(variety: PepperVariety): string | undefined {
  return getDrawing(variety, 96, 96, ctx => drawFruitBadge(ctx, variety));
}

export function getCropArtwork(variety: PepperVariety, stage: CropStage): string | undefined {
  const key = `${stage.level <= 2 ? '' : variety}:${stage.level}`;
  return getDrawing(key, 288, 240, ctx => drawCropIllustration(ctx, variety, stage.level));
}

function soilGrain(x: number, y: number): number {
  const seed = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  return ((Math.imul(seed ^ (seed >>> 13), 1274126177) >>> 16) & 255) / 255 - 0.5;
}

export function drawCropGround(plot: CropModelPlot, polygon: FarmPolygon): HTMLCanvasElement {
  const { cell, areaM2, footprint, stage } = plot;
  const [[south, west], [north, east]] = cell.bounds;
  const origin = { lng: cell.centerLng, lat: cell.centerLat };
  // Once the crop stands in 3D the ground only needs furrows and its layout,
  // so skip laying out thousands of 2D planting sites on region-scale fields.
  const beds = getCropBeds(origin, cell.bounds, areaM2, footprint, {
    maxPlants: stage.level >= 3 ? 0 : undefined,
    insideOnly: true,
  });
  const [left, bottom] = metersFromFarmPoint(origin, west, south);
  const [right, top] = metersFromFarmPoint(origin, east, north);
  const width = right - left;
  const height = top - bottom;
  const canvas = document.createElement('canvas');
  const resolution = Math.min(512, Math.max(232, Math.round(Math.sqrt(areaM2) * 4.5)));
  const density = resolution / Math.max(width, height);
  canvas.width = Math.max(64, Math.round(width * density));
  canvas.height = Math.max(64, Math.round(height * density));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const mercator = (lat: number) => Math.asinh(Math.tan(lat * Math.PI / 180));
  const northMercator = mercator(north);
  const spanMercator = northMercator - mercator(south);
  const soil = document.createElement('canvas');
  soil.width = canvas.width;
  soil.height = canvas.height;
  const soilContext = soil.getContext('2d');
  if (!soilContext) return canvas;
  const image = soilContext.createImageData(soil.width, soil.height);
  const cos = Math.cos(beds.angle);
  const sin = Math.sin(beds.angle);
  const harvested = stage.level === 12;
  // Whole-region fields keep fine soil furrows; their beds come from getCropBeds.
  const { largeField } = beds;
  const textureSpacing = largeField ? beds.soilSpacing : Math.min(beds.spacing, 8);

  for (let y = 0, index = 0; y < soil.height; y++) {
    const n = top - (y + 0.5) * height / soil.height;
    for (let x = 0; x < soil.width; x++, index += 4) {
      const e = left + (x + 0.5) * width / soil.width;
      const along = e * cos + n * sin;
      const across = -e * sin + n * cos;
      const row = (across - beds.phase) / textureSpacing;
      const offset = row - Math.round(row);
      const raised = Math.max(0, 1 - Math.abs(offset) * 2.8);
      const bank = Math.max(0, 1 - Math.abs(offset + 0.17) * 9);
      const groove = Math.max(0, 1 - Math.abs(offset - 0.32) * 12);
      const grain = soilGrain(x, y) * 11 + soilGrain(x >> 2, y >> 2) * 8 + soilGrain(x >> 4, y >> 4) * 10;
      const brokenFurrow = Math.sin(along * 0.36 + Math.round(row) * 1.7) * 2.7;
      const light = (harvested ? 12 : 24) * raised + bank * 13 - groove * 11 + grain + brokenFurrow;
      image.data[index] = 96 + light;
      image.data[index + 1] = 74 + light * 0.87;
      image.data[index + 2] = 52 + light * 0.68;
      image.data[index + 3] = 255;
    }
  }
  soilContext.putImageData(image, 0, 0);

  ctx.beginPath();
  for (const ring of polygon) {
    ring.forEach(([lng, lat], i) => {
      const x = (lng - west) / (east - west) * canvas.width;
      const y = (northMercator - mercator(lat)) / spanMercator * canvas.height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }
  ctx.clip('evenodd');
  ctx.drawImage(soil, 0, 0);
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, textureSpacing * density * 0.16);
  ctx.strokeStyle = '#65543b';
  ctx.stroke();

  if (stage.level >= 3) return canvas;

  const plantRadius = Math.max(1.25, beds.scale * 3 * density);
  ctx.strokeStyle = CROP_INK;
  ctx.lineWidth = Math.max(0.65, plantRadius * 0.22);
  for (const plant of beds.plants) {
    const location = offsetFarmPoint(origin, plant.east, plant.north);
    const x = (location.lng - west) / (east - west) * canvas.width;
    const y = (northMercator - mercator(location.lat)) / spanMercator * canvas.height;
    ctx.fillStyle = stage.level === 1 ? '#c9aa75' : '#7fae4c';
    ctx.beginPath();
    ctx.ellipse(x, y, plantRadius, plantRadius * 0.54, beds.angle + plant.row * 1.7 + plant.col * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  return canvas;
}
