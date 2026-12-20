import { connectJunctions } from './streetJunctions';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { FARM_SEARCH_RADIUS_METERS, offsetFarmPoint } from './farmFootprint';
import type { FarmObstacle } from './farmPlacement';

export const OPEN_MAP_TILES_URL = 'https://tiles.openfreemap.org/planet';

interface TileJSON {
  tiles: string[];
  maxzoom: number;
}

const tileCache = new Map<string, Promise<FarmObstacle[]>>();
let tileMetadata: Promise<TileJSON> | undefined;

function getMetadata(): Promise<TileJSON> {
  return tileMetadata ??= fetch(OPEN_MAP_TILES_URL, { signal: AbortSignal.timeout(12_000) })
    .then(async response => {
      if (!response.ok) throw new Error('Tile metadata unavailable.');
      const json = await response.json() as TileJSON;
      if (!json.tiles?.length || !Number.isInteger(json.maxzoom)) throw new Error('Invalid tile metadata.');
      return json;
    })
    .catch(error => {
      tileMetadata = undefined;
      throw error;
    });
}

const ROAD_CLEARANCE: Record<string, number> = {
  motorway: 19, trunk: 16, primary: 13, secondary: 11, tertiary: 9, minor: 7, service: 5, track: 4, path: 3, rail: 8,
};
const STREETS = new Set(['minor', 'tertiary', 'path', 'pedestrian', 'service', 'track', 'secondary', 'primary']);
const BLOCK_ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'track', 'pedestrian', 'path']);

function fetchTile(url: string, x: number, y: number, zoom: number): Promise<FarmObstacle[]> {
  const key = `${url}:${x}`;
  const saved = tileCache.get(key);
  if (saved) {
    tileCache.delete(key);
    tileCache.set(key, saved);
    return saved;
  }

  const requested = fetch(url, { signal: AbortSignal.timeout(12_000) }).then(async response => {
    if (!response.ok) throw new Error('Land geometry unavailable.');
    const { layers } = new VectorTile(new PbfReader(await response.arrayBuffer()));
    const features: FarmObstacle[] = [];
    for (const layerId of ['water', 'waterway', 'building', 'transportation', 'aeroway']) {
      const layer = layers[layerId];
      if (!layer) continue;
      for (let index = 0; index < layer.length; index++) {
        const feature = layer.feature(index);
        if (feature.type < 2) continue;
        const roadClass = String(feature.properties.class);
        const clearance = layerId === 'transportation'
          ? ROAD_CLEARANCE[roadClass] ?? 7
          : layerId === 'waterway' ? (feature.properties.class === 'river' ? 18 : 7)
            : layerId === 'aeroway' ? 18 : 3;
        const blockBoundary = (layerId === 'transportation' && BLOCK_ROADS.has(roadClass)) || layerId === 'water' || layerId === 'waterway';
        const street = layerId === 'transportation' && feature.type === 2 && STREETS.has(roadClass)
          && feature.properties.brunnel !== 'tunnel' && feature.properties.access !== 'no'
          && feature.properties.access !== 'private' && feature.properties.foot !== 'no';
        const elevated = feature.properties.brunnel === 'bridge' || !!Number(feature.properties.layer);
        features.push({ elevated, geometry: feature.toGeoJSON(x, y, zoom).geometry, clearance, blockBoundary, street });
      }
    }
    return features;
  }).catch(error => {
    if (tileCache.get(key) === requested) tileCache.delete(key);
    throw error;
  });

  if (tileCache.size >= 24) {
    const oldest = tileCache.keys().next().value;
    if (oldest !== undefined) tileCache.delete(oldest);
  }
  tileCache.set(key, requested);
  return requested;
}

type MapPoint = { lat: number; lng: number };

async function loadObstacleTiles(origin: MapPoint, margin = FARM_SEARCH_RADIUS_METERS + 30): Promise<FarmObstacle[][]> {
  const metadata = await getMetadata();
  const zoom = Math.min(14, metadata.maxzoom);
  if (zoom < 14) throw new Error('Land geometry resolution is insufficient.');
  const size = 2 ** zoom;

  const sw = offsetFarmPoint(origin, -margin, -margin);
  const ne = offsetFarmPoint(origin, margin, margin);
  const tileX = (lng: number) => Math.floor((lng + 180) / 360 * size);
  const tileY = (lat: number) => Math.max(0, Math.min(size - 1, Math.floor(
    (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * size
  )));

  const left = tileX(sw.lng), right = tileX(ne.lng);
  const top = tileY(ne.lat), bottom = tileY(sw.lat);

  const requests: Promise<FarmObstacle[]>[] = [];
  for (let x = left; x <= right; x++) {
    for (let y = top; y <= bottom; y++) {
      const wrappedX = (x % size + size) % size;
      const url = metadata.tiles[0].replace('{z}', String(zoom)).replace('{x}', String(wrappedX)).replace('{y}', String(y));
      requests.push(fetchTile(url, x, y, zoom));
    }
  }
  return Promise.all(requests);
}

export async function loadFarmObstacles(origin: MapPoint): Promise<FarmObstacle[]> {
  return (await loadObstacleTiles(origin)).flat();
}


export async function loadStreetLines(origin: MapPoint, connectGround = false) {
  const tiles = await loadObstacleTiles(origin, 420);
  const ground: number[][][] = [], separate: number[][][] = [];
  for (const { street, geometry, elevated } of tiles.flat()) {
    if (!street) continue;
    const lines = connectGround && elevated ? separate : ground;
    if (geometry.type === 'LineString') lines.push(geometry.coordinates);
    if (geometry.type === 'MultiLineString') lines.push(...geometry.coordinates);
  }
  return connectGround ? connectJunctions(ground).concat(separate) : ground;
}
