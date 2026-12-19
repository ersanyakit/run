import { getFarmPolygonBounds, pointInFarmPolygon, type FarmRegion } from './farmFootprint';
import type { PepperVariety } from './peppers';

export const VILLAGE_WIDTH = 13;
const HALF = (VILLAGE_WIDTH - 1) / 2;
const STEP_LAT = 8 / 111_195;
export const VILLAGE_KIND = {
  field: 1, home: 2, hall: 3, stadium: 4, villa: 5, apartment: 6, skyscraper: 7, plaza: 8,
  mansion: 9, tent: 10, bungalow: 11, chalet: 12, waterfront: 13, castle: 14, farmhouse: 15,
} as const;
export type ResidenceKind = typeof VILLAGE_KIND[Exclude<keyof typeof VILLAGE_KIND, 'field' | 'hall' | 'stadium'>];

export interface VillagePoint { lng: number; lat: number }
export interface VillageArena extends VillagePoint { team: number }
export interface VillageWorker {
  from: number; via: number; to: number; startedAt: number; arrivesAt: number;
  path?: readonly number[];
}
export interface VillageBuilding {
  cell: number;
  kind: typeof VILLAGE_KIND[keyof typeof VILLAGE_KIND];
  constructionReadyAt: number;
  plantedAt: number;
  readyAt: number;
  variety: PepperVariety;
  harvests: number;
  stadiumTeam?: number;
}

export interface VillageState {
  established: boolean;
  supportsStadiums?: boolean;
  supportsSeededFields?: boolean;
  supportsCollection?: boolean;
  arenas?: VillageArena[];
  site: VillagePoint;
  workers: VillageWorker[];
  buildings: VillageBuilding[];
}

export type VillagePlacementMode = 'field' | 'home' | 'stadium';
export interface VillageBuildOptions {
  residence?: ResidenceKind;
  team?: number;
  expandCell?: number;
  variety?: PepperVariety;
  point?: VillagePoint;
}
export interface VillageStarterPlan {
  residence?: ResidenceKind;
  kind: VillagePlacementMode;
  site: VillagePoint;
  cell: number;
  arena?: VillagePoint;
}
export type VillageMode = VillagePlacementMode | 'move' | 'build' | 'sow' | 'harvest' | 'remove';
export type VillageCommandCategory = 'worker' | 'build';

export function isVillagePlacementMode(mode: string): mode is VillagePlacementMode {
  return mode === 'field' || mode === 'home' || mode === 'stadium';
}

export function villageCommandCategory(mode: VillageMode): VillageCommandCategory {
  return mode === 'build' || mode === 'field' || mode === 'home' || mode === 'stadium' || mode === 'remove' ? 'build' : 'worker';
}

export type HarvestPick = Pick<VillageBuilding, 'cell' | 'readyAt' | 'variety'>;

export type VillageOrder =
  | { mode: 'collect'; picks: HarvestPick[]; replant: boolean }
  | { mode: 'establish'; site: VillagePoint }
  | { mode: 'remove'; cell: number }
  | { mode: 'home'; worker: number; cell: number; residence: ResidenceKind }
  | { mode: 'move' | 'harvest'; worker: number; cell: number }
  | { mode: 'field'; worker: number; cell: number; variety?: PepperVariety }
  | { mode: 'stadium'; worker: number; site: VillagePoint; team: number; expandCell?: number }
  | { mode: 'removeArena'; site: VillagePoint }
  | { mode: 'sow'; worker: number; cell: number; variety: PepperVariety };

function stepLng(site: VillagePoint) {
  return STEP_LAT / Math.cos(site.lat * Math.PI / 180);
}

export function villageCoordinate(site: VillagePoint, x: number, y: number): [number, number] {
  return [site.lng + (x - HALF) * stepLng(site), site.lat - (y - HALF) * STEP_LAT];
}

export function villageCellCenter(site: VillagePoint, cell: number): [number, number] {
  return villageCoordinate(site, cell % VILLAGE_WIDTH, Math.floor(cell / VILLAGE_WIDTH));
}

export function villageCellAt(site: VillagePoint, point: VillagePoint): number | undefined {
  const delta = point.lng - site.lng;
  const lng = delta - Math.round(delta / 360) * 360;
  const x = Math.floor(VILLAGE_WIDTH / 2 + lng / stepLng(site));
  const y = Math.floor(VILLAGE_WIDTH / 2 + (site.lat - point.lat) / STEP_LAT);
  if (x >= 0 && x < VILLAGE_WIDTH && y >= 0 && y < VILLAGE_WIDTH) return y * VILLAGE_WIDTH + x;
}

export function villageDistance(a: number, b: number) {
  return Math.abs((a % VILLAGE_WIDTH) - (b % VILLAGE_WIDTH))
    + Math.abs(Math.floor(a / VILLAGE_WIDTH) - Math.floor(b / VILLAGE_WIDTH));
}

export function villageNeighbors(cell: number) {
  return [cell - 1, cell + 1, cell - VILLAGE_WIDTH, cell + VILLAGE_WIDTH]
    .filter(next => next >= 0 && next < VILLAGE_WIDTH ** 2 && villageDistance(cell, next) === 1);
}

export function stadiumFootprint(cell: number) {
  if (cell % VILLAGE_WIDTH === VILLAGE_WIDTH - 1 || cell >= VILLAGE_WIDTH * (VILLAGE_WIDTH - 1)) return [];
  return [cell, cell + 1, cell + VILLAGE_WIDTH, cell + VILLAGE_WIDTH + 1];
}

export function villageBuildingCells(building: VillageBuilding) {
  return building.kind === VILLAGE_KIND.stadium ? stadiumFootprint(building.cell) : [building.cell];
}

export function villageRouteContains(cell: number, worker: VillageWorker, now: number) {
  if (worker.to === cell) return true;
  if (now >= worker.arrivesAt) return false;
  if (worker.path?.length) {
    const currentStep = Math.max(0, Math.floor(now - worker.startedAt));
    return worker.path.indexOf(cell, currentStep) !== -1;
  }
  const onLeg = (from: number, to: number) =>
    villageDistance(from, cell) + villageDistance(cell, to) === villageDistance(from, to);
  return onLeg(worker.from, worker.via) || onLeg(worker.via, worker.to);
}

export function villageReachableCells(state: VillageState, worker: number, now: number): Set<number> {
  const blocked = new Set(state.buildings.flatMap(villageBuildingCells));
  const other = state.workers[1 - worker];
  if (other) {
    for (let cell = 0; cell < VILLAGE_WIDTH ** 2; cell++) {
      if (villageRouteContains(cell, other, now)) blocked.add(cell);
    }
  }
  const reachable = new Set<number>();
  const from = state.workers[worker]?.to;
  if (from === undefined) return reachable;
  const queue = [from];
  reachable.add(from);
  for (let index = 0; index < queue.length; index++) {
    for (const next of villageNeighbors(queue[index])) {
      if (blocked.has(next) || reachable.has(next)) continue;
      reachable.add(next);
      queue.push(next);
    }
  }
  return reachable;
}

export function villageWorkerPosition(site: VillagePoint, worker: VillageWorker, now: number): [number, number] {
  if (now >= worker.arrivesAt || worker.from === worker.to) return villageCellCenter(site, worker.to);
  const elapsed = Math.max(0, now - worker.startedAt);
  if (worker.path && worker.path.length > 1) {
    const step = Math.min(worker.path.length - 2, Math.floor(elapsed));
    const start = villageCellCenter(site, worker.path[step]);
    const end = villageCellCenter(site, worker.path[step + 1]);
    const fraction = Math.min(1, elapsed - step);
    return [start[0] + (end[0] - start[0]) * fraction, start[1] + (end[1] - start[1]) * fraction];
  }
  const firstLeg = villageDistance(worker.from, worker.via);
  const first = elapsed < firstLeg;
  const start = villageCellCenter(site, first ? worker.from : worker.via);
  const end = villageCellCenter(site, first ? worker.via : worker.to);
  const fraction = first ? elapsed / firstLeg : (elapsed - firstLeg) / (worker.arrivesAt - worker.startedAt - firstLeg);
  return [start[0] + (end[0] - start[0]) * fraction, start[1] + (end[1] - start[1]) * fraction];
}

function edgeTouchesSite(
  x: number, y: number, nextX: number, nextY: number,
  west: number, south: number, east: number, north: number,
) {
  if (Math.max(x, nextX) < west || Math.min(x, nextX) > east
    || Math.max(y, nextY) < south || Math.min(y, nextY) > north) return false;
  if (x >= west && x <= east && y >= south && y <= north) return true;
  if (nextX >= west && nextX <= east && nextY >= south && nextY <= north) return true;
  return [west, east].some(lng => {
    if (x === nextX || lng < Math.min(x, nextX) || lng > Math.max(x, nextX)) return false;
    const crossing = y + (nextY - y) * (lng - x) / (nextX - x);
    return crossing >= south && crossing <= north;
  }) || [south, north].some(lat => {
    if (y === nextY || lat < Math.min(y, nextY) || lat > Math.max(y, nextY)) return false;
    const crossing = x + (nextX - x) * (lat - y) / (nextY - y);
    return crossing >= west && crossing <= east;
  });
}

function roundedSite(lng: number, lat: number): VillagePoint {
  const round = (value: number) => Math.round(value * 1e6) / 1e6;
  return { lng: round(lng), lat: round(lat) };
}

type SiteBounds = [west: number, south: number, east: number, north: number];

// Mirrors VillageArenas.bounds, including the microdegree rounding.
export function arenaBounds(site: VillagePoint, halfWidth = 75, halfDepth = 56): SiteBounds {
  const scale = 1_000_000;
  const radians = Math.floor(Math.abs(Math.round(site.lat * scale)) * 3_141_593 / 180_000_000);
  const square = Math.floor(radians * radians / scale);
  let term = Math.floor(square / 2);
  let cosine = scale - term;
  for (const [divisor, sign] of [[12, 1], [30, -1], [56, 1]]) {
    term = Math.floor(term * square / (divisor * scale));
    cosine += sign * term;
  }
  const dx = Math.ceil(halfWidth * scale * scale / (111_195 * cosine)) / scale;
  const dy = Math.ceil(halfDepth * scale / 111_195) / scale;
  return [site.lng - dx, site.lat - dy, site.lng + dx, site.lat + dy];
}

export function arenaAt(point: VillagePoint, arenas: VillageArena[] = []) {
  return arenas.find(arena => {
    const [west, south, east, north] = arenaBounds(arena);
    const lng = point.lng - 360 * Math.round((point.lng - arena.lng) / 360);
    return west <= lng && lng <= east && south <= point.lat && point.lat <= north;
  });
}

export function chooseArenaSite(point: VillagePoint, region: FarmRegion, state: VillageState) {
  const site = roundedSite(point.lng - 360 * Math.round(point.lng / 360), point.lat);
  if (Math.abs(site.lat) >= 85) return;
  const bounds = arenaBounds(site);
  if (bounds[0] < -180 || bounds[1] < -85 || bounds[2] > 180 || bounds[3] > 85) return;
  const overlaps = ([west, south, east, north]: SiteBounds) =>
    bounds[0] < east && west < bounds[2] && bounds[1] < north && south < bounds[3];
  if (overlaps(arenaBounds(state.site, 52, 52)) || state.arenas?.some(arena => overlaps(arenaBounds(arena)))) return;
  if (region.polygons.some(polygon => fitsPolygon(site, polygon, bounds))) return site;
}

export function findArenaSite(region: FarmRegion, state: VillageState): VillagePoint | undefined {
  const origin = state.site;
  const [west, south] = arenaBounds(origin, 135, 116);
  const longitudeStep = origin.lng - west;
  const latitudeStep = origin.lat - south;
  for (const distance of [1, 1.5, 2, 3, 5, 10, 20]) {
    for (const [x, y] of [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]) {
      const site = chooseArenaSite({
        lng: origin.lng + x * distance * longitudeStep,
        lat: origin.lat + y * distance * latitudeStep,
      }, region, state);
      if (site) return site;
    }
  }
  return findRegionSite(region, (point, polygon) => chooseArenaSite(point, { ...region, polygons: [polygon] }, state));
}

export function planVillageStart(anchor: VillagePoint, region: FarmRegion, kind: VillagePlacementMode): VillageStarterPlan | undefined {
  if (kind !== 'stadium') {
    // Cell 70 sits diagonally northwest of the hall. The first worker starts beside it.
    const [lng, lat] = villageCoordinate(anchor, HALF + 1, HALF + 1);
    const site = findVillageSite({ lng, lat }, region);
    if (site) return { kind, site, cell: 70 };
    return;
  }
  if (Math.abs(anchor.lat) >= 85) return;
  const [west, south, east, north] = arenaBounds(anchor, 145, 125);
  const stadiumState = (site: VillagePoint): VillageState => ({ site, established: true, buildings: [], workers: [] });
  for (const [lng, lat] of [[west, anchor.lat], [east, anchor.lat], [anchor.lng, south], [anchor.lng, north]]) {
    const site = chooseVillageSite({ lng, lat }, region);
    if (!site) continue;
    const arena = chooseArenaSite(anchor, region, stadiumState(site));
    if (arena) return { kind, site, cell: 0, arena };
  }
  const site = findVillageSite(anchor, region);
  if (!site) return;
  const arena = findArenaSite(region, stadiumState(site));
  if (arena) return { kind, site, cell: 0, arena };
}

function fitsPolygon(site: VillagePoint, polygon: FarmRegion['polygons'][number], bounds?: SiteBounds) {
  if (Math.abs(site.lng) >= 180 || Math.abs(site.lat) >= 85) return false;
  if (!pointInFarmPolygon(site.lng, site.lat, polygon)) return false;
  const [x1, y1] = villageCoordinate(site, -0.5, -0.5);
  const [x2, y2] = villageCoordinate(site, VILLAGE_WIDTH - 0.5, VILLAGE_WIDTH - 0.5);
  const [west, south, east, north] = bounds ?? [x1, y2, x2, y1];
  const unwrap = (lng: number) => lng - 360 * Math.round((lng - site.lng) / 360);
  for (const ring of polygon) {
    for (let index = 1; index < ring.length; index++) {
      const [lng, lat] = ring[index - 1];
      const [nextLng, nextLat] = ring[index];
      const x = unwrap(lng);
      const nextX = nextLng - 360 * Math.round((nextLng - x) / 360);
      if (edgeTouchesSite(x, lat, nextX, nextLat, west, south, east, north)) return false;
    }
  }
  return true;
}

export function chooseVillageSite(point: VillagePoint, region: FarmRegion): VillagePoint | undefined {
  const site = roundedSite(point.lng - 360 * Math.round(point.lng / 360), point.lat);
  if (region.polygons.some(polygon => fitsPolygon(site, polygon))) return site;
}

export function findVillageSite(center: VillagePoint, region: FarmRegion): VillagePoint | undefined {
  return chooseVillageSite(center, region)
    ?? findRegionSite(region, (site, polygon) => fitsPolygon(site, polygon) ? site : undefined);
}

function findRegionSite(region: FarmRegion, check: (site: VillagePoint, polygon: FarmRegion['polygons'][number]) => VillagePoint | undefined) {
  const parts = region.polygons.map(polygon => {
    const [[south, west], [north, east]] = getFarmPolygonBounds(polygon);
    return { polygon, south, west, north, east, area: (north - south) * (east - west) };
  }).sort((a, b) => b.area - a.area);
  const sample = [0.5, 0.375, 0.625, 0.25, 0.75, 0.125, 0.875];
  for (const { polygon, south, west, north, east } of parts) {
    if (north - south < STEP_LAT * VILLAGE_WIDTH) continue;
    for (const x of sample) {
      for (const y of sample) {
        const site = roundedSite(west + x * (east - west), south + y * (north - south));
        const match = check(site, polygon);
        if (match) return match;
      }
    }
  }
}
