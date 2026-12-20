import { useEffect } from 'react';
import type { Map as WorldMap } from 'maplibre-gl';
import { walkStep } from '../game/walking';
import { pointAlong, type Course } from './course';

// Keep the three race lanes on a continuous deck even where the vector tiles
// split a bridge into two roads or leave the tram tracks over open water.
export function BridgeDeck({ map, course }: { map: WorldMap; course: Course }) {
  useEffect(() => {
    const { point, heading } = pointAlong(course, 0);
    const xy = (m: number, side: number) => {
      const p = walkStep(point, Math.sin(heading), Math.cos(heading), m);
      const v = walkStep(p, Math.cos(heading), -Math.sin(heading), side);
      return [v.lng, v.lat];
    };
    const shapes: GeoJSON.Feature<GeoJSON.Polygon>[] = [];
    const panel = (a: number, b: number, l: number, r: number, color: string, height = 0, base = 0) => {
      const ring = [xy(a,l),xy(a,r),xy(b,r),xy(b,l),xy(a,l)];
      shapes.push({ type: 'Feature', properties: { color, height, base }, geometry: { type: 'Polygon', coordinates: [ring] } });
    };
    const trim = course.key === 'temmuz' ? '#ff5753' : course.key === 'galata' ? '#ffcc70' : '#fff2ca';
    panel(-35,510,-4,4,course.key === 'temmuz' ? '#324873' : '#357e84');
    for (const side of [-1,1]) {
      panel(-35,510,side*3.1-.065,side*3.1+.065,trim);
      panel(-35,510,side*3.7-.09,side*3.7+.09,trim,.94,.81);
      panel(-35,510,side*3.7-.12,side*3.7+.12,'#233e55',.26);
      for (let m=-30;m<500;m+=5) {
        panel(m,m+.16,side*3.7-.085,side*3.7+.085,'#163d5a',1);
        panel(m,m+2,side*.5-.035,side*.5+.035,'#ffeeb6');
        if (course.key !== 'galata' && m%20===0) panel(m,m+.27,side*3.7-.13,side*3.7+.13,trim,55);
      }
    }
    for (let i=0;i<12;i++) for (let j=0;j<3;j++) {
      panel(400+j*.5,400+(j+1)*.5,-3+i*.5,-2.5+i*.5,(i+j)%2 ? '#fff8df' : '#192636');
    }
    map.addSource('bridge-deck', { type:'geojson', maxzoom:20, tolerance:0, data:{ type:'FeatureCollection', features:shapes } });
    map.addLayer({ id:'duel-track', source:'bridge-deck', type:'fill', filter:['==',['get','height'],0],
      paint:{ 'fill-color':['get','color'] } });
    map.addLayer({ id:'duel-rail', source:'bridge-deck', type:'fill-extrusion', filter:['>',['get','height'],0],
      paint:{ 'fill-extrusion-color':['get','color'], 'fill-extrusion-height':['get','height'], 'fill-extrusion-base':['get','base'] } });
    return () => {
      if (!map.getStyle()) return;
      for (const id of ['duel-rail','duel-track']) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource('bridge-deck')) map.removeSource('bridge-deck');
    };
  }, [map,course]);
  return null;
}
