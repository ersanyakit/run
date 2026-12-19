import { PepperVariety } from './peppers';
import { distance, type Streets } from './streets';
import { walkDelta } from './walking';
import type { VillagePoint } from './village';

type Point = VillagePoint;
type Road = readonly [Point, Point];
export type RunPepper = { id: string; road: Road; point: Point; variety: PepperVariety };
type Pickup = { id: string; variety: PepperVariety; point: Point; from: Point; to: Point; road: Road };
export type RunReceipt = { version: 1; seed: number; pickups: Pickup[] };

const varieties = Object.values(PepperVariety);
const pointKey = ({ lng, lat }: Point) => lng.toFixed(7) + ',' + lat.toFixed(7);
const cellSize = .0001;
const cell = (degrees: number) => Math.floor(degrees / cellSize);
const cellKey = (x: number, y: number) => x + '/' + y;

// Deterministic placement for a round. The seed makes rounds vary and lets the rules be replayed.
function randomFor(key: string, seed: number) {
  let value = seed ^ 2166136261;
  for (let i = 0; i < key.length; i++) value = Math.imul(value ^ key.charCodeAt(i), 16777619);
  value = Math.imul(value ^ (value >>> 16), 2246822507);
  return ((value ^ (value >>> 13)) >>> 0) / 4294967296;
}

export function roadPeppers(road: Road, seed: number): RunPepper[] {
  const forward = pointKey(road[0]) < pointKey(road[1]);
  const [a, b] = forward ? road : [road[1], road[0]];
  const id = pointKey(a) + '/' + pointKey(b);
  const length = distance(a, b);
  const slots = Math.max(1, Math.floor(length / 11));
  const drops: RunPepper[] = [];
  for (let slot = 0; slot < slots; slot++) {
    const key = id + '/' + slot;
    if (length < 3 && randomFor(key + '/place', seed) > length / 3) continue;
    const t = (slot + .22 + .56 * randomFor(key + '/position', seed)) / slots;
    drops.push({
      id: key, road: [{ lng: a.lng, lat: a.lat }, { lng: b.lng, lat: b.lat }],
      point: { lng: a.lng + (b.lng - a.lng) * t, lat: a.lat + (b.lat - a.lat) * t },
      variety: varieties[Math.floor(randomFor(key + '/variety', seed) * varieties.length)],
    });
  }
  return drops;
}

function touches(from: Point, to: Point, point: Point) {
  const direction = walkDelta(from, to);
  const offset = walkDelta(from, point);
  const squared = direction.east ** 2 + direction.north ** 2;
  if (!squared) return false;
  const along = (direction.east * offset.east + direction.north * offset.north) / squared;
  if (along < 0 || along > 1) return false;
  return Math.hypot(offset.east - along * direction.east, offset.north - along * direction.north) < .002;
}

export function verifyPickup(pickup: Pickup, seed: number, streets: Streets) {
  const expected = roadPeppers(pickup.road, seed).find(drop => drop.id === pickup.id);
  return Boolean(expected && expected.variety === pickup.variety
    && distance(expected.point, pickup.point) < .002
    && streets.hasRoad(pickup.road)
    && streets.hasRoadPassage(pickup.road, pickup.from, pickup.to)
    && touches(pickup.from, pickup.to, expected.point));
}

// The caller supplies the trusted road graph at each position, not data from the receipt.
export function verifyRunReceipt(receipt: RunReceipt, streetsAt: (point: Point) => Streets | undefined) {
  if (receipt.version !== 1 || !Number.isInteger(receipt.seed) || receipt.seed < 0 || receipt.seed > 0xffffffff) return false;
  const seen = new Set<string>();
  const places = new Set<string>();
  for (const pickup of receipt.pickups) {
    const streets = streetsAt(pickup.point);
    const place = pointKey(pickup.point);
    if (!streets || seen.has(pickup.id) || places.has(place) || !verifyPickup(pickup, receipt.seed, streets)) return false;
    seen.add(pickup.id);
    places.add(place);
  }
  return true;
}

export class PepperRun {
  readonly seed = crypto.getRandomValues(new Uint32Array(1))[0];
  readonly pickups = new Map<string, Pickup>();
  private readonly pickedPlaces = new Set<string>();
  private readonly travelled = new Map<string, Road[]>();

  available(drop: RunPepper) {
    if (this.pickups.has(drop.id) || this.pickedPlaces.has(pointKey(drop.point))) return false;
    const passages = this.travelled.get(cellKey(cell(drop.point.lng), cell(drop.point.lat)));
    return !passages?.some(([from, to]) => touches(from, to, drop.point));
  }

  // Use geographic passages so the same road stays cleared after a tile or edge changes.
  markPassage(from: Point, to: Point) {
    const west = cell(Math.min(from.lng, to.lng));
    const east = cell(Math.max(from.lng, to.lng));
    const south = cell(Math.min(from.lat, to.lat));
    const north = cell(Math.max(from.lat, to.lat));
    for (let x = west; x <= east; x++) {
      for (let y = south; y <= north; y++) {
        const key = cellKey(x, y);
        const segments = this.travelled.get(key);
        if (!segments) {
          this.travelled.set(key, [[from, to]]);
          continue;
        }
        const last = segments.at(-1);
        if (last && last[1] === from && touches(last[0], to, from)) {
          segments[segments.length - 1] = [last[0], to];
        } else if (!segments.some(([a, b]) => touches(a, b, from) && touches(a, b, to))) {
          segments.push([from, to]);
        }
      }
    }
  }

  receipt(): RunReceipt {
    return { version: 1, seed: this.seed, pickups: [...this.pickups.values()] };
  }

  nearby(streets: Streets, position: Point) {
    return streets.nearbyRoads(position, 85)
      .flatMap(road => roadPeppers(road, this.seed))
      .filter(drop => this.available(drop) && distance(position, drop.point) <= 85);
  }

  collect(drops: RunPepper[], from: Point, to: Point, streets: Streets) {
    const collected: Pickup[] = [];
    for (const drop of drops) {
      if (!this.available(drop) || !touches(from, to, drop.point)) continue;
      const pickup = { ...drop, from, to };
      if (!verifyPickup(pickup, this.seed, streets)) continue;
      this.pickups.set(pickup.id, pickup);
      this.pickedPlaces.add(pointKey(pickup.point));
      collected.push(pickup);
    }
    return collected;
  }
}
