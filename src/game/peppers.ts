export enum PepperVariety {
  Kapia = 'kapia',
  LongGreen = 'long-green',
  Charleston = 'charleston',
  Bell = 'bell',
  Paste = 'paste',
  Hot = 'hot',
  Sweet = 'sweet',
  Jalapeno = 'jalapeno',
  Habanero = 'habanero',
  Chili = 'chili',
  Hungarian = 'hungarian',
  Purple = 'purple',
}

interface PepperProfile {
  name: string;
  fruit: string;
  highlight: string;
  foliage: string;
  shape: 'tapered' | 'blocky' | 'lantern' | 'oval';
  width: number;
  length: number;
}

export const PEPPERS: Record<PepperVariety, PepperProfile> = {
  [PepperVariety.Kapia]: { name: 'Kapia Pepper', fruit: '#d93229', highlight: '#ff8a51', foliage: '#469f48', shape: 'tapered', width: 6, length: 15 },
  [PepperVariety.LongGreen]: { name: 'Long Green Pepper', fruit: '#6ca52e', highlight: '#c3e36a', foliage: '#358d48', shape: 'tapered', width: 3.5, length: 20 },
  [PepperVariety.Charleston]: { name: 'Charleston Pepper', fruit: '#bbce47', highlight: '#f1f4a0', foliage: '#57964b', shape: 'tapered', width: 4.8, length: 17 },
  [PepperVariety.Bell]: { name: 'Bell Pepper', fruit: '#e53e35', highlight: '#ffa058', foliage: '#368041', shape: 'blocky', width: 9, length: 11 },
  [PepperVariety.Paste]: { name: 'Paste Pepper', fruit: '#a82827', highlight: '#f46a54', foliage: '#568944', shape: 'blocky', width: 8, length: 14 },
  [PepperVariety.Hot]: { name: 'Hot Pepper', fruit: '#fa5a26', highlight: '#ffc271', foliage: '#4a922f', shape: 'tapered', width: 4.5, length: 13 },
  [PepperVariety.Sweet]: { name: 'Sweet Pepper', fruit: '#edac27', highlight: '#ffeb7c', foliage: '#65a045', shape: 'oval', width: 8, length: 12 },
  [PepperVariety.Jalapeno]: { name: 'Jalapeno Pepper', fruit: '#24813d', highlight: '#9fce65', foliage: '#41783d', shape: 'oval', width: 5, length: 13 },
  [PepperVariety.Habanero]: { name: 'Habanero Pepper', fruit: '#f47b25', highlight: '#ffd77a', foliage: '#618d43', shape: 'lantern', width: 8, length: 10 },
  [PepperVariety.Chili]: { name: 'Chili Pepper', fruit: '#e32d42', highlight: '#ff8c98', foliage: '#4f9f57', shape: 'tapered', width: 3.2, length: 17 },
  [PepperVariety.Hungarian]: { name: 'Hungarian Pepper', fruit: '#f2ce45', highlight: '#fff2aa', foliage: '#51914d', shape: 'tapered', width: 5.5, length: 18 },
  [PepperVariety.Purple]: { name: 'Purple Pepper', fruit: '#823db2', highlight: '#d390ed', foliage: '#63875a', shape: 'blocky', width: 7, length: 11 },
};

export const DEFAULT_PEPPER = PepperVariety.Kapia;

export function getPepperVariety(value: unknown): PepperVariety {
  return typeof value === 'string' && Object.hasOwn(PEPPERS, value)
    ? value as PepperVariety
    : DEFAULT_PEPPER;
}

export const HARVEST_COOLDOWN_HOURS = 24;
const HARVESTED_DISPLAY_HOURS = 2;
const READY_TOLERANCE_HOURS = 0.01;

export type CropArtwork = 'planted' | 'sprouts' | 'foliage' | 'fruit' | 'harvested';

export interface CropStage {
  level: number;
  name: string;
  description: string;
  artwork: CropArtwork;
}

export const CROP_STAGES: readonly CropStage[] = [
  { level: 1, name: 'Newly Planted', description: 'The seeds have been planted in the soil.', artwork: 'planted' },
  { level: 2, name: 'Germination', description: 'The seeds have started to germinate.', artwork: 'planted' },
  { level: 3, name: 'Sprouting', description: 'The first shoots have broken through the soil.', artwork: 'sprouts' },
  { level: 4, name: 'Seedling Growth', description: 'Small pepper plants have formed.', artwork: 'sprouts' },
  { level: 5, name: 'Vegetative Growth', description: 'The stems and leaves are developing.', artwork: 'foliage' },
  { level: 6, name: 'Budding', description: 'Flower buds are forming.', artwork: 'foliage' },
  { level: 7, name: 'Flowering', description: 'The pepper plants are blooming.', artwork: 'foliage' },
  { level: 8, name: 'Fruit Setting', description: 'The first small peppers are forming.', artwork: 'fruit' },
  { level: 9, name: 'Fruit Development', description: 'The peppers are growing.', artwork: 'fruit' },
  { level: 10, name: 'Ripening', description: 'The peppers are changing color and maturing.', artwork: 'fruit' },
  { level: 11, name: 'Ready to Harvest', description: 'The crop is ready to pick.', artwork: 'fruit' },
  { level: 12, name: 'Harvested', description: 'The crop has been picked and added to inventory.', artwork: 'harvested' },
];

export function getCropStage(plot: { cooldownHoursRemaining: number; totalHarvested: number; harvestCount?: number; chainCropReadyAt?: number }): CropStage {
  if (plot.chainCropReadyAt === 0) return CROP_STAGES[11];
  const onChain = plot.chainCropReadyAt !== undefined;
  if (plot.cooldownHoursRemaining <= (onChain ? 0 : READY_TOLERANCE_HOURS)) return CROP_STAGES[10];

  const elapsed = Math.max(0, HARVEST_COOLDOWN_HOURS - plot.cooldownHoursRemaining);
  const previousHarvest = !onChain && ((plot.harvestCount ?? 0) > 0 || plot.totalHarvested > 0);
  const restartDelay = previousHarvest ? HARVESTED_DISPLAY_HOURS : 0;
  if (elapsed < restartDelay) return CROP_STAGES[11];

  const growingHours = HARVEST_COOLDOWN_HOURS - restartDelay;
  const step = Math.min(9, Math.floor(10 * (elapsed - restartDelay) / growingHours));
  return CROP_STAGES[step];
}
