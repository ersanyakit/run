export const GEO_CELL_LAT_STEP = 0.0012;
export const GEO_CELL_LNG_STEP = 0.0015;
export const DEFAULT_FARM_REGION = 'İstanbul · Kadıköy';

export interface GeoCell {
  cellId: string;
  centerLat: number;
  centerLng: number;
  bounds: [[number, number], [number, number]];
}

export function snapToGeoCell(lat: number, lng: number): GeoCell {
  const row = Math.round(lat / GEO_CELL_LAT_STEP);
  const col = Math.round(lng / GEO_CELL_LNG_STEP);
  const centerLat = Number((row * GEO_CELL_LAT_STEP).toFixed(6));
  const centerLng = Number((col * GEO_CELL_LNG_STEP).toFixed(6));
  const halfLat = GEO_CELL_LAT_STEP / 2;
  const halfLng = GEO_CELL_LNG_STEP / 2;

  return {
    cellId: `${row}_${col}`,
    centerLat,
    centerLng,
    bounds: [
      [centerLat - halfLat, centerLng - halfLng],
      [centerLat + halfLat, centerLng + halfLng],
    ],
  };
}

export function getDefaultPlotGeo(slotIndex: number, isOccupied: (cellId: string, point: { lat: number; lng: number }) => boolean) {
  const candidate = (index: number) => snapToGeoCell(
    40.9908 + Math.floor(index / 3) * GEO_CELL_LAT_STEP,
    29.0295 + (index % 3) * GEO_CELL_LNG_STEP
  );
  let cell = candidate(slotIndex);
  for (let index = 0; isOccupied(cell.cellId, { lat: cell.centerLat, lng: cell.centerLng }); index++) cell = candidate(index);
  return { lat: cell.centerLat, lng: cell.centerLng, cellId: cell.cellId, label: DEFAULT_FARM_REGION };
}
