export const EARTH_RADIUS_METERS = 6_371_008.8;
const RAD = Math.PI / 180;

export const FARM_SEARCH_RADIUS_METERS = 750;

export type FarmPolygon = [number, number][][];

export type FarmBounds = [[number, number], [number, number]];

export interface FarmRegion {
  id: string;
  polygons: FarmPolygon[];
}

export function isTurkeyProvinceId(id?: string): boolean {
  return /^TR-\d{2}$/.test(id ?? '');
}

const regionBounds = new WeakMap<FarmRegion, FarmBounds>();
const regionFields = new WeakMap<FarmRegion, FarmPolygon>();

export interface FarmLocation {
  lat: number;
  lng: number;
  footprint?: FarmPolygon;
  region?: FarmRegion;
}

export interface FarmAreaSelection {
  anchor: { lat: number; lng: number };
  regionLabel: string;
}

export interface FarmParcel {
  areaM2: number;
  location: FarmLocation & { footprint: FarmPolygon };
  placement: 'road-block' | 'terrain';
}

export type FarmPlacementPreview = (FarmParcel | {
  areaM2: number;
  location: FarmLocation & { region: FarmRegion };
  placement: 'region';
}) & { selection: FarmAreaSelection };

export function getFarmBounds({ lat, lng }: { lat: number; lng: number }, areaM2: number): FarmBounds {
  const halfLat = Math.sqrt(areaM2) / (2 * EARTH_RADIUS_METERS);
  const south = lat * RAD - halfLat;
  const north = lat * RAD + halfLat;
  // Invert the spherical rectangle area so the footprint is equal at every latitude.
  const halfLng = areaM2 / (2 * EARTH_RADIUS_METERS ** 2 * (Math.sin(north) - Math.sin(south))) / RAD;
  return [[south / RAD, lng - halfLng], [north / RAD, lng + halfLng]];
}

export function offsetFarmPoint({ lat, lng }: { lat: number; lng: number }, east: number, north: number) {
  return {
    lat: Math.asin(Math.max(-1, Math.min(1, Math.sin(lat * RAD) + north * Math.cos(lat * RAD) / EARTH_RADIUS_METERS))) / RAD,
    lng: lng + east / (EARTH_RADIUS_METERS * RAD * Math.cos(lat * RAD)),
  };
}

export function metersFromFarmPoint(origin: { lat: number; lng: number }, lng: number, lat: number): [number, number] {
  const delta = lng - origin.lng;
  return [
    (delta - Math.round(delta / 360) * 360) * EARTH_RADIUS_METERS * RAD * Math.cos(origin.lat * RAD),
    (Math.sin(lat * RAD) - Math.sin(origin.lat * RAD)) * EARTH_RADIUS_METERS / Math.cos(origin.lat * RAD),
  ];
}

export function pointInFarmBounds(lng: number, lat: number, [[south, west], [north, east]]: FarmBounds): boolean {
  const center = (east + west) / 2;
  const adjacentLng = lng - Math.round((lng - center) / 360) * 360;
  return lat >= south && lat <= north && adjacentLng >= west && adjacentLng <= east;
}

export function farmBoundsOverlap([[south, west], [north, east]]: FarmBounds, other: FarmBounds): boolean {
  const [[otherSouth, otherWest], [otherNorth, otherEast]] = other;
  const longitudeShift = Math.round((west - otherWest) / 360) * 360;
  return south < otherNorth && north > otherSouth && west < otherEast + longitudeShift && east > otherWest + longitudeShift;
}

export function polygonFromFarmBounds([[south, west], [north, east]]: FarmBounds): FarmPolygon {
  return [[[west, south], [east, south], [east, north], [west, north], [west, south]]];
}

export function getFarmPolygon(location: FarmLocation, areaM2: number): FarmPolygon {
  return location.footprint ?? polygonFromFarmBounds(getFarmBounds(location, areaM2));
}

export function getFarmPolygons(location: FarmLocation, areaM2: number): FarmPolygon[] {
  return location.region?.polygons ?? [getFarmPolygon(location, areaM2)];
}

export function getFarmGeometry(location: FarmLocation, areaM2: number) {
  return location.region
    ? { type: 'MultiPolygon' as const, coordinates: location.region.polygons }
    : { type: 'Polygon' as const, coordinates: getFarmPolygon(location, areaM2) };
}

export function getFarmRegionBounds(region: FarmRegion): FarmBounds {
  const cached = regionBounds.get(region);
  if (cached) return cached;
  const bounds: FarmBounds = [[Infinity, Infinity], [-Infinity, -Infinity]];
  for (const polygon of region.polygons) {
    const [[south, west], [north, east]] = getFarmPolygonBounds(polygon);
    bounds[0] = [Math.min(bounds[0][0], south), Math.min(bounds[0][1], west)];
    bounds[1] = [Math.max(bounds[1][0], north), Math.max(bounds[1][1], east)];
  }
  regionBounds.set(region, bounds);
  return bounds;
}

export function getFarmRegionArea(region: FarmRegion): number {
  const ringArea = (ring: FarmPolygon[number]) => {
    let sum = 0;
    for (let i = 1; i < ring.length; i++) {
      const [lng, lat] = ring[i - 1];
      const [nextLng, nextLat] = ring[i];
      const delta = nextLng - lng;
      sum += (delta - 360 * Math.round(delta / 360)) * (Math.sin(lat * RAD) + Math.sin(nextLat * RAD));
    }
    return Math.abs(sum) * RAD * EARTH_RADIUS_METERS ** 2 / 2;
  };
  return Math.round(region.polygons.reduce((total, [outer, ...holes]) =>
    total + ringArea(outer) - holes.reduce((area, hole) => area + ringArea(hole), 0), 0));
}

export function getFarmPolygonBounds(polygon: FarmPolygon): FarmBounds {
  let south = Infinity, west = Infinity, north = -Infinity, east = -Infinity;
  for (const ring of polygon) for (const [lng, lat] of ring) {
    south = Math.min(south, lat);
    west = Math.min(west, lng);
    north = Math.max(north, lat);
    east = Math.max(east, lng);
  }
  return [[south, west], [north, east]];
}

/** Every ring of the region as one polygon, so the whole selected area is the field. */
export function getRegionFieldPolygon(region: FarmRegion): FarmPolygon {
  const cached = regionFields.get(region);
  if (cached) return cached;
  const footprint = region.polygons.flat();
  regionFields.set(region, footprint);
  return footprint;
}

function pointInPolygon(lng: number, lat: number, polygon: FarmPolygon, excludeBoundary: boolean): boolean {
  const reference = polygon[0][0][0];
  lng -= Math.round((lng - reference) / 360) * 360;
  let inside = false;
  for (const ring of polygon) {
    for (let i = 0; i < ring.length - 1; i++) {
      const [x, y] = ring[i];
      const [nx, ny] = ring[i + 1];
      if (excludeBoundary && lng >= Math.min(x, nx) && lng <= Math.max(x, nx) &&
          lat >= Math.min(y, ny) && lat <= Math.max(y, ny) &&
          Math.abs((nx - x) * (lat - y) - (ny - y) * (lng - x)) <= 1e-12 * Math.hypot(nx - x, ny - y)) return false;
      if ((y > lat) !== (ny > lat) && lng < x + (nx - x) * (lat - y) / (ny - y)) inside = !inside;
    }
  }
  return inside;
}

export function pointInFarmPolygon(lng: number, lat: number, polygon: FarmPolygon): boolean {
  return pointInPolygon(lng, lat, polygon, false);
}

function polygonInteriorSide(ring: FarmPolygon[number], index: number) {
  // Reverse the filled side for inner rings, regardless of how the source winds them.
  const [lng, lat] = ring[0];
  let sum = 0;
  for (let i = 1; i < ring.length - 1; i++) {
    const [x, y] = ring[i];
    const [nextX, nextY] = ring[i + 1];
    sum += (x - lng) * (nextY - lat) - (nextX - lng) * (y - lat);
  }
  return Math.sign(sum) * (index === 0 ? 1 : -1);
}

export function farmPolygonsOverlap(a: FarmPolygon, b: FarmPolygon): boolean {
  if (!farmBoundsOverlap(getFarmPolygonBounds(a), getFarmPolygonBounds(b))) return false;
  if (a[0].some(([x, y]) => pointInPolygon(x, y, b, true)) ||
      b[0].some(([x, y]) => pointInPolygon(x, y, a, true))) return true;
  const shift = Math.round((a[0][0][0] - b[0][0][0]) / 360) * 360;
  const sidesA = a.map(polygonInteriorSide);
  const sidesB = b.map(polygonInteriorSide);
  return a.some((ring, ringIndex) => b.some((other, otherIndex) => {
    for (let i = 1; i < ring.length; i++) {
      const [x, y] = ring[i - 1];
      const [u, v] = ring[i];
      const dx = u - x;
      const dy = v - y;
      const tolerance = 1e-12 * Math.hypot(dx, dy);
      for (let j = 1; j < other.length; j++) {
        const [rawS, t] = other[j - 1];
        const [rawP, q] = other[j];
        const s = rawS + shift;
        const p = rawP + shift;
        if (Math.max(x, u) < Math.min(s, p) || Math.max(s, p) < Math.min(x, u) ||
            Math.max(y, v) < Math.min(t, q) || Math.max(t, q) < Math.min(y, v)) continue;
        const crossS = dx * (t - y) - dy * (s - x);
        const crossP = dx * (q - y) - dy * (p - x);
        const crossX = (p - s) * (y - t) - (q - t) * (x - s);
        const crossU = (p - s) * (v - t) - (q - t) * (u - s);
        if (crossS * crossP < 0 && crossX * crossU < 0 &&
            Math.max(Math.abs(crossS), Math.abs(crossP)) > tolerance) return true;
        if (Math.abs(crossS) > tolerance || Math.abs(crossP) > tolerance) continue;
        const sameDirection = dx * (p - s) + dy * (q - t) > 0;
        if (sidesA[ringIndex] !== sidesB[otherIndex] * (sameDirection ? 1 : -1)) continue;
        // A shared edge overlaps only if the interiors are on the same side.
        const sharedLength = Math.abs(dx) >= Math.abs(dy)
          ? Math.min(Math.max(x, u), Math.max(s, p)) - Math.max(Math.min(x, u), Math.min(s, p))
          : Math.min(Math.max(y, v), Math.max(t, q)) - Math.max(Math.min(y, v), Math.min(t, q));
        if (sharedLength > 1e-12) return true;
      }
    }
    return false;
  }));
}
