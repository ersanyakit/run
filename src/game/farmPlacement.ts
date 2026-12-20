import type { Geometry } from 'geojson';
import { FARM_SEARCH_RADIUS_METERS, farmPolygonsOverlap, getFarmBounds, getFarmPolygonBounds, metersFromFarmPoint, offsetFarmPoint, pointInFarmPolygon, polygonFromFarmBounds } from './farmFootprint';
import type { FarmParcel, FarmPolygon } from './farmFootprint';

type Point = [number, number];
type Rect = [number, number, number, number];
type Location = { lat: number; lng: number };

export interface FarmObstacle {
  geometry: Geometry;
  clearance: number;
  blockBoundary?: boolean;
  street?: boolean;
  elevated?: boolean;
}

function touches(a: Rect, b: Rect): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

function contains(box: Rect, [x, y]: Point): boolean {
  return x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
}

function expand([left, bottom, right, top]: Rect, margin: number): Rect {
  return [left - margin, bottom - margin, right + margin, top + margin];
}

function crossesSegment(a: Point, b: Point, box: Rect): boolean {
  let start = 0;
  let end = 1;
  for (const axis of [0, 1] as const) {
    const step = b[axis] - a[axis];
    if (step === 0) {
      if (a[axis] < box[axis] || a[axis] > box[axis + 2]) return false;
      continue;
    }
    const near = (box[axis] - a[axis]) / step;
    const far = (box[axis + 2] - a[axis]) / step;
    start = Math.max(start, Math.min(near, far));
    end = Math.min(end, Math.max(near, far));
    if (start > end) return false;
  }
  return true;
}

function crossesLine(line: Point[], box: Rect): boolean {
  if (line.length === 1) return contains(box, line[0]);
  return line.some((point, index) => index > 0 && crossesSegment(line[index - 1], point, box));
}

function inRing([x, y]: Point, ring: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [aX, aY] = ring[j];
    const [bX, bY] = ring[i];
    if ((aY > y) !== (bY > y) && x < aX + (bX - aX) * (y - aY) / (bY - aY)) inside = !inside;
  }
  return inside;
}

interface LocalObstacle {
  bounds: Rect;
  clearance: number;
  paths: Point[][];
  polygon: boolean;
}

function pathBounds(paths: Point[][]): Rect {
  const bounds: Rect = [Infinity, Infinity, -Infinity, -Infinity];
  for (const path of paths) for (const [x, y] of path) {
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
  }
  return bounds;
}

function localObstacles(
  obstacles: FarmObstacle[],
  project: (lng: number, lat: number) => Point,
  scaleClearance = (clearance: number, _lat: number) => clearance,
): LocalObstacle[] {
  const result: LocalObstacle[] = [];
  for (const { geometry, clearance } of obstacles) {
    const groups = geometry.type === 'Polygon' || geometry.type === 'MultiLineString' ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon' ? geometry.coordinates
      : geometry.type === 'LineString' ? [[geometry.coordinates]] : [];
    for (const group of groups) {
      const paths = group.map(line => line.map(([lng, lat]) => project(lng, lat)));
      const padding = scaleClearance(clearance, group[0]?.[0]?.[1] ?? 0);
      result.push({ bounds: expand(pathBounds(paths), padding), clearance: padding, paths, polygon: geometry.type.endsWith('Polygon') });
    }
  }
  return result;
}

function indexTerrain(terrain: LocalObstacle[], search: Rect) {
  const bucketSize = 48;
  const buckets = new Map<string, LocalObstacle[]>();
  function bucketKeys(bounds: Rect): string[] {
    const keys: string[] = [];
    for (let x = Math.floor(bounds[0] / bucketSize); x <= Math.floor(bounds[2] / bucketSize); x++) {
      for (let y = Math.floor(bounds[1] / bucketSize); y <= Math.floor(bounds[3] / bucketSize); y++) keys.push(`${x}:${y}`);
    }
    return keys;
  }
  for (const obstacle of terrain) {
    if (!touches(search, obstacle.bounds)) continue;
    const [left, bottom, right, top] = obstacle.bounds;
    const covered: Rect = [Math.max(search[0], left), Math.max(search[1], bottom), Math.min(search[2], right), Math.min(search[3], top)];
    for (const key of bucketKeys(covered)) {
      const bucket = buckets.get(key);
      if (bucket) bucket.push(obstacle);
      else buckets.set(key, [obstacle]);
    }
  }
  return (box: Rect) => bucketKeys(box).some(bucket => buckets.get(bucket)?.some(obstacle => hitsObstacle(box, obstacle)));
}

function hitsObstacle(box: Rect, obstacle: LocalObstacle): boolean {
  if (!touches(box, obstacle.bounds)) return false;
  const padded = expand(box, obstacle.clearance);
  if (obstacle.paths.some(path => crossesLine(path, padded))) return true;
  if (!obstacle.polygon) return false;
  const corner: Point = [padded[0], padded[1]];
  const [outer, ...holes] = obstacle.paths;
  return Boolean(outer && inRing(corner, outer) && !holes.some(hole => inRing(corner, hole)));
}

const STEPS: Point[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const cellKey = ([x, y]: Point) => `${x}:${y}`;

function findCompactPlot(area: number, obstacles: LocalObstacle[], radius: number, requireAnchor: boolean) {
  const reach = Math.min(radius, Math.max(80, Math.sqrt(area) * 1.4));
  const nearby = obstacles.filter(obstacle => touches([-reach, -reach, reach, reach], obstacle.bounds));
  let angle = 0;
  let nearest = reach;
  for (const obstacle of nearby) {
    if (obstacle.polygon) continue;
    for (const path of obstacle.paths) for (let i = 1; i < path.length; i++) {
      const [x, y] = path[i - 1];
      const dx = path[i][0] - x, dy = path[i][1] - y;
      const length = Math.hypot(dx, dy);
      if (length < 4) continue;
      const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / length ** 2));
      const distance = Math.hypot(x + t * dx, y + t * dy);
      if (distance >= nearest) continue;
      nearest = distance;
      angle = Math.atan2(dy, dx);
    }
  }

  const stride = Math.max(2, Math.sqrt(area) / 9, reach / 18);
  const centers: Point[] = [[0, 0]];
  for (let y = -reach; y <= reach; y += stride) for (let x = -reach; x <= reach; x += stride) {
    if (Math.hypot(x, y) <= reach) centers.push([x, y]);
  }
  centers.sort(([x, y], [u, v]) => (x * x + y * y) - (u * u + v * v));

  const cos = Math.cos(angle), sin = Math.sin(angle);
  const toWorld = ([u, v]: Point): Point => [u * cos - v * sin, u * sin + v * cos];
  const toLocal = ([u, v]: Point): Point => [u * cos + v * sin, -u * sin + v * cos];
  const coverage = reach + Math.sqrt(area);
  const terrain = obstacles.filter(obstacle => touches([-coverage, -coverage, coverage, coverage], obstacle.bounds))
    .map(obstacle => {
      const paths = obstacle.paths.map(path => path.map(toLocal));
      return { ...obstacle, paths, bounds: expand(pathBounds(paths), obstacle.clearance) };
    });
  const shapes = [1.45, 0.69, 1, 2.2, 0.455].map(ratio => {
    // Four clipped corners remove two squares of this width. Solve for the paid area.
    const width = Math.sqrt(area / (1 / ratio - 2 * (0.12 / Math.max(1, ratio)) ** 2));
    const w = width / 2, h = width / ratio / 2;
    const bevel = Math.min(w, h) * 0.24;
    const ring: Point[] = [
      [-w + bevel, -h], [w - bevel, -h], [w, -h + bevel], [w, h - bevel],
      [w - bevel, h], [-w + bevel, h], [-w, h - bevel], [-w, -h + bevel], [-w + bevel, -h],
    ];
    return { w, h, ring };
  });
  for (const [x, y] of centers) {
    const [u, v] = toLocal([x, y]);
    for (const { w, h, ring } of shapes) {
      if (requireAnchor && !inRing([-u, -v], ring)) continue;
      const box: Rect = [u - w, v - h, u + w, v + h];
      if (terrain.some(obstacle => hitsObstacle(box, obstacle))) continue;
      const vertices = ring.map(([a, b]) => toWorld([a + u, b + v]));
      if (vertices.some(([a, b]) => Math.hypot(a, b) > radius)) continue;
      return { center: [x, y] as Point, rings: [vertices] };
    }
  }
}

function traceCells(cells: Point[], selected: Set<string>): Point[][] {
  type Edge = { from: Point; to: Point; direction: number };
  const outgoing = new Map<string, Edge[]>();
  const remaining = new Set<Edge>();
  for (const [x, y] of cells) {
    const corners: Point[] = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
    for (const [direction, [dx, dy]] of STEPS.entries()) {
      if (selected.has(cellKey([x + dx, y + dy]))) continue;
      const corner = (direction + 1) % 4;
      const edge = { from: corners[corner], to: corners[(corner + 1) % 4], direction };
      const key = cellKey(edge.from);
      const edges = outgoing.get(key) ?? [];
      edges.push(edge);
      outgoing.set(key, edges);
      remaining.add(edge);
    }
  }

  const rings: Point[][] = [];
  while (remaining.size) {
    const first = remaining.values().next().value!;
    const vertices = [first.from];
    let edge = first;
    for (;;) {
      remaining.delete(edge);
      if (cellKey(edge.to) === cellKey(first.from)) break;
      const options = outgoing.get(cellKey(edge.to)) ?? [];
      const next = [1, 0, 3].map(turn => options.find(option =>
        remaining.has(option) && option.direction === (edge.direction + turn) % 4
      )).find(Boolean);
      if (!next) break;
      if (edge.direction !== next.direction) vertices.push(edge.to);
      edge = next;
    }
    // The starting vertex may be in the middle of a straight edge.
    vertices.push(vertices[0]);
    rings.push(vertices);
  }
  const area = (ring: Point[]) => Math.abs(ring.slice(1).reduce((sum, [x, y], i) =>
    sum + ring[i][0] * y - x * ring[i][1], 0));
  return rings.sort((a, b) => area(b) - area(a));
}

function bevelClearing(rings: Point[][], size: number, canFill: (box: Rect) => boolean): Point[][] {
  const cuts: { ring: number; index: number; before: Point; after: Point }[] = [];
  const fills: typeof cuts = [];
  rings.forEach((ring, r) => {
    const count = ring.length - 1;
    ring.slice(0, count).forEach(([x, y], index) => {
      const previous = ring[(index + count - 1) % count];
      const next = ring[(index + 1) % count];
      const ax = Math.sign(previous[0] - x), ay = Math.sign(previous[1] - y);
      const bx = Math.sign(next[0] - x), by = Math.sign(next[1] - y);
      const turn = ay * bx - ax * by;
      if (!turn || Math.hypot(previous[0] - x, previous[1] - y) < size * 2 ||
          Math.hypot(next[0] - x, next[1] - y) < size * 2) return;
      const before: Point = [x + ax * size, y + ay * size];
      const after: Point = [x + bx * size, y + by * size];
      const corner = { ring: r, index, before, after };
      if (turn > 0) cuts.push(corner);
      else if (canFill(pathBounds([[[x, y], before, after]]))) fills.push(corner);
    });
  });

  // Pair identical triangles so rounding leaves the purchased area unchanged.
  const count = Math.min(cuts.length, fills.length);
  const corners = new Map([...cuts.slice(0, count), ...fills.slice(0, count)]
    .map(corner => [`${corner.ring}:${corner.index}`, [corner.before, corner.after]]));
  return rings.map((ring, r) => {
    const vertices = ring.slice(0, -1).flatMap((point, i) => corners.get(`${r}:${i}`) ?? [point]);
    return [...vertices, vertices[0]];
  });
}

const ROAD_GRID_STEP = 2;
const MERCATOR_RADIUS = 6_378_137;
const RAD = Math.PI / 180;
const mercatorNorth = (lat: number) => MERCATOR_RADIUS * Math.asinh(Math.tan(lat * RAD));

/** Flood from the clicked cell. A component that reaches unverified map data has no usable boundary. */
export function findRoadBlock(origin: Location, obstacles: FarmObstacle[], radius = FARM_SEARCH_RADIUS_METERS) {
  const east = Math.round(origin.lng * RAD * MERCATOR_RADIUS / ROAD_GRID_STEP) * ROAD_GRID_STEP;
  const north = Math.round(mercatorNorth(origin.lat) / ROAD_GRID_STEP) * ROAD_GRID_STEP;
  const project = (lng: number, lat: number): Point => {
    const delta = lng - origin.lng;
    return [(lng - Math.round(delta / 360) * 360) * RAD * MERCATOR_RADIUS - east, mercatorNorth(lat) - north];
  };
  const unproject = ([x, y]: Point): Location => ({
    lng: (east + x) / (RAD * MERCATOR_RADIUS),
    lat: Math.atan(Math.sinh((north + y) / MERCATOR_RADIUS)) / RAD,
  });
  const physicalScale = Math.cos(origin.lat * RAD);
  const limit = Math.floor(radius / physicalScale / ROAD_GRID_STEP);
  const reach = (limit + 0.5) * ROAD_GRID_STEP;
  const terrain = localObstacles(obstacles.filter(obstacle => obstacle.blockBoundary), project,
    (clearance, lat) => clearance / Math.cos(lat * RAD));
  const blocked = indexTerrain(terrain, [-reach, -reach, reach, reach]);
  const cellBox = ([x, y]: Point): Rect =>
    [(x - 0.5) * ROAD_GRID_STEP, (y - 0.5) * ROAD_GRID_STEP, (x + 0.5) * ROAD_GRID_STEP, (y + 0.5) * ROAD_GRID_STEP];
  if (!terrain.length || blocked(cellBox([0, 0]))) return;

  const pending: Point[] = [[0, 0]];
  const visited = new Set(['0:0']);
  const selected = new Set<string>();
  const cells: Point[] = [];
  while (pending.length) {
    const cell = pending.pop()!;
    if (blocked(cellBox(cell))) continue;
    const [x, y] = cell;
    if (Math.abs(x) >= limit || Math.abs(y) >= limit) return;
    cells.push(cell);
    selected.add(cellKey(cell));
    for (const [dx, dy] of STEPS) {
      const next: Point = [x + dx, y + dy];
      const key = cellKey(next);
      if (visited.has(key)) continue;
      visited.add(key);
      pending.push(next);
    }
  }
  cells.sort(([x, y], [u, v]) => x - u || y - v);
  const rings = traceCells(cells, selected).map(ring => ring.map(([x, y]): Point =>
    [(x - 0.5) * ROAD_GRID_STEP, (y - 0.5) * ROAD_GRID_STEP]));
  const footprint: FarmPolygon = bevelClearing(rings, ROAD_GRID_STEP * 0.43, box => !blocked(box))
    .map(ring => ring.map(point => {
      const { lng, lat } = unproject(point);
      return [lng, lat];
    }));
  // The clicked cell may lose a corner when the outline is beveled.
  if (!pointInFarmPolygon(origin.lng, origin.lat, footprint)) return;
  const areaM2 = Math.round(footprint.reduce((area, ring) => {
    const points = ring.map(([lng, lat]) => metersFromFarmPoint(origin, lng, lat));
    return area + points.slice(1).reduce((sum, [x, y], i) => sum + points[i][0] * y - x * points[i][1], 0) / 2;
  }, 0));
  if (areaM2 <= 0) return;
  const [sumX, sumY] = cells.reduce(([u, v], [x, y]): Point => [u + x, v + y], [0, 0]);
  const centerX = sumX / cells.length, centerY = sumY / cells.length;
  const distance = ([x, y]: Point) => (x - centerX) ** 2 + (y - centerY) ** 2;
  const center = cells.reduce((best, cell) => distance(cell) < distance(best) ? cell : best);
  return { ...unproject([center[0] * ROAD_GRID_STEP, center[1] * ROAD_GRID_STEP]), areaM2, footprint };
}

export function findFarmLocation(
  origin: Location,
  areaM2: number,
  obstacles: FarmObstacle[],
  claimed: FarmPolygon[],
  radius = FARM_SEARCH_RADIUS_METERS,
  requireAnchor = false,
): (Location & { footprint: FarmPolygon }) | undefined {
  if (areaM2 <= 0 || areaM2 > Math.PI * radius ** 2) return;
  const cellCount = Math.max(32, Math.min(196, Math.round(areaM2 / 50)));
  const step = Math.sqrt(areaM2 / cellCount);
  const search: Rect = [-radius, -radius, radius, radius];

  const protectedLand: FarmObstacle[] = claimed.map(coordinates => ({
    geometry: { type: 'Polygon', coordinates }, clearance: 0.3,
  }));
  const terrain = localObstacles([...obstacles, ...protectedLand], (lng, lat) => metersFromFarmPoint(origin, lng, lat));
  function plotAt([x, y]: Point, rings: Point[][]) {
    const footprint: FarmPolygon = rings.map(ring => ring.map(([east, north]) => {
      const { lng, lat } = offsetFarmPoint(origin, east, north);
      return [lng, lat];
    }));
    return { ...offsetFarmPoint(origin, x, y), footprint };
  }
  const compact = findCompactPlot(areaM2, terrain, radius, requireAnchor);
  if (compact) return plotAt(compact.center, compact.rings);

  const blocked = indexTerrain(terrain, search);

  const available = new Map<string, boolean>();
  const canClearBox = (box: Rect) =>
    Math.hypot(Math.max(Math.abs(box[0]), Math.abs(box[2])), Math.max(Math.abs(box[1]), Math.abs(box[3]))) <= radius &&
    !blocked(box);
  function isClear(cell: Point) {
    const key = cellKey(cell);
    const known = available.get(key);
    if (known !== undefined) return known;
    const [x, y] = cell;
    const box: Rect = [(x - 0.5) * step, (y - 0.5) * step, (x + 0.5) * step, (y + 0.5) * step];
    const clear = canClearBox(box);
    available.set(key, clear);
    return clear;
  }

  const candidates: Point[] = [];
  const limit = requireAnchor ? 0 : Math.floor(radius / step);
  for (let x = -limit; x <= limit; x++) for (let y = -limit; y <= limit; y++) candidates.push([x, y]);
  const fromAnchor = ([x, y]: Point) => x * x + y * y;
  candidates.sort((a, b) => fromAnchor(a) - fromAnchor(b));
  const exhausted = new Set<string>();
  for (const seed of candidates) {
    if (exhausted.has(cellKey(seed)) || !isClear(seed)) continue;
    const cells: Point[] = [];
    const selected = new Set<string>();
    const visited = new Set([cellKey(seed)]);
    const frontier = [seed];
    const fromSeed = ([x, y]: Point) => (x - seed[0]) ** 2 + (y - seed[1]) ** 2 + 0.3 * fromAnchor([x, y]);
    while (frontier.length && cells.length < cellCount) {
      frontier.sort((a, b) => fromSeed(b) - fromSeed(a));
      const cell = frontier.pop()!;
      cells.push(cell);
      selected.add(cellKey(cell));
      for (const [dx, dy] of STEPS) {
        const neighbor: Point = [cell[0] + dx, cell[1] + dy];
        const key = cellKey(neighbor);
        if (visited.has(key)) continue;
        visited.add(key);
        if (isClear(neighbor)) frontier.push(neighbor);
      }
    }
    if (cells.length < cellCount) {
      for (const cell of cells) exhausted.add(cellKey(cell));
      continue;
    }

    // Use a selected cell for the marker even when the polygon bends around a hole.
    const average: Point = [cells.reduce((sum, cell) => sum + cell[0], 0) / cellCount,
      cells.reduce((sum, cell) => sum + cell[1], 0) / cellCount];
    const distanceToAverage = ([x, y]: Point) => (x - average[0]) ** 2 + (y - average[1]) ** 2;
    const [x, y] = cells.reduce((best, cell) => distanceToAverage(cell) < distanceToAverage(best) ? cell : best);
    const rings = traceCells(cells, selected).map(ring => ring.map(([cx, cy]): Point =>
      [(cx - 0.5) * step, (cy - 0.5) * step]));
    return plotAt([x * step, y * step], bevelClearing(rings, step * 0.43, canClearBox));
  }
}

export function findFarmParcel(origin: Location, fallbackAreaM2: number, obstacles: FarmObstacle[], occupied: FarmPolygon[]): FarmParcel | undefined {
  const block = findRoadBlock(origin, obstacles);
  if (block && !occupied.some(other => farmPolygonsOverlap(block.footprint, other))) {
    const { areaM2, ...location } = block;
    return { location, areaM2, placement: 'road-block' };
  }

  const location = findFarmLocation(origin, fallbackAreaM2, obstacles, occupied, FARM_SEARCH_RADIUS_METERS, true);
  if (location && pointInFarmPolygon(origin.lng, origin.lat, location.footprint)) {
    return { location, areaM2: fallbackAreaM2, placement: 'terrain' };
  }
}

export function findRegionFarmLocation(origin: Location, areaM2: number, district: FarmPolygon,
  obstacles: FarmObstacle[], occupied: FarmPolygon[]) {
  const [[south, west], [north, east]] = getFarmPolygonBounds(district);
  const [[searchSouth, searchWest], [searchNorth, searchEast]] = getFarmBounds(origin, (4 * FARM_SEARCH_RADIUS_METERS) ** 2);
  const [enclosure] = polygonFromFarmBounds([
    [Math.min(south, searchSouth), Math.min(west, searchWest)],
    [Math.max(north, searchNorth), Math.max(east, searchEast)],
  ]);
  const [outer, ...holes] = district;
  const outside: FarmObstacle = {
    geometry: { type: 'MultiPolygon', coordinates: [[enclosure, outer], ...holes.map(hole => [hole])] },
    clearance: 0.3,
  };
  return findFarmLocation(origin, areaM2, [...obstacles, outside], occupied);
}
