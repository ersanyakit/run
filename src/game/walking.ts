import type { VillagePoint } from './village';

export const EXPLORER_ZOOM = 20.75;
export const FAST_RUN_SPEED = 12;
export const MAX_TRAVEL_FRAME_SECONDS = .12;

const DEGREE = 111195;
const lngScale = (lat: number) => DEGREE * Math.cos(lat * Math.PI / 180);

export function walkDelta(a: VillagePoint, b: VillagePoint) {
  return { east: (b.lng - a.lng) * lngScale(a.lat), north: (b.lat - a.lat) * DEGREE };
}

export function walkStep(origin: VillagePoint, east: number, north: number, metres: number) {
  const magnitude = Math.hypot(east, north);
  if (magnitude === 0) return origin;
  return {
    lng: Math.max(-179.999, Math.min(179.999, origin.lng + metres * east / magnitude / lngScale(origin.lat))),
    lat: Math.max(-85, Math.min(85, origin.lat + metres * north / magnitude / DEGREE)),
  };
}

export function screenDirection(x: number, y: number, bearing: number) {
  const angle = bearing * Math.PI / 180;
  return { east: x * Math.cos(angle) - y * Math.sin(angle), north: -x * Math.sin(angle) - y * Math.cos(angle) };
}

// Virtual travel in metres/second. GPS speed only limits how fast we catch up to a real fix.
export function travelPace(strength: number | undefined, gps: boolean) {
  if (gps) return 3.5;
  const fullSpeed = 8;
  if (strength === undefined) return fullSpeed;
  const push = Math.max(0, Math.min(1, (strength - .12) / .88));
  return 1.1 + (fullSpeed - 1.1) * push ** 2;
}
