import type { Experience } from './api';
import type { PepperVariety } from '../game/peppers';
import { buildCourse } from './course';

// Straight portions of the bridge decks from OpenStreetMap via OpenFreeMap.
// The two Bosphorus starts use opposite carriageways.
export const bridges = {
  osmangazi: { name: 'Osmangazi Köprüsü', direction: 'Dilovası → Altınova', line: [[29.51655,40.7597],[29.51554,40.7535]] },
  galata: { name: 'Galata Köprüsü', direction: 'Eminönü → Karaköy', line: [[28.97194,41.01834],[28.97450,41.02186]] },
  temmuz: { name: '15 Temmuz Şehitler Köprüsü', direction: 'Ortaköy → Beylerbeyi', line: [[29.033281,41.046475],[29.038410,41.041568]] },
  bogazici: { name: 'Boğaziçi Köprüsü', direction: 'Beylerbeyi → Ortaköy', line: [[29.038351,41.041810],[29.033485,41.046475]] },
};
export type Bridge = keyof typeof bridges;
export interface Room {
  hostStats: Experience;
  guestStats: Experience;
  reward: number;
  variety: PepperVariety;
  code: string; link: string; track: Bridge; joined: boolean; host: string; guest: string; member?: boolean; targeted?: boolean }
export function bridgeCourse({ track, code }: Room) {
  return { ...buildCourse(bridges[track].line.map(([lng,lat]) => ({lng,lat})), track, false), room: code };
}
