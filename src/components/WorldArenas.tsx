import { useEffect, useState } from 'react';
import { Marker, MercatorCoordinate, type Map as WorldMap } from 'maplibre-gl';
import type { FarmClient, FarmSnapshot } from '../game/farmWeb3';
import type { MapFilterMode } from '../game/worldMap';
import { StreetArenas } from './StreetScene';
import { stadiumSprite } from '../game/stadiumArt';
import { STADIUM_TEAMS } from '../game/stadiumTeams';
import { arenaBounds, type VillageArena } from '../game/village';

export function ArenaMarkers({ map, arenas, overview = false }: {
  map: WorldMap; arenas?: VillageArena[]; overview?: boolean;
}) {
  useEffect(() => {
    if (!arenas?.length) return;
    const markers = arenas.map(arena => {
      const element = document.createElement('div');
      element.className = 'farm-village-map-object farm-village-map-arena' + (overview ? ' farm-world-arena' : '');
      element.dataset.team = String(arena.team);
      const name = STADIUM_TEAMS[arena.team - 1]?.name || '';
      const image = document.createElement('img');
      image.alt = (name + ' stadyumu').trim();
      element.title = image.alt;
      void stadiumSprite(arena.team).then(src => { if (src) image.src = src; });
      element.append(image);
      const [west, south, east, north] = arenaBounds(arena);
      const a = MercatorCoordinate.fromLngLat([west, north]);
      const b = MercatorCoordinate.fromLngLat([east, south]);
      const marker = new Marker({ element, pitchAlignment: 'map', rotationAlignment: 'map' })
        .setLngLat([arena.lng, arena.lat]).addTo(map);
      return { marker, element, width: b.x - a.x, height: b.y - a.y };
    });
    const resize = () => {
      const pixels = 512 * 2 ** map.getZoom();
      for (const { element, width, height } of markers) {
        const isSymbol = width * pixels < 60;
        element.dataset.symbol = String(isSymbol);
        element.style.width = isSymbol ? '60px' : width * pixels + 'px';
        element.style.height = isSymbol ? '44px' : height * pixels + 'px';
      }
    };
    resize();
    map.on('zoom', resize);
    return () => {
      map.off('zoom', resize);
      markers.forEach(({ marker }) => marker.remove());
    };
  }, [map, arenas, overview]);
  return null;
}

// Fetch only purchased regions intersecting the camera, never the entire catalog.
export function WorldArenas({ map, client, snapshot, filter, walking, onSites }: {
  map: WorldMap; client: FarmClient; snapshot: FarmSnapshot; filter: MapFilterMode; walking: boolean; onSites: (sites: VillageArena[]) => void;
}) {
  const [arenas, setArenas] = useState<VillageArena[]>([]);
  useEffect(() => {
    let revision = 0;
    let visible = '';
    let previous: { lat: number; lng: number; zoom: number } | undefined;
    const refresh = () => {
      const center = map.getCenter();
      const zoom = map.getZoom();
      if (walking && previous && Math.abs(previous.zoom - zoom) < .2 && Math.abs(previous.lat-center.lat) + Math.abs(previous.lng-center.lng) < .0003) return;
      previous = { lat: center.lat, lng: center.lng, zoom };
      const box = map.getBounds();
      const ids: string[] = [];
      if (map.getZoom() >= 8) for (const region of snapshot.regions) {
        if (!region.owner) continue;
        const mine = region.owner.toLowerCase() === snapshot.account?.toLowerCase();
        if ((mine && filter === 'others') || (!mine && filter === 'mine')) continue;
        const bounds = client.catalog.get(region.id)?.bounds;
        if (!bounds) continue;
        const [[s, w], [n, e]] = bounds;
        if (s <= box.getNorth() && n >= box.getSouth() && e >= box.getWest() && w <= box.getEast()) ids.push(region.id);
      }
      const key = JSON.stringify(ids);
      if (visible === key) return;
      visible = key;
      const current = ++revision;
      void Promise.all(ids.map(id => client.readArenas(id, snapshot.blockNumber).catch(() => []))).then(rows => {
        if (current !== revision) return;
        const sites = rows.flat();
        setArenas(old => JSON.stringify(old) === JSON.stringify(sites) ? old : sites);
      });
    };
    refresh();
    map.on('moveend', refresh);
    return () => { ++revision; map.off('moveend', refresh); };
  }, [map, client, snapshot, filter, walking]);
  useEffect(() => { onSites(arenas); }, [arenas, onSites]);
  return walking ? <StreetArenas map={map} arenas={arenas} /> : <ArenaMarkers map={map} arenas={arenas} overview />;
}
