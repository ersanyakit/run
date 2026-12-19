import { AbiCoder, concat, encodeBytes32String, keccak256, ZeroHash } from 'ethers';
import { gzipSync, strToU8 } from 'fflate';
import type { FarmBounds, FarmPolygon } from './farmFootprint.ts';

export const LOCAL_FARMS = [
  '0xC976c932092ECcD8f328FfD85066C0c05ED54044',
  '0x5FC8d32690cc91D4c39d9d3abcBD16989F875707',
];

export interface AtlasEntry {
  id: string;
  parentId: string | null;
  name: string;
  aliases?: string;
  center: [number, number];
  bounds: FarmBounds;
}

export interface CatalogRegion extends AtlasEntry {
  polygons: FarmPolygon[];
  areaM2: number;
}

export interface RegionPayload {
  id: string;
  parentId: string;
  name: string;
  coordinates: number[];
  areaM2: number;
  geometry: Uint8Array;
  proof: string[];
}

export function encodeRegion(entry: CatalogRegion): RegionPayload {
  const [[south, west], [north, east]] = entry.bounds;
  const coordinates = [...entry.center, west, south, east, north].map(value => Math.round(value * 1e6));
  const geometry = gzipSync(strToU8(JSON.stringify(entry.polygons)), { level: 6, mtime: 0 });
  if (geometry.length > 95_000 || !Number.isSafeInteger(entry.areaM2) || entry.areaM2 <= 0) {
    throw new Error(`Geçersiz bölge sınırı · ${entry.id} (${geometry.length} bayt)`);
  }
  return {
    id: encodeBytes32String(entry.id),
    parentId: entry.parentId ? encodeBytes32String(entry.parentId) : ZeroHash,
    name: entry.name,
    coordinates,
    areaM2: entry.areaM2,
    geometry,
    proof: [],
  };
}

export function regionLeaf(payload: RegionPayload) {
  const { id, parentId, name, coordinates, areaM2, geometry } = payload;
  return keccak256(keccak256(AbiCoder.defaultAbiCoder().encode(
    ['bytes32', 'bytes32', 'string', 'int32[6]', 'uint64', 'bytes32'],
    [id, parentId, name, coordinates, areaM2, keccak256(geometry)],
  )));
}

export function buildCatalogProofs(entries: CatalogRegion[]) {
  if (!entries.length) throw new Error('Satış kataloğu boş.');
  const payloads = new Map<string, RegionPayload>();
  const leaves: string[] = [];
  for (const entry of entries) {
    const payload = encodeRegion(entry);
    payloads.set(entry.id, payload);
    leaves.push(regionLeaf(payload));
  }

  const levels = [leaves];
  while (levels[levels.length - 1].length > 1) {
    const current = levels[levels.length - 1];
    const next: string[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const a = current[i];
      const b = current[i + 1];
      next.push(b ? keccak256(concat(a < b ? [a, b] : [b, a])) : a);
    }
    levels.push(next);
  }
  entries.forEach((entry, index) => {
    const payload = payloads.get(entry.id)!;
    for (const level of levels.slice(0, -1)) {
      const sibling = level[index ^ 1];
      if (sibling) payload.proof.push(sibling);
      index = Math.floor(index / 2);
    }
  });
  return { root: levels[levels.length - 1][0], payloads };
}
