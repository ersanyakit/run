import { arenaBounds, type VillageArena, type VillagePoint as Point } from './village';
import { FAST_RUN_SPEED, MAX_TRAVEL_FRAME_SECONDS, walkDelta } from './walking';

type Vertex = Point & { links: Set<Vertex> };
type Edge = { a: Vertex; b: Vertex };
type Fix = Edge & { point: Point; gap: number };

export function distance(a: Point, b: Point) {
  const { east, north } = walkDelta(a, b);
  return Math.hypot(east, north);
}

export function azimuth(a: Point, b: Point) {
  const { east, north } = walkDelta(a, b);
  return Math.atan2(east, north);
}

// Keep only the parts of existing streets outside the stadium footprint.
function clipArena(lines: number[][][], arena: VillageArena) {
  const [west, south, east, north] = arenaBounds(arena, 76, 57);
  const result: number[][][] = [];
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      if (Math.max(a[0], b[0]) < west || Math.min(a[0], b[0]) > east ||
          Math.max(a[1], b[1]) < south || Math.min(a[1], b[1]) > north) {
        result.push([a, b]);
        continue;
      }
      let enter = 0, exit = 1;
      for (const [q, d, low, high] of [[a[0], dx, west, east], [a[1], dy, south, north]]) {
        if (!d) continue;
        const t = (low - q) / d, u = (high - q) / d;
        enter = Math.max(enter, Math.min(t, u));
        exit = Math.min(exit, Math.max(t, u));
      }
      if (enter >= exit) { result.push([a, b]); continue; }
      const pointAt = (t: number) => [a[0] + t * dx, a[1] + t * dy];
      if (enter > 0) result.push([a, pointAt(enter)]);
      if (exit < 1) result.push([pointAt(exit), b]);
    }
  }
  return result;
}

// Shared tile vertices form junctions. Crossing lines with no common node (such as bridges) remain separate.
export class Streets {
  private edges: Edge[] = [];
  constructor(readonly origin: Point, readonly lines: number[][][], arenas: VillageArena[] = []) {
    const nearby = arenas.filter(arena => distance(origin, arena) < 1050);
    const paths = nearby.reduce(clipArena, lines);
    const nodes = new Map<string, Vertex>();
    for (const line of paths) {
      let previous: Vertex | undefined;
      for (const [lng, lat] of line) {
        const point = { lng, lat };
        if (distance(origin, point) > 950) { previous = undefined; continue; }
        const key = lng.toFixed(6) + '/' + lat.toFixed(6);
        let node = nodes.get(key);
        if (!node) {
          node = { lng, lat, links: new Set<Vertex>() };
          nodes.set(key, node);
        }
        if (previous && node !== previous && !previous.links.has(node)) {
          this.edges.push({ a: previous, b: node });
          previous.links.add(node);
          node.links.add(previous);
        }
        previous = node;
      }
    }
  }

  nearbyRoads(position: Point, range: number): [Point, Point][] {
    return this.edges.flatMap(({ a, b }) =>
      distance(position, a) + distance(position, b) <= distance(a, b) + 2 * range ? [[a, b]] : [],
    );
  }

  hasRoad([a, b]: readonly [Point, Point]) {
    const equal = (p: Point, q: Point) => p.lng === q.lng && p.lat === q.lat;
    return this.edges.some(edge =>
      (equal(a, edge.a) && equal(b, edge.b)) || (equal(a, edge.b) && equal(b, edge.a)),
    );
  }

  hasRoadPassage([a, b]: readonly [Point, Point], from: Point, to: Point) {
    const direction = walkDelta(a, b);
    const length = Math.hypot(direction.east, direction.north);
    if (!length || distance(from, to) > FAST_RUN_SPEED * MAX_TRAVEL_FRAME_SECONDS + .002) return false;
    return [from, to].every(point => {
      const offset = walkDelta(a, point);
      const along = (offset.east * direction.east + offset.north * direction.north) / length;
      const across = (offset.east * direction.north - offset.north * direction.east) / length;
      return along >= -.002 && along <= length + .002 && Math.abs(across) < .002;
    });
  }

  nearest(query: Point, maxGap = 350, heading?: number): Fix | undefined {
    let best: Fix | undefined;
    for (const { a, b } of this.edges) {
      const d = walkDelta(a, b);
      const q = walkDelta(a, query);
      const t = Math.min(1, Math.max(0, (q.east * d.east + q.north * d.north) / (d.east ** 2 + d.north ** 2)));
      const point = { lng: a.lng + (b.lng - a.lng) * t, lat: a.lat + (b.lat - a.lat) * t };
      const gap = distance(query, point);
      if (gap > maxGap) continue;
      if (best && heading !== undefined && Math.abs(gap - best.gap) < .0001) {
        const alignment = Math.abs(Math.cos(azimuth(a, b) - heading));
        const previousAlignment = Math.abs(Math.cos(azimuth(best.a, best.b) - heading));
        if (alignment > previousAlignment) best = { a, b, point, gap };
      } else if (!best || gap < best.gap) {
        best = { a, b, point, gap };
      }
    }
    return best;
  }

  // Pick the outgoing street closest to the requested direction. Never step off an edge.
  steer(from: Point, direction: number, previous?: Point, heading?: number) {
    const edge = this.nearest(from, .0001, heading);
    if (!edge) return;
    const node = [edge.a, edge.b].find(v => distance(v, from) < .0001);
    const targets = node ? [...node.links] : [edge.a, edge.b];
    const score = (v: Point) => Math.cos(azimuth(from, v) - direction);
    const choices = targets.filter(v => !previous || distance(previous, v) > .05);
    const target = choices.sort((a,b) => score(b) - score(a))[0];
    if (!target) return;
    const back = node ?? (target === edge.a ? edge.b : edge.a);
    return { target, back, junction: node && choices.length > 1 ? choices : undefined };
  }

  route(from: Point, goal: Point, maxGap = 5, heading?: number): Point[] | undefined {
    const start = this.nearest(from, .0001, heading);
    const end = this.nearest(goal, maxGap);
    if (!start || !end) return;
    if (start.a === end.a && start.b === end.b) return [end.point];
    const cost = new Map<Vertex, number>();
    const parent = new Map<Vertex, Vertex>();
    const queue = new Set([start.a, start.b]);
    for (const v of queue) cost.set(v, distance(start.point, v));
    let finish: Vertex | undefined;
    let best = Infinity;
    while (queue.size) {
      let current: Vertex | undefined;
      let min = Infinity;
      for (const v of queue) {
        const estimate = cost.get(v)! + distance(v, end.point);
        if (estimate < min) { current = v; min = estimate; }
      }
      if (!current || min >= best) break;
      queue.delete(current);
      if (current === end.a || current === end.b) { best = min; finish = current; continue; }
      for (const next of current.links) {
        const value = cost.get(current)! + distance(current, next);
        if (value >= (cost.get(next) ?? Infinity)) continue;
        cost.set(next, value);
        parent.set(next, current);
        queue.add(next);
      }
    }
    if (!finish) return;
    const path: Point[] = [end.point];
    for (let v: Vertex | undefined = finish; v; v = parent.get(v)) path.push({ lng: v.lng, lat: v.lat });
    return path.reverse();
  }
}

export const angleDelta = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export class StreetWalker {
  private route: Point[] = [];
  private steering?: number;
  private back?: Point;
  private blocked = false;
  turnedBack = false;
  constructor(public streets: Streets, public position: Point, public heading: number) {}

  fork() {
    const walker = new StreetWalker(this.streets, this.position, this.heading);
    walker.route = this.route.slice();
    walker.steering = this.steering;
    walker.back = this.back;
    walker.blocked = this.blocked;
    return walker;
  }

  stop() {
    this.route = [];
    this.steering = undefined;
    this.back = undefined;
    this.blocked = false;
    this.turnedBack = false;
  }

  get followingRoute() { return this.steering === undefined && this.route.length > 0; }

  goTo(goal: Point, maxGap?: number) {
    const path = this.streets.route(this.position, goal, maxGap, this.heading);
    if (!path) return false;
    this.stop();
    this.route = path;
    return true;
  }

  // A held direction is relative to the camera. Choose a new edge only at junctions
  // or when the player deliberately changes direction, never during a camera turn.
  advance(
    metres: number, bearing: number, stick?: number, turnAtJunction = false,
    onPassage?: (from: Point, to: Point) => void, takeTurn?: (exits: Point[]) => number | undefined,
  ) {
    this.turnedBack = false;
    if (stick === undefined && this.steering !== undefined) this.stop();
    if (stick !== undefined && (this.steering === undefined || (!turnAtJunction && Math.abs(angleDelta(stick - this.steering)) > .45))) {
      this.stop();
      this.steering = stick;
    }
    let left = metres;
    while (left > 0) {
      if (!this.route.length && stick !== undefined && !this.blocked) {
        let next = this.streets.steer(this.position, (turnAtJunction ? this.heading : bearing) + stick, this.back, this.heading);
        if (next?.junction && takeTurn) {
          const turn = takeTurn(next.junction);
          if (turn !== undefined) {
            next = this.streets.steer(this.position, this.heading + turn, this.back, this.heading) ?? next;
          }
        }
        if (!next) {
          const reverse = turnAtJunction && this.back && this.streets.steer(this.position, this.heading + Math.PI, undefined, this.heading);
          if (!reverse) { this.blocked = true; break; }
          this.back = reverse.back;
          this.route.push(reverse.target);
          this.heading = azimuth(this.position, reverse.target);
          this.turnedBack = true;
          break;
        }
        this.back = next.back;
        this.route.push(next.target);
      }
      const target = this.route[0];
      if (!target) break;
      const from = this.position;
      const gap = distance(from, target);
      if (gap > .001) this.heading = azimuth(this.position, target);
      if (gap <= left) {
        this.position = { lng: target.lng, lat: target.lat };
        this.route.shift();
        left -= gap;
      } else {
        const fraction = left / gap;
        this.position = {
          lng: this.position.lng + (target.lng - this.position.lng) * fraction,
          lat: this.position.lat + (target.lat - this.position.lat) * fraction,
        };
        left = 0;
      }
      if (gap > 0) onPassage?.(from, this.position);
    }
    return metres - left;
  }
}
