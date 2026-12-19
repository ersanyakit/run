import route from './practiceCourse.json';
import { PepperVariety } from '../game/peppers';
import { azimuth, distance } from '../game/streets';
import { walkStep } from '../game/walking';
import type { Drop, RunState } from './api';

const points = route.waypoints.map(([lng, lat]) => ({ lng, lat }));
const distances = points.reduce<number[]>((totals, point, index) => {
  totals.push(index ? totals[index - 1] + distance(points[index - 1], point) * 1000 : 0);
  return totals;
}, []);
export const practiceLength = distances[distances.length - 1];

function sample(mm: number) {
  const i = distances.findIndex(total => total > mm);
  const end = i < 1 ? points.length - 1 : i;
  const a = points[end - 1], b = points[end];
  const ratio = Math.max(0, Math.min(1, (mm - distances[end - 1]) / (distances[end] - distances[end - 1])));
  return {
    point: { lng: a.lng + (b.lng - a.lng) * ratio, lat: a.lat + (b.lat - a.lat) * ratio },
    heading: azimuth(a, b) * 180 / Math.PI,
  };
}
type PracticePepper = { number: number; lane: number; drop: Drop };

export function practicePeppers(): PracticePepper[] {
  const kinds = Object.values(PepperVariety);
  return Array.from({ length: Math.floor((practiceLength - 5000) / 11000) }, (_, number) => {
    const { point, heading } = sample(number * 11000 + 5000);
    const lane = [1, 0, 2, 1, 2, 0][number % 6];
    const angle = heading * Math.PI / 180;
    const offset = lane - 1;
    const drop = walkStep(point, Math.cos(angle) * Math.sign(offset), -Math.sin(angle) * Math.sign(offset), Math.abs(offset) * 1.15);
    return { number, lane, drop: { ...drop, number, variety: kinds[number % kinds.length] } };
  });
}

export function makePracticeState(mm: number, lane: number, drops: PracticePepper[], collected: number): RunState {
  const { point, heading } = sample(mm);
  return {
    id: 'practice', sequence: 0, mm, lane, position: { ...point, timestamp: Date.now(), accuracy: 0 },
    heading, speed: 8, drops: drops.slice(0, 9).map(item => item.drop), eligible: [], claimed: [], collected, closed: false,
  };
}
