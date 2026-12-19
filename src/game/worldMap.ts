import { getFarmPolygon, getFarmPolygons, pointInFarmPolygon, type FarmRegion } from './farmFootprint';
import { FarmPlot, LandTierId, LAND_TIERS, getPlotAreaM2 } from './economy';
import { isDaylightAt } from './daylight';

export { GEO_CELL_LAT_STEP, GEO_CELL_LNG_STEP, snapToGeoCell } from './geo';
export type { GeoCell } from './geo';

export interface OtherPlayerFarm {
  id: string;
  ownerAddress: string;
  ownerTag: string;
  tokenId: number;
  tierId: LandTierId;
  level: number;
  stakedPepper: number;
  totalHarvested: number;
  fertilized: boolean;
  lat: number;
  lng: number;
  cellId: string;
  regionName: string;
  region?: FarmRegion;
  areaM2?: number;
}

export interface WorldHub {
  id: string;
  name: string;
  lat: number;
  lng: number;
  zoom: number;
}

const TOKYO_HUB = { id: 'tokyo', name: 'Tokyo', country: 'Japonya', lat: 35.6595, lng: 139.7004, zoom: 16 };

export type MapFilterMode = 'all' | 'mine' | 'others';

export const WORLD_HUBS: WorldHub[] = [
  { id: 'kadikoy', name: 'İstanbul · Kadıköy', lat: 40.9906, lng: 29.0294, zoom: 16 },
  { id: 'besiktas', name: 'İstanbul · Beşiktaş', lat: 41.0422, lng: 29.0067, zoom: 16 },
  { id: 'barcelona', name: 'Barselona', lat: 41.3809, lng: 2.1228, zoom: 16 },
  { id: 'madrid', name: 'Madrid', lat: 40.453, lng: -3.6883, zoom: 16 },
  { id: 'london', name: 'Londra', lat: 51.5014, lng: -0.1419, zoom: 16 },
  TOKYO_HUB,
];

const DAYLIGHT_HUBS = [
  TOKYO_HUB,
  { id: 'new-york', name: 'New York', country: 'ABD', lat: 40.7678, lng: -73.9718, zoom: 16 },
  { id: 'los-angeles', name: 'Los Angeles', country: 'ABD', lat: 34.0522, lng: -118.2437, zoom: 16 },
  { id: 'sao-paulo', name: 'São Paulo', country: 'Brezilya', lat: -23.5505, lng: -46.6333, zoom: 16 },
  { id: 'dubai', name: 'Dubai', country: 'BAE', lat: 25.1972, lng: 55.2744, zoom: 16 },
] satisfies (WorldHub & { country: string })[];

export function getDaylightHub(now = new Date()): (WorldHub & { country: string }) | undefined {
  return DAYLIGHT_HUBS.find(({ lat, lng }) => isDaylightAt(lat, lng, now));
}

export const OTHER_PLAYERS_FARMS: readonly OtherPlayerFarm[] = [];

export function getOtherFarmPolygon(farm: OtherPlayerFarm) {
  return getFarmPolygon(farm, LAND_TIERS[farm.tierId].areaM2);
}

export function getFarmAtPoint(lat: number, lng: number, plots: (FarmPlot | null)[], otherFarms = OTHER_PLAYERS_FARMS) {
  const plot = plots.find(plot => plot?.geo && getFarmPolygons(plot.geo, getPlotAreaM2(plot))
    .some(polygon => pointInFarmPolygon(lng, lat, polygon)));
  if (plot) return { plot };
  const rival = otherFarms.find(farm => getFarmPolygons(farm, farm.areaM2 ?? LAND_TIERS[farm.tierId].areaM2)
    .some(polygon => pointInFarmPolygon(lng, lat, polygon)));
  return { rival };
}

export function findFirstEmptySlot(plots: (FarmPlot | null)[]): number {
  const empty = plots.indexOf(null);
  return empty === -1 ? plots.length : empty;
}

export function getTierBorderColor(tierId: LandTierId): string {
  return LAND_TIERS[tierId].accentHex;
}
