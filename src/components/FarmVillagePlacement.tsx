import { useEffect, useRef } from 'react';
import { Marker, MercatorCoordinate, type Map as WorldMap, type MapMouseEvent } from 'maplibre-gl';
import { RESIDENCES } from '../game/residences';
import { stadiumSprite } from '../game/stadiumArt';
import { getFruitBadge } from '../game/cropArt';
import type { VillageMapScene } from '../game/useFarmVillage';
import { arenaBounds, type VillagePoint } from '../game/village';

const TILE_SIZE = 512;

export function FarmVillagePlacement({ map, placement, isMapReady }: {
  map: WorldMap;
  placement: NonNullable<VillageMapScene['placement']>;
  isMapReady: (map: WorldMap) => boolean;
}) {
  const current = useRef(placement);
  current.current = placement;
  const sync = useRef<() => void>(undefined);
  const { kind, team, residence, variety } = placement;

  useEffect(() => {
    if (!isMapReady(map)) return;
    const markers = [false, true].map(selected => {
      const box = document.createElement('div');
      box.className = 'farm-village-map-object farm-village-placement';
      box.dataset.selected = String(selected);
      box.dataset.kind = kind;
      box.style.display = 'none';
      const shape = document.createElement('span');
      shape.className = 'farm-village-placement-shape';
      shape.setAttribute('aria-hidden', 'true');
      box.append(shape);
      if (kind === 'stadium') {
        const image = document.createElement('img');
        image.alt = '';
        void stadiumSprite(team).then(src => { if (src) image.src = src; });
        shape.append(image);
      } else {
        const sprite = document.createElement('span');
        sprite.className = 'farm-village-sprite';
        sprite.dataset.kind = kind;
        if (kind === 'home') {
          const image = document.createElement('img');
          image.alt = RESIDENCES[residence].name;
          image.src = RESIDENCES[residence].art;
          sprite.dataset.structure = String(residence);
          sprite.append(image);
        }
        if (kind === 'field' && variety) {
          const badge = getFruitBadge(variety);
          if (badge) {
            const image = document.createElement('img');
            image.alt = '';
            image.src = badge;
            sprite.append(image);
          }
        }
        shape.append(sprite);
      }
      const button = document.createElement('button');
      if (selected) {
        button.type = 'button';
        button.className = 'farm-village-place-here';
        button.textContent = variety ? 'Buraya ek' : 'Buraya kur';
        for (const name of ['pointerdown', 'mousedown', 'touchstart']) {
          button.addEventListener(name, event => event.stopPropagation());
        }
        button.addEventListener('click', event => {
          event.stopPropagation();
          current.current.confirm();
        });
        box.append(button);
      }
      const marker = new Marker({ element: box, pitchAlignment: 'map', rotationAlignment: 'map' })
        .setLngLat(map.getCenter()).addTo(map);
      return { box, marker, button, width: 0, height: 0 };
    });
    const [hover, selected] = markers;
    const resize = () => {
      const worldSize = TILE_SIZE * 2 ** map.getZoom();
      for (const entry of markers) {
        entry.box.style.width = `${entry.width * worldSize}px`;
        entry.box.style.setProperty('--cell-width', entry.box.style.width);
        entry.box.style.height = `${entry.height * worldSize}px`;
      }
    };
    const draw = (entry: typeof hover, point: VillagePoint, valid: boolean) => {
      if (Math.abs(point.lat) >= 85) {
        entry.box.style.display = 'none';
        return;
      }
      const [west, south, east, north] = kind === 'stadium' ? arenaBounds(point) : arenaBounds(point, 4, 4);
      const a = MercatorCoordinate.fromLngLat([west, north]);
      const b = MercatorCoordinate.fromLngLat([east, south]);
      entry.width = b.x - a.x;
      entry.height = b.y - a.y;
      entry.box.dataset.valid = String(valid);
      entry.box.style.display = '';
      entry.marker.setLngLat([point.lng, point.lat]);
      resize();
    };

    let pending: VillagePoint | undefined;
    let timer: number | undefined;
    const hideHover = () => {
      hover.box.style.display = 'none';
      if (current.current.draft) selected.box.style.display = '';
      pending = undefined;
      window.clearTimeout(timer);
      timer = undefined;
    };
    const updateSelected = () => {
      const { draft, ready, locate } = current.current;
      selected.button.disabled = !ready;
      if (draft) {
        draw(selected, draft, !ready || locate(draft).valid);
        if (hover.box.style.display !== 'none') selected.box.style.display = 'none';
      } else selected.box.style.display = 'none';
      if (!ready) hideHover();
    };
    sync.current = updateSelected;
    updateSelected();

    const follow = (event: MapMouseEvent) => {
      const input = event.originalEvent as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } };
      if (!current.current.ready || input.sourceCapabilities?.firesTouchEvents || map.isMoving()) return;
      pending = event.lngLat;
      if (timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        if (!pending) return;
        const target = current.current.locate(pending);
        map.getCanvas().style.cursor = target.valid ? 'crosshair' : 'not-allowed';
        const draft = current.current.draft;
        if (draft && Math.abs(draft.lng - target.point.lng) < 0.000003 && Math.abs(draft.lat - target.point.lat) < 0.000003) {
          hideHover();
        } else {
          draw(hover, target.point, target.valid);
          if (draft && hover.box.style.display !== 'none') selected.box.style.display = 'none';
        }
      }, kind === 'stadium' ? 35 : 12);
    };
    map.on('mousemove', follow);
    map.on('movestart', hideHover);
    map.on('zoom', resize);
    map.getCanvas().addEventListener('mouseleave', hideHover);
    return () => {
      hideHover();
      sync.current = undefined;
      map.off('mousemove', follow);
      map.off('movestart', hideHover);
      map.off('zoom', resize);
      map.getCanvas().removeEventListener('mouseleave', hideHover);
      map.getCanvas().style.cursor = '';
      markers.forEach(({ marker }) => marker.remove());
    };
  }, [map, kind, team, residence, variety, isMapReady]);

  useEffect(() => { sync.current?.(); }, [placement]);
  return null;
}
