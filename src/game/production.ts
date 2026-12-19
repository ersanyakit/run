import { PepperVariety } from './peppers';
import type { VillageBuilding } from './village';

export function cropProgress(field: Pick<VillageBuilding, 'plantedAt' | 'readyAt' | 'constructionReadyAt'>, now: number) {
  if (field.constructionReadyAt > now) return { phase: 'building', remaining: field.constructionReadyAt - now, percent: 0 } as const;
  if (!field.readyAt) return { phase: 'empty', remaining: 0, percent: 0 } as const;
  if (now < field.plantedAt) return { phase: 'waiting', remaining: field.plantedAt - now, percent: 0 } as const;
  if (now >= field.readyAt) return { phase: 'ready', remaining: 0, percent: 100 } as const;
  const percent = Math.floor(100 * (now - field.plantedAt) / (field.readyAt - field.plantedAt));
  return { phase: 'growing', remaining: field.readyAt - now, percent } as const;
}

export function timeLeft(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < 60) return s + ' sn';
  if (s < 3600) return Math.floor(s / 60) + ' dk ' + s % 60 + ' sn';
  return Math.floor(s / 3600) + ' sa ' + Math.floor(s / 60) % 60 + ' dk';
}

export function collectionProgress(mask: number) {
  const varieties = Object.values(PepperVariety);
  const earned = varieties.filter((_, i) => mask & (1 << i));
  const count = earned.length;
  const rank = count === varieties.length ? 'Hasat ustası' : count >= 6 ? 'Bahçıvan' : count >= 3 ? 'Yetiştirici' : 'Çırak';
  const target = [3, 6, varieties.length].find(n => n > count);
  return { earned, rank, target, count };
}

// Match CropEconomy.settle, including repeated varieties within the same order.
export function harvestQuote(economy: { limit: number; issued: number[]; returned: number[] } | undefined,
  picks: PepperVariety[]) {
  if (!economy) return { tokens: picks.length, recycled: 0 };
  const available = economy.issued.map(value => Math.max(0, economy.limit - value));
  const reserve = [...economy.returned];
  const varieties = Object.values(PepperVariety);
  let tokens = 0;
  let recycled = 0;
  for (const pick of picks) {
    const id = varieties.indexOf(pick);
    if (reserve[id] > 0) {
      reserve[id]--;
      recycled++;
    } else if (available[id] > 0) {
      available[id]--;
    } else continue;
    tokens++;
  }
  return { tokens, recycled };
}
