import route from './practiceCourse.json';
import { loadStreetLines } from '../game/farmLandData';
import { azimuth, distance, StreetWalker, Streets } from '../game/streets';
import type { VillagePoint } from '../game/village';

export interface Course {
  key: string;
  points: VillagePoint[];
  distances: number[];
  lengthMM: number;
  local: boolean;
}
function buildCourse(points: VillagePoint[], key: string, local: boolean): Course {
  const distances = points.reduce<number[]>((totals, point, index) => {
    totals.push(index ? totals[index - 1] + distance(points[index - 1], point) * 1000 : 0);
    return totals;
  }, []);
  return { key, points, distances, lengthMM: Math.floor(distances[distances.length - 1]), local };
}
export const defaultCourse = buildCourse(route.waypoints.map(([lng, lat]) => ({ lng, lat })), 'kadikoy-v2', false);

export function pointAlong(course: Course, mm: number) {
  const i = course.distances.findIndex(total => total > mm);
  const end = i < 1 ? course.points.length - 1 : i;
  const a = course.points[end - 1], b = course.points[end];
  const ratio = Math.max(0, Math.min(1, (mm - course.distances[end - 1]) / (course.distances[end] - course.distances[end - 1])));
  return { point: { lng: a.lng + (b.lng - a.lng) * ratio, lat: a.lat + (b.lat - a.lat) * ratio }, heading: azimuth(a, b) };
}

export async function neighborhoodCourse(origin: VillagePoint) {
  const graph = new Streets(origin, await loadStreetLines(origin));
  const road = graph.nearest(origin, 220);
  if (!road) return undefined;
  const sample = (heading: number) => {
    const walker = new StreetWalker(graph, road.point, heading);
    const points = [road.point];
    const used = new Set<string>();
    let total = 0;
    while (total < 720) {
      const moved = walker.advance(5, walker.heading, 0, true, (_from, to) => {
        if (distance(points[points.length - 1], to) > .015) points.push(to);
      });
      if (!moved || walker.turnedBack) break;
      const key = walker.position.lng.toFixed(5) + ',' + walker.position.lat.toFixed(5);
      if (used.has(key)) break;
      used.add(key);
      total += moved;
    }
    return points;
  };
  const forwards = azimuth(road.a, road.b);
  const candidates = [forwards, forwards + Math.PI].map((heading, i) => buildCourse(
    sample(heading), 'road-v2:' + road.point.lng.toFixed(5) + ':' + road.point.lat.toFixed(5) + ':' + i, true,
  ));
  return candidates.filter(course => course.lengthMM >= 18000).sort((a, b) => b.lengthMM - a.lengthMM)[0];
}

export function locateNeighborhood(): Promise<VillagePoint | undefined> {
  return new Promise(resolve => {
    let finished = false;
    const settle = (result?: VillagePoint) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      resolve(result);
    };
    const timer = window.setTimeout(settle, 6100);
    const app = window.Telegram?.WebApp;
    const manager = app?.isVersionAtLeast?.('8.0') ? app.LocationManager : undefined;
    const browser = () => {
      if (finished) return;
      if (!navigator.geolocation) { settle(); return; }
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => settle({ lat: coords.latitude, lng: coords.longitude }),
        () => settle(),
        { maximumAge: 120000, timeout: 3900 },
      );
    };
    if (!manager) { browser(); return; }
    try {
      manager.init(() => {
        if (finished) return;
        if (!manager.isLocationAvailable) { browser(); return; }
        manager.getLocation(fix => {
          if (fix) settle({ lat: fix.latitude, lng: fix.longitude });
          else browser();
        });
      });
    } catch { browser(); }
  });
}
