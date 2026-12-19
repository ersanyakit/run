import type { Feature, Point, Polygon } from 'geojson';
import type { GeoJSONSourceSpecification, LayerSpecification, Map as WorldMap } from 'maplibre-gl';
import { getFarmPolygonBounds, polygonFromFarmBounds, type FarmPolygon } from './farmFootprint';

export const FARM_DETAIL_ZOOM = 16;
export const REGION_MODEL_MIN_ZOOM = 4;
export const REGION_DETAIL_ZOOM = FARM_DETAIL_ZOOM;
export const FARM_OVERVIEW_SOURCE = 'farm-overview';
export const FARM_OVERVIEW_AREAS = 'farm-overview-areas';
export const FARM_OVERVIEW_FILL = 'farm-overview-fill';
export const FARM_OVERVIEW_PATTERN = 'farm-overview-rows';

export type FarmOverviewArea = Feature<Polygon & { coordinates: FarmPolygon }, {
  clusterId: number;
  lng: number;
  lat: number;
} | null>;

export const farmOverviewSource: GeoJSONSourceSpecification = {
  type: 'geojson',
  data: { type: 'FeatureCollection', features: [] },
  cluster: true,
  clusterRadius: 64,
  clusterMaxZoom: FARM_DETAIL_ZOOM - 1,
  clusterProperties: {
    west: ['min', ['get', 'west']],
    south: ['min', ['get', 'south']],
    east: ['max', ['get', 'east']],
    north: ['max', ['get', 'north']],
  },
};

export const farmOverviewLayers: LayerSpecification[] = [
  {
    // Keep the worker's clustered point tiles available for polygon generation.
    id: 'farm-overview-index',
    type: 'circle',
    source: FARM_OVERVIEW_SOURCE,
    maxzoom: FARM_DETAIL_ZOOM,
    paint: { 'circle-opacity': 0 },
  },
  {
    id: FARM_OVERVIEW_FILL,
    type: 'fill',
    source: FARM_OVERVIEW_AREAS,
    maxzoom: FARM_DETAIL_ZOOM,
    paint: {
      'fill-pattern': FARM_OVERVIEW_PATTERN,
      'fill-opacity': 0.92,
    },
  },
  {
    id: 'farm-overview-boundary',
    type: 'line',
    source: FARM_OVERVIEW_AREAS,
    maxzoom: FARM_DETAIL_ZOOM,
    paint: { 'line-color': '#536031', 'line-width': 1.25 },
  },
];

export function farmOverviewPoint(farmKey: string, lng: number, lat: number, footprint: FarmPolygon): Feature<Point> {
  const [[south, west], [north, east]] = getFarmPolygonBounds(footprint);
  return {
    type: 'Feature',
    properties: { farmKey, south, west, north, east },
    geometry: { type: 'Point', coordinates: [lng, lat] },
  };
}

export function getFarmOverviewAreas(map: WorldMap, footprints: ReadonlyMap<string, FarmPolygon>): FarmOverviewArea[] {
  const areas = new Map<string, FarmOverviewArea>();
  for (const marker of map.querySourceFeatures(FARM_OVERVIEW_SOURCE)) {
    const { cluster_id: clusterId, farmKey, south, west, north, east } = marker.properties;
    const clustered = typeof clusterId === 'number';
    const id = clustered ? `cluster:${clusterId}` : farmKey;
    if (marker.geometry.type !== 'Point' || areas.has(id)) continue;
    const coordinates = clustered ? polygonFromFarmBounds([[south, west], [north, east]]) : footprints.get(farmKey);
    if (!coordinates) continue;
    const [lng, lat] = marker.geometry.coordinates;
    areas.set(id, {
      type: 'Feature',
      id,
      properties: clustered ? { clusterId, lng, lat } : null,
      geometry: { type: 'Polygon', coordinates },
    });
  }
  return [...areas.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, feature]) => feature);
}

export function registerFarmOverviewPattern(map: WorldMap) {
  if (map.hasImage(FARM_OVERVIEW_PATTERN)) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#79613e';
  ctx.fillRect(0, 0, 32, 32);
  for (let y = 0; y < 32; y += 8) {
    ctx.fillStyle = '#5e4a30';
    ctx.fillRect(0, y, 32, 2);
    ctx.fillStyle = '#a98454';
    ctx.fillRect(0, y + 2, 32, 1);
    ctx.fillStyle = '#466638';
    ctx.fillRect(0, y + 4, 32, 3);
    ctx.fillStyle = '#75964b';
    for (let x = y % 16 ? 4 : 0; x < 32; x += 8) ctx.fillRect(x, y + 4, 5, 2);
  }
  map.addImage(FARM_OVERVIEW_PATTERN, ctx.getImageData(0, 0, 32, 32));
}

