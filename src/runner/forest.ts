import { pointInFarmPolygon, type FarmPolygon } from '../game/farmFootprint';
import { walkDelta } from '../game/walking';
import type { Streets } from '../game/streets';
import type { VillagePoint } from '../game/village';

export type Plant = 'kapok' | 'palm' | 'banana' | 'fern' | 'flower';
export type Grove = Record<Plant, number[]>;

// Index in metres relative to a fixed local origin. Sliding the visible window
// or taking a U-turn must not re-roll the position/size of an existing tree.
function hash(x: number, y: number, salt: number) {
  let v = Math.imul(x, 0x1f1f1f1f) ^ Math.imul(y, 0x4adcd421) ^ salt;
  v = Math.imul(v ^ (v >>> 16), 0x7feb352d);
  v = Math.imul(v ^ (v >>> 15), 0x846ca68b);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
}

export function grove(origin: VillagePoint, position: VillagePoint, bearing: number, streets: Streets,
  water: FarmPolygon[], wide: boolean): Grove {
  const plants: Grove = { kapok: [], palm: [], banana: [], fern: [], flower: [] };
  const { east: cx, north } = walkDelta(origin, position);
  const cy = -north;
  const fx = Math.sin(bearing), fy = -Math.cos(bearing);
  const roads = streets.nearbyRoads(position, 115).map(([a, b]) => {
    const p = walkDelta(origin, a), q = walkDelta(origin, b);
    const x = p.east, y = -p.north, dx = q.east-x, dy = -q.north-y;
    return { x,y,dx,dy, inverse: 1/(dx*dx+dy*dy || 1),
      left: Math.min(x,q.east)-7, right:Math.max(x,q.east)+7,
      top:Math.min(y,-q.north)-7, bottom:Math.max(y,-q.north)+7 };
  });
  const lngScale = 111195*Math.cos(origin.lat*Math.PI/180);
  // Filter whole water features before testing any of their individual edges.
  const shore = water.flatMap(polygon => {
    let west=Infinity, east=-Infinity, south=Infinity, north=-Infinity;
    for (const [lng,lat] of polygon[0] ?? []) {
      west=Math.min(west,lng);
      east=Math.max(east,lng);
      south=Math.min(south,lat);
      north=Math.max(north,lat);
    }
    if (west>position.lng+110/lngScale || east<position.lng-110/lngScale ||
        south>position.lat+.001 || north<position.lat-.001) return [];
    return [{west,east,south,north,polygon}];
  });
  const clear = (x: number, y: number, radius: number) => {
    for (const r of roads) {
      if (x<r.left || x>r.right || y<r.top || y>r.bottom) continue;
      const t = Math.max(0,Math.min(1, ((x-r.x)*r.dx+(y-r.y)*r.dy)*r.inverse));
      if ((x-r.x-t*r.dx)**2+(y-r.y-t*r.dy)**2 < radius*radius) return false;
    }
    const lng=origin.lng+x/lngScale, lat=origin.lat-y/111195;
    for (const area of shore) {
      if (lng<area.west || lng>area.east || lat<area.south || lat>area.north) continue;
      if (pointInFarmPolygon(lng,lat,area.polygon)) return false;
    }
    return true;
  };

  // Overlapping storeys, with dense ground detail limited to the near field.
  function scatter(step: number, reach: number, salt: number) {
    for (let i=Math.floor((cx-reach)/step); i<=(cx+reach)/step; i++) {
      for (let j=Math.floor((cy-reach)/step); j<=(cy+reach)/step; j++) {
        const x = (i+.12+.76*hash(i,j,salt))*step;
        const y = (j+.12+.76*hash(i,j,salt+1))*step;
        const dx=x-cx, dy=y-cy;
        const ahead = dx*fx+dy*fy;
        if (ahead < -18 || dx*dx+dy*dy > reach*reach) continue;
        if (Math.abs(dx*fy-dy*fx) > 23 + Math.max(0,ahead)*(wide ? 1.55 : .84)) continue;
        const kind = hash(i,j,salt+2), size = hash(i,j,salt+3);
        let plant: Plant, scale: number, clearance: number;
        if (salt===10) {
          plant = kind<.32 ? 'palm' : 'kapok';
          scale = .67+size*.71;
          clearance = 5.4;
        } else if (salt===20) {
          plant = kind<.35 ? 'palm' : 'banana';
          scale = plant==='palm' ? .54+size*.33 : .74+size*.73;
          clearance = 4.8;
        } else {
          plant = kind<.21 ? 'flower' : 'fern';
          scale = .58+size*.8;
          clearance = 4.25;
        }
        if (!clear(x,y,clearance)) continue;
        const angle = hash(i,j,salt+4)*Math.PI*2;
        plants[plant].push(x,y,scale,reach,Math.cos(angle),Math.sin(angle),hash(i,j,salt+5));
      }
    }
  }
  scatter(7.2,106,10);
  scatter(4.4,56,20);
  scatter(2.4,32,30);
  return plants;
}
