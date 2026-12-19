import type { WorldHub } from './worldMap';
import { getFarmRegionArea, pointInFarmBounds, pointInFarmPolygon, type FarmPlacementPreview } from './farmFootprint';
import { openFarm, type AtlasEntry, type FarmProvince } from './farmWeb3';

export interface RegionSearchResult extends WorldHub {
  context: string;
  boundaryId?: string;
}

export type AddressLevel = 'country' | 'city' | 'district' | 'neighborhood' | 'street' | 'building';
export interface AddressOption {
  id: string;
  name: string;
  place?: RegionSearchResult;
}
export type AddressSelection = Partial<Record<AddressLevel, AddressOption>> & { country: AddressOption };

export const ADDRESS_LEVELS: AddressLevel[] = ['country', 'city', 'district', 'neighborhood', 'street', 'building'];
export const DEFAULT_ADDRESS: AddressSelection = { country: { id: 'TR', name: 'Türkiye' } };

const normalize = (value: string) => value.trim().toLocaleLowerCase('tr').normalize('NFD')
  .replace(/\p{Diacritic}/gu, '').replaceAll('ı', 'i');

function toPlace(entry: AtlasEntry, catalog: ReadonlyMap<string, AtlasEntry>): RegionSearchResult {
  const [lng, lat] = entry.center;
  return {
    id: entry.id, boundaryId: entry.id, name: entry.name, lng, lat, zoom: entry.parentId ? 8 : 4,
    context: entry.parentId ? catalog.get(entry.parentId)?.name ?? 'İl' : 'Ülke / bölge',
  };
}

function toParcel(entry: FarmProvince, anchor = { lng: entry.center[0], lat: entry.center[1] }): Extract<FarmPlacementPreview, { placement: 'region' }> {
  const region = { id: entry.id, polygons: entry.polygons };
  return {
    areaM2: getFarmRegionArea(region),
    location: { ...anchor, region },
    placement: 'region',
    selection: { anchor, regionLabel: entry.name },
  };
}

export async function searchRegions(query: string, signal: AbortSignal, country?: string, provinceOnly = false) {
  const farm = await openFarm();
  await farm.loadSaleCatalog();
  await farm.syncAtlas();
  signal.throwIfAborted();
  const term = normalize(query.split(',')[0]);
  const countryId = country === 'TR' ? 'N-TUR' : country;
  return Array.from(farm.catalog.values())
    .filter(entry => !provinceOnly || entry.parentId)
    .filter(entry => countryId === undefined || (entry.parentId ?? entry.id) === countryId)
    .filter(entry => normalize(`${entry.name} ${entry.aliases ?? ''} ${entry.id}`).includes(term))
    .sort((a, b) => Number(normalize(b.name) === term) - Number(normalize(a.name) === term) ||
      a.name.localeCompare(b.name, 'tr'))
    .slice(0, countryId === undefined ? 100 : undefined)
    .map(entry => toPlace(entry, farm.catalog));
}

export async function listAtlasCountries(signal: AbortSignal): Promise<AddressOption[]> {
  const farm = await openFarm();
  await farm.loadSaleCatalog();
  await farm.syncAtlas();
  signal.throwIfAborted();
  return Array.from(farm.catalog.values()).filter(entry => entry.parentId === null).map(entry => ({
    id: entry.id, name: entry.name, place: toPlace(entry, farm.catalog),
  }));
}

export async function loadRegionParcel(place: RegionSearchResult, signal: AbortSignal) {
  const farm = await openFarm();
  const region = await farm.loadProvince(place.boundaryId ?? place.id);
  signal.throwIfAborted();
  return region && toParcel(region);
}

export async function loadProvinceAt(anchor: { lat: number; lng: number }, signal: AbortSignal) {
  const farm = await openFarm();
  await farm.loadSaleCatalog();
  return findAtlasParcel(farm.catalog.values(), id => farm.loadProvince(id), anchor, signal);
}

export async function findAtlasParcel(
  catalog: Iterable<AtlasEntry>, load: (id: string) => Promise<FarmProvince | undefined>,
  anchor: { lat: number; lng: number }, signal: AbortSignal,
) {
  const candidates = Array.from(catalog)
    .filter(entry => pointInFarmBounds(anchor.lng, anchor.lat, entry.bounds))
    .sort((a, b) => Number(!!b.parentId) - Number(!!a.parentId));
  for (const candidate of candidates) {
    signal.throwIfAborted();
    const boundary = await load(candidate.id);
    signal.throwIfAborted();
    if (boundary?.polygons.some(polygon => pointInFarmPolygon(anchor.lng, anchor.lat, polygon))) {
      return toParcel(boundary, anchor);
    }
  }
}
