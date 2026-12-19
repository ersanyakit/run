import type { FeatureCollection, Polygon } from 'geojson';
import { STADIUM_TEAMS } from './stadiumTeams';
import { arenaBounds, type VillageArena } from './village';

// Construct the stadium once from the on-chain bounds. No player, camera or screen coordinates.
export function arenaGeometry(arenas: VillageArena[]) {
  const data: FeatureCollection<Polygon> = { type: 'FeatureCollection', features: [] };
  for (const arena of arenas) {
    const [west, south, east, north] = arenaBounds(arena);
    const team = STADIUM_TEAMS[arena.team - 1];
    const main = team?.primary ?? '#b84230';
    const accent = team?.secondary ?? '#fbc447';
    const slab = (x: number, y: number, width: number, depth: number, base: number, height: number, color: string) => {
      const point = (u: number,v: number) => [west + (east - west) * (x + u) / 150, south + (north - south) * (y + v) / 112];
      data.features.push({
        type: 'Feature', properties: { color, base, height, foundation: width === 150 && depth === 112 },
        geometry: { type: 'Polygon', coordinates: [[point(0,0), point(width,0), point(width,depth), point(0,depth), point(0,0)]] },
      });
    };
    slab(0,0,150,112,0,.55,'#dadbd0');
    for (const x of [-4,150]) slab(x,-4,4,120,0,.12,'#bdb7a2');
    for (const y of [-4,112]) slab(0,y,150,4,0,.12,'#bdb7a2');
    for (let i = 0; i < 10; i++) slab(22.5 + i * 10.5,22,10.5,68,.55,.7,i % 2 ? '#52ab63' : '#438f4b');
    for (const x of [22.5,74.8,127.1]) slab(x,22,.4,68,.7,.77,'#ffffff');
    for (const y of [22,89.6]) slab(22.5,y,105,.4,.7,.77,'#ffffff');
    for (const x of [22.5,111]) {
      for (const y of [36,75.6]) slab(x,y,16.5,.4,.7,.77,'#ffffff');
      slab(x === 111 ? x : x+16.1,36,.4,40,.7,.77,'#ffffff');
    }
    for (let i=0; i<5; i++) {
      const offset=2 + i*3.5;
      const h=19 - i*3.4;
      const color = i%2 ? accent : main;
      for (const x of [offset,150-offset-3.5]) slab(x,offset,3.5,112-2*offset,0,h,color);
      for (const y of [offset,112-offset-3.5]) slab(offset+3.5,y,143-2*offset,3.5,0,h,color);
    }
    for (const y of [1,100]) slab(1,y,148,11,19,20.4,'#fff6df');
    for (const x of [1,138]) slab(x,12,11,88,19,20.4,'#dde7ef');
    for (const x of [1,147]) {
      for (let y=3;y<110;y+=7) slab(x,y,2,1.3,0,19,'#cfdfec');
      for (const y of [2,107]) {
        slab(x,y,1,1,0,27,'#64738b');
        slab(x-1,y,3,1,26,28,'#fff5bc');
      }
    }
    for (const y of [1,109]) {
      for (let x=4;x<148;x+=7) slab(x,y,1.4,2,0,19,'#f0e9d9');
      slab(63,y,24,2,0,7,'#263952');
      slab(60,y,30,2,7,10,accent);
    }
  }
  return data;
}
