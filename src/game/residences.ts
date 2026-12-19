import mansion from '../assets/images/village/mansion.webp';
import tent from '../assets/images/village/tent.webp';
import bungalow from '../assets/images/village/bungalow.webp';
import chalet from '../assets/images/village/chalet.webp';
import waterfront from '../assets/images/village/waterfront.webp';
import castle from '../assets/images/village/castle.webp';
import farmhouse from '../assets/images/village/farmhouse.webp';
import cottage from '../assets/images/village/cottage.webp';
import villa from '../assets/images/village/villa.webp';
import apartment from '../assets/images/village/apartment.webp';
import tower from '../assets/images/village/tower.webp';
import plaza from '../assets/images/village/plaza.webp';
import hall from '../assets/images/village/hall.webp';
import { VILLAGE_KIND, type ResidenceKind, type VillageBuilding } from './village';

export const RESIDENCES = {
  [VILLAGE_KIND.home]: { name: 'Köy evi', art: cottage },
  [VILLAGE_KIND.villa]: { name: 'Villa', art: villa },
  [VILLAGE_KIND.apartment]: { name: 'Apartman', art: apartment },
  [VILLAGE_KIND.skyscraper]: { name: 'Gökdelen', art: tower },
  [VILLAGE_KIND.plaza]: { name: 'Plaza', art: plaza },
  [VILLAGE_KIND.mansion]: { name: 'Malikâne', art: mansion },
  [VILLAGE_KIND.tent]: { name: 'Çadır', art: tent },
  [VILLAGE_KIND.bungalow]: { name: 'Bungalov', art: bungalow },
  [VILLAGE_KIND.chalet]: { name: 'Dağ evi', art: chalet },
  [VILLAGE_KIND.waterfront]: { name: 'Yalı', art: waterfront },
  [VILLAGE_KIND.castle]: { name: 'Şato', art: castle },
  [VILLAGE_KIND.farmhouse]: { name: 'Çiftlik evi', art: farmhouse },
} satisfies Record<ResidenceKind, { name: string; art: string }>;

export const residenceChoices = Object.keys(RESIDENCES).map(Number) as ResidenceKind[];

export function buildingArt(kind: VillageBuilding['kind']) {
  if (kind === VILLAGE_KIND.hall) return { name: 'Köy merkezi', art: hall };
  if (kind !== VILLAGE_KIND.field && kind !== VILLAGE_KIND.stadium) return RESIDENCES[kind];
}
