import { gzipSync } from 'node:zlib';
import { hexlify } from 'ethers';
import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getFarmRegionArea, getFarmRegionBounds, type FarmPolygon } from '../src/game/farmFootprint.ts';
import { buildCatalogProofs, type CatalogRegion } from '../src/game/regionCatalog.ts';

const EARTH_SOURCE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/';
const GEOBOUNDARIES = 'https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/';
const additionalCountries = [['PSE', 'N-PSX'], ['TUV', 'N-TUV']] as const;
const PARIS = 'https://raw.githubusercontent.com/gregoiredavid/france-geojson/v2.1.0/departements/75-paris/communes-75-paris.geojson';
const API = '/api/farm/catalog';

function geoBoundariesUrl(iso: string) {
  return `${GEOBOUNDARIES}${iso}/ADM1/geoBoundaries-${iso}-ADM1_simplified.geojson`;
}

type Point = [number, number];

interface BoundaryFeature {
  properties: Record<string, string | number>;
  geometry: { type: 'Polygon'; coordinates: FarmPolygon } | { type: 'MultiPolygon'; coordinates: FarmPolygon[] };
}

async function readFeatures(url: string): Promise<BoundaryFeature[]> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`Harita kaynağı okunamadı (${response.status}): ${url}`);
  return (await response.json() as { features: BoundaryFeature[] }).features;
}

function makeRegion(
  feature: BoundaryFeature, id: string, parentId: string | null, name: string,
  center: Point, aliases?: string, precision = 10_000,
): CatalogRegion {
  const source = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  const vertexCount = source.reduce((total, polygon) => total + polygon.reduce((sum, ring) => sum + ring.length, 0), 0);
  const resolution = vertexCount > 30_000 ? Math.min(precision, 1_000) : precision;
  const tolerance = vertexCount > 30_000 ? 0.02 : vertexCount > 14_000 ? 0.004 : 0;
  const polygons = source.flatMap(([outer, ...holes]) => {
    const boundary = quantizeRing(outer, resolution, tolerance) ??
      (resolution < precision ? quantizeRing(outer, precision, 0) : undefined);
    if (!boundary) return [];
    return [[boundary, ...holes.flatMap(hole => {
      const ring = quantizeRing(hole, resolution, tolerance) ??
        (resolution < precision ? quantizeRing(hole, precision, 0) : undefined);
      return ring ? [ring] : [];
    })]];
  });
  if (!polygons.length) {
    if (precision < 100_000_000) return makeRegion(feature, id, parentId, name, center, aliases, precision * 10);
    throw new Error(`Bölgenin geçerli poligonu yok: ${id}`);
  }
  const bounds = getFarmRegionBounds({ id, polygons });
  const [[south, west], [north, east]] = bounds;
  const location: Point = center.every(Number.isFinite) ? center : [(west + east) / 2, (south + north) / 2];
  return {
    id, name, parentId, aliases, polygons, bounds, center: location,
    areaM2: getFarmRegionArea({ id, polygons }),
  };
}

function quantizeRing(ring: Point[], precision: number, tolerance: number): Point[] | undefined {
  const points: Point[] = [];
  for (const [lng, lat] of ring) {
    const next: Point = [
      Math.max(-180, Math.min(180, Math.round(lng * precision) / precision)),
      Math.max(-90, Math.min(90, Math.round(lat * precision) / precision)),
    ];
    const previous = points[points.length - 1];
    if (!previous || next[0] !== previous[0] || next[1] !== previous[1]) points.push(next);
  }
  if (points.length < 4 || getFarmRegionArea({ id: '', polygons: [[points]] }) === 0) return;
  if (!tolerance || points.length < 12) return points;
  const simplified = simplifyOutline(points, tolerance);
  return simplified.length >= 4 && getFarmRegionArea({ id: '', polygons: [[simplified]] }) > 0 ? simplified : points;
}

function simplifyOutline(points: Point[], tolerance: number): Point[] {
  // Retain each ring and its closure. Remove only vertices within the tolerance of a retained segment.
  const keep = new Uint8Array(points.length);
  const pending: [number, number][] = [[0, points.length - 1]];
  keep[0] = keep[points.length - 1] = 1;
  while (pending.length) {
    const [start, end] = pending.pop()!;
    const [x, y] = points[start];
    const dx = points[end][0] - x;
    const dy = points[end][1] - y;
    const length = dx * dx + dy * dy;
    let nearest = tolerance * tolerance;
    let split = -1;
    for (let i = start + 1; i < end; i++) {
      const px = points[i][0] - x;
      const py = points[i][1] - y;
      const ratio = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
      const distance = (px - dx * ratio) ** 2 + (py - dy * ratio) ** 2;
      if (distance > nearest) {
        nearest = distance;
        split = i;
      }
    }
    if (split >= 0) {
      keep[split] = 1;
      pending.push([start, split], [split, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

export async function loadWorldRegions() {
  const [world, detailedWorld, divisions, turkey, paris, ...additional] = await Promise.all([
    readFeatures(EARTH_SOURCE + 'ne_50m_admin_0_countries.geojson'),
    readFeatures(EARTH_SOURCE + 'ne_10m_admin_0_countries.geojson'),
    readFeatures(EARTH_SOURCE + 'ne_10m_admin_1_states_provinces.geojson'),
    readFeatures(geoBoundariesUrl('TUR')),
    readFeatures(PARIS),
    ...additionalCountries.map(([iso]) => readFeatures(geoBoundariesUrl(iso))),
  ]);
  const generalized = new Map(world.map(feature => [feature.properties.ADM0_A3, feature]));
  const countries = new Map([...detailedWorld, ...world].map(feature => [feature.properties.ADM0_A3, feature]));
  const countryEntries = Array.from(countries, ([code, detailed]) => {
    const feature = generalized.get(code) ?? detailed;
    const p = feature.properties;
    return makeRegion(feature, `N-${code}`, null, String(p.NAME_TR || p.ADMIN),
      [Number(p.LABEL_X), Number(p.LABEL_Y)], String(p.ADMIN), generalized.has(code) ? 10_000 : 1_000);
  });
  const regions = divisions.flatMap(feature => {
    const p = feature.properties;
    if (p.adm0_a3 === 'TUR' || p.adm1_code === 'FRA-5333' || String(p.adm1_code).endsWith('+00?')) return [];
    // These departments already have their own top-level territory in the country layer.
    if (['FR-GF', 'FR-GP', 'FR-MQ', 'FR-RE', 'FR-YT'].includes(String(p.iso_3166_2))) return [];
    if (!countries.has(p.adm0_a3)) throw new Error(`Üst ülkesi bulunamadı: ${p.adm1_code}`);
    return [makeRegion(feature, `R-${p.adm1_code}`, `N-${p.adm0_a3}`, String(p.name_tr || p.name || p.adm1_code),
      [Number(p.longitude), Number(p.latitude)], `${p.name ?? ''} ${p.iso_3166_2 ?? ''}`)];
  });
  const entries = [
    ...countryEntries,
    ...regions,
    ...turkey.map(feature => makeRegion(feature, String(feature.properties.shapeISO), 'N-TUR',
      String(feature.properties.shapeName), [NaN, NaN], undefined, 100_000)),
    ...paris.map(feature => makeRegion(feature, 'FR-75056', 'N-FRA', 'Paris', [2.3522, 48.8566], 'FR-75', 100_000)),
    ...additional.flatMap((features, group) => {
      const [iso, parent] = additionalCountries[group];
      return features.map((feature, index) => makeRegion(feature, `G-${iso}-${index + 1}`, parent,
        String(feature.properties.shapeName), [NaN, NaN], String(feature.properties.shapeISO ?? '')));
    }),
  ];
  if (new Set(entries.map(region => region.id)).size !== entries.length) throw new Error('Haritada tekrarlı bölge kimliği var.');
  return entries.sort((first, second) => first.id < second.id ? -1 : first.id > second.id ? 1 : 0);
}

let worldCatalog: ReturnType<typeof prepareCatalog> | undefined;

async function prepareCatalog() {
  const entries = await loadWorldRegions();
  const { root, payloads } = buildCatalogProofs(entries);
  const index = entries.map(({ polygons: _polygons, ...entry }) => entry);
  return { root, payloads, index };
}

export function getWorldCatalog() {
  worldCatalog ??= prepareCatalog().catch(error => {
    worldCatalog = undefined;
    throw error;
  });
  return worldCatalog;
}

export function worldRegionApi(): Plugin {
  let encodedIndex: { root: string; json: Buffer; gzip: Buffer } | undefined;

  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url?.split('?')[0];
    if (req.method !== 'GET' || !path || (path !== API && !path.startsWith(API + '/'))) return next();
    const encoded = path === API ? null : path.slice(API.length + 1);
    const id = encoded?.replace(/%2B/gi, '+').replace(/%3F/gi, '?') ?? null;
    if (id !== null && !/^[A-Z0-9+?~-]{2,31}$/.test(id)) {
      res.statusCode = 404;
      res.end();
      return;
    }

    void getWorldCatalog().then(({ root, payloads, index }) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (id === null) {
        if (encodedIndex?.root !== root) {
          const json = Buffer.from(JSON.stringify({ root, entries: index }));
          encodedIndex = { root, json, gzip: gzipSync(json) };
        }
        const acceptsGzip = req.headers['accept-encoding']?.split(',').some(value => value.trim() === 'gzip');
        if (acceptsGzip) res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.end(acceptsGzip ? encodedIndex.gzip : encodedIndex.json);
        return;
      }
      const payload = payloads.get(id);
      if (!payload) {
        res.statusCode = 404;
        res.end();
        return;
      }
      res.end(JSON.stringify({ ...payload, geometry: hexlify(payload.geometry) }));
    }).catch(error => {
      console.error('Farm catalog:', error);
      res.statusCode = 503;
      res.end(JSON.stringify({ error: 'Bölge kataloğu hazırlanamadı.' }));
    });
  };

  return {
    name: 'farm-world-region-api',
    configureServer: server => { server.middlewares.use(middleware); },
    configurePreviewServer: server => { server.middlewares.use(middleware); },
  };
}
