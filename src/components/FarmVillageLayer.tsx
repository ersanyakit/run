import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString, Polygon } from 'geojson';
import { samplePortrait } from '../game/villagerPortraits';
import { villageMeadow } from '../game/villageMeadow';
import { getFruitBadge } from '../game/cropArt';
import { PEPPERS } from '../game/peppers';
import { buildingArt } from '../game/residences';
import { stadiumSprite } from '../game/stadiumArt';
import { STADIUM_TEAMS } from '../game/stadiumTeams';
import type { VillageMapScene } from '../game/useFarmVillage';
import { ArenaMarkers } from './WorldArenas';
import { FarmVillagePlacement } from './FarmVillagePlacement';
import {
  arenaAt, arenaBounds, villageBuildingCells, villageCellAt, villageCellCenter, villageCoordinate, villageDistance, villageWorkerPosition,
  VILLAGE_KIND, VILLAGE_WIDTH,
} from '../game/village';

const SOURCE = 'farm-village-grid';
const GROUND = 'farm-village-ground';
const TARGETS = 'farm-village-targets';
const LINES = 'farm-village-grid-lines';
const ROUTE = 'farm-village-worker-route';
const ARENAS = 'farm-village-arenas';
const MEADOW = 'farm-village-meadow';
const PERIMETER = 'farm-village-perimeter';
const LAYERS = [ROUTE, LINES, ARENAS, TARGETS, PERIMETER, GROUND, MEADOW];


type VillageData = FeatureCollection<LineString | Polygon, { type: 'ground' | 'target' | 'grid' | 'route' | 'arena'; wide?: boolean }>;

export function FarmVillageLayer({ map, scene, revision, isMapReady }: {
  map: maplibregl.Map;
  scene: VillageMapScene;
  revision: number;
  isMapReady: (map: maplibregl.Map) => boolean;
}) {
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const { site, state, worker, now, readyCells } = scene;
  const { lat, lng } = site;
  const targets = scene.targets.join(',');
  const mode = scene.mode;
  const selectedRoute = scene.workerMoving && worker !== null ? state?.workers[worker] : undefined;

  useEffect(() => {
    if (!isMapReady(map)) return;
    const source = map.getSource<maplibregl.GeoJSONSource>(SOURCE);
    if (source) return;
    map.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const installedSource = map.getSource(SOURCE);
    if (!map.hasImage(MEADOW)) map.addImage(MEADOW, villageMeadow());
    if (map.getLayer('water-shore-glow')) {
      map.addLayer({
        id: MEADOW, type: 'background', minzoom: 15,
        paint: { 'background-pattern': MEADOW, 'background-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 17, .82] },
      }, 'water-shore-glow');
    }
    map.addLayer({
      id: ARENAS, source: SOURCE, type: 'fill', filter: ['==', ['get', 'type'], 'arena'],
      paint: { 'fill-color': '#ddb66f', 'fill-opacity': 0.34, 'fill-outline-color': '#ffdea0' },
    });
    map.addLayer({
      id: GROUND, source: SOURCE, type: 'fill', filter: ['==', ['get', 'type'], 'ground'],
      paint: { 'fill-pattern': MEADOW, 'fill-opacity': 0.96 },
    });
    map.addLayer({
      id: PERIMETER, source: SOURCE, type: 'line', filter: ['==', ['get', 'type'], 'ground'],
      paint: { 'line-color': '#eed29a', 'line-width': 3, 'line-dasharray': [4, .6], 'line-opacity': .94 },
    });
    map.addLayer({
      id: TARGETS, source: SOURCE, type: 'fill', filter: ['==', ['get', 'type'], 'target'],
      paint: {
        'fill-color': '#daca73',
        'fill-opacity': ['case', ['==', ['get', 'wide'], true], 0.18, 0.52],
        'fill-outline-color': '#fae798',
      },
    });
    map.addLayer({
      id: LINES, source: SOURCE, type: 'line', filter: ['==', ['get', 'type'], 'grid'],
      paint: { 'line-color': '#fff2bc', 'line-opacity': 0.38, 'line-width': 1 },
    });
    map.addLayer({
      id: ROUTE, source: SOURCE, type: 'line', filter: ['==', ['get', 'type'], 'route'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffe392', 'line-width': 3, 'line-opacity': 0.84, 'line-dasharray': [1, 1.6] },
    });
    return () => {
      if (!isMapReady(map) || map.getSource(SOURCE) !== installedSource) return;
      for (const layer of LAYERS) if (map.getLayer(layer)) map.removeLayer(layer);
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    };
  }, [map, revision, isMapReady]);

  useEffect(() => {
    const source = isMapReady(map) && map.getSource<maplibregl.GeoJSONSource>(SOURCE);
    if (!source) return;
    const min = -0.5;
    const max = VILLAGE_WIDTH - 0.5;
    const point = (x: number, y: number) => villageCoordinate({ lat, lng }, x, y);
    const rectangle = (l: number, t: number, r: number, b: number) =>
      [point(l, t), point(r, t), point(r, b), point(l, b), point(l, t)];
    const features: VillageData['features'] = [{
      type: 'Feature', properties: { type: 'ground' },
      geometry: { type: 'Polygon', coordinates: [rectangle(min, min, max, max)] },
    }];
    for (let index = 1; index < VILLAGE_WIDTH; index++) {
      const cell = index - 0.5;
      const line = (coordinates: [number, number][]): Feature<LineString, { type: 'grid' }> =>
        ({ type: 'Feature', properties: { type: 'grid' }, geometry: { type: 'LineString', coordinates } });
      features.push(line([point(cell, min), point(cell, max)]), line([point(min, cell), point(max, cell)]));
    }
    for (const cell of sceneRef.current.targets) {
      const x = cell % VILLAGE_WIDTH;
      const y = Math.floor(cell / VILLAGE_WIDTH);
      const building = mode === 'remove' && state?.buildings.find(item => item.cell === cell);
      const end = building && building.kind === VILLAGE_KIND.stadium ? 1.47 : 0.47;
      features.push({
        type: 'Feature', properties: { type: 'target', wide: sceneRef.current.targets.length > 16 },
        geometry: { type: 'Polygon', coordinates: [rectangle(x - 0.47, y - 0.47, x + end, y + end)] },
      });
    }
    const arenaOutlines = mode === 'remove' ? state?.arenas : undefined;
    for (const arena of arenaOutlines ?? []) {
      const [west, south, east, north] = arenaBounds(arena);
      features.push({ type: 'Feature', properties: { type: 'arena' },
        geometry: { type: 'Polygon', coordinates: [[[west, north], [east, north], [east, south], [west, south], [west, north]]] } });
    }
    if (selectedRoute) {
      const steps = selectedRoute.path?.length
        ? selectedRoute.path : [selectedRoute.from, selectedRoute.via, selectedRoute.to];
      features.push({
        type: 'Feature', properties: { type: 'route' },
        geometry: { type: 'LineString', coordinates: steps.map(cell => villageCellCenter({ lat, lng }, cell)) },
      });
    }
    source.setData({ type: 'FeatureCollection', features });
  }, [map, lat, lng, targets, selectedRoute, revision, mode, state?.buildings, state?.arenas, isMapReady]);

  useEffect(() => {
    const canvas = map.getCanvas();
    const showCursor = (event: maplibregl.MapMouseEvent) => {
      const { site, state, mode, targets, placement } = sceneRef.current;
      if (placement?.ready || (mode === 'remove' && arenaAt(event.lngLat, state?.arenas))) {
        canvas.style.cursor = placement?.ready ? 'crosshair' : 'pointer';
        return;
      }
      const cell = villageCellAt(site, event.lngLat);
      const target = cell !== undefined && (mode === 'remove'
        ? state?.buildings.some(building => targets.includes(building.cell) && villageBuildingCells(building).includes(cell))
        : targets.includes(cell));
      canvas.style.cursor = cell === undefined ? '' : !state?.established || target ? 'pointer' : mode === 'move' ? 'crosshair' : '';
    };
    map.on('mousemove', showCursor);
    return () => {
      map.off('mousemove', showCursor);
      canvas.style.cursor = '';
    };
  }, [map]);

  useEffect(() => {
    if (!state?.established || !isMapReady(map)) return;
    const origin = { lat, lng };
    const timers: number[] = [];
    const structures: HTMLSpanElement[] = [];
    const buildings = state.buildings.map(building => {
      const element = document.createElement('div');
      element.className = 'farm-village-map-object';
      const sprite = document.createElement('span');
      const stadium = building.kind === VILLAGE_KIND.stadium;
      const team = building.stadiumTeam ? STADIUM_TEAMS[building.stadiumTeam - 1] : undefined;
      const kind = stadium ? 'stadium' : building.kind === VILLAGE_KIND.field ? 'field' : building.kind === VILLAGE_KIND.hall ? 'hall' : 'home';
      const art = buildingArt(building.kind);
      const name = art?.name ?? { field: 'Tarla', hall: 'Köy merkezi', home: 'Ev', stadium: team ? `${team.name} stadyumu` : 'Stadyum' }[kind];
      sprite.className = 'farm-village-sprite';
      sprite.dataset.kind = kind;
      if (building.readyAt) sprite.dataset.ready = String(readyCells.split(',').includes(String(building.cell)));
      const paint = () => {
        const time = now();
        const next = building.constructionReadyAt > time ? building.constructionReadyAt
          : building.plantedAt > time ? building.plantedAt : undefined;
        sprite.dataset.phase = next ? (building.constructionReadyAt > time ? 'construction' : 'planting') : 'placed';
        if (next) {
          element.title = `${name} · ${sprite.dataset.phase === 'construction' ? 'İnşa emri' : 'Ekim emri'}`;
          timers.push(window.setTimeout(paint, Math.ceil((next - time) * 1000)));
        } else if (building.readyAt) {
          element.title = `${name} · ${PEPPERS[building.variety].name}`;
        } else {
          element.title = name;
        }
      };
      if (building.readyAt) {
        const pepper = document.createElement('img');
        const badge = getFruitBadge(building.variety);
        if (badge) pepper.src = badge;
        pepper.alt = '';
        sprite.append(pepper);
      }
      if (art) {
        const image = document.createElement('img');
        image.alt = art.name;
        image.src = art.art;
        sprite.dataset.structure = String(building.kind);
        sprite.append(image);
        structures.push(sprite);
      }
      if (stadium) {
        const image = document.createElement('img');
        image.alt = name;
        structures.push(sprite);
        sprite.dataset.team = String(building.stadiumTeam ?? 0);
        void stadiumSprite(building.stadiumTeam).then(src => { if (src) image.src = src; });
        sprite.append(image);
      }
      paint();
      element.append(sprite);
      const center = stadium ? villageCoordinate(origin, building.cell % VILLAGE_WIDTH + 0.5,
        Math.floor(building.cell / VILLAGE_WIDTH) + 0.5) : villageCellCenter(origin, building.cell);
      return new maplibregl.Marker({ element }).setLngLat(center).addTo(map);
    });
    const resizeStructures = () => {
      const a = map.project(villageCoordinate(origin, 6, 6));
      const b = map.project(villageCoordinate(origin, 7, 6));
      const width = Math.hypot(b.x - a.x, b.y - a.y);
      structures.forEach(sprite => sprite.style.setProperty('--cell-width', `${width}px`));
    };
    if (structures.length) {
      resizeStructures();
      map.on('zoom', resizeStructures);
    }
    return () => {
      if (structures.length) map.off('zoom', resizeStructures);
      timers.forEach(timer => window.clearTimeout(timer));
      buildings.forEach(marker => marker.remove());
    };
  }, [lat, lng, map, state, now, readyCells, isMapReady]);

  const workerButtons = useRef<HTMLButtonElement[]>([]);
  const workerMarkers = useRef<maplibregl.Marker[]>([]);
  const workerCount = state?.established ? state.workers.length : 0;
  useEffect(() => {
    if (!isMapReady(map)) return;
    const origin = { lat, lng };
    let active = true;
    const canvases: HTMLCanvasElement[] = [];
    workerMarkers.current = Array.from({ length: workerCount }, (_, index) => {
      const element = document.createElement('div');
      element.className = 'farm-village-map-unit';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'farm-village-unit';
      button.dataset.unit = String(index);
      button.setAttribute('aria-label', `Haritada Köylü ${index + 1}`);
      button.title = `Köylü ${index + 1}`;
      const sprite = document.createElement('canvas');
      sprite.className = 'farm-village-person';
      sprite.setAttribute('aria-hidden', 'true');
      const badge = document.createElement('span');
      badge.textContent = String(index + 1);
      badge.setAttribute('aria-hidden', 'true');
      button.append(sprite, badge);
      canvases.push(sprite);
      button.addEventListener('click', event => {
        event.stopPropagation();
        sceneRef.current.onWorker(index);
      });
      element.append(button);
      workerButtons.current[index] = button;
      return new maplibregl.Marker({ element }).setLngLat([origin.lng, origin.lat]).addTo(map);
    });
    const resizePeople = () => {
      const a = map.project(villageCoordinate(origin, 6, 6));
      const b = map.project(villageCoordinate(origin, 7, 6));
      const size = Math.min(94, Math.max(44, 35 + .55 * Math.hypot(b.x - a.x, b.y - a.y)));
      for (const canvas of canvases) canvas.style.setProperty('--person-height', size + 'px');
    };
    resizePeople();
    map.on('zoom', resizePeople);
    const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lastPositions: [number, number][] = [];
    const headings = canvases.map((_, i) => Math.PI + (i % 2 ? .38 : -.38));
    const moving = canvases.map(() => false);
    const fields = canvases.map(() => false);
    let villagers: Awaited<ReturnType<typeof import('../game/explorerModel').createVillagers>> | undefined;
    let timer = 0;
    let last = performance.now();
    let frame = 0;
    const render = () => {
      const { state, now } = sceneRef.current;
      if (!active || !state?.established) return;
      const time = now();
      const tick = performance.now();
      const animate = motion && !document.hidden;
      state.workers.forEach((unit, index) => {
        const button = workerButtons.current[index];
        const marker = workerMarkers.current[index];
        if (!button || !marker) return;
        moving[index] = animate && time >= unit.startedAt && time < unit.arrivesAt;
        const position = villageWorkerPosition(origin, unit, time);
        const previous = lastPositions[index];
        if (position[0] !== previous?.[0] || position[1] !== previous?.[1]) {
          marker.setLngLat(position);
          lastPositions[index] = position;
        }
        if (moving[index]) {
          const next = villageWorkerPosition(origin, unit, time + .025);
          const a = map.project(position), b = map.project(next);
          headings[index] = Math.atan2(b.x - a.x, a.y - b.y);
        } else {
          const field = state.buildings.find(item => item.kind === VILLAGE_KIND.field && villageDistance(item.cell, unit.to) === 1);
          fields[index] = !!field;
          const arrived = unit.from !== unit.to && unit.arrivesAt > unit.startedAt;
          if (arrived && (time - unit.arrivesAt < 2.5 || !field)) {
            const a = map.project(villageWorkerPosition(origin, unit, unit.arrivesAt - .1));
            const b = map.project(position);
            headings[index] = Math.atan2(b.x - a.x, a.y - b.y);
          } else if (field) {
            const a = map.project(position), b = map.project(villageCellCenter(origin, field.cell));
            headings[index] = Math.atan2(b.x - a.x, a.y - b.y);
          } else {
            headings[index] = Math.PI + (index % 2 ? .88 : -.49) - map.getBearing() * Math.PI / 180;
          }
        }
        if (button.dataset.moving !== String(moving[index])) button.dataset.moving = String(moving[index]);
      });
      if (villagers && (!last || (animate && tick - last >= 30))) {
        villagers.draw(last ? Math.min((tick - last) / 1000, .16) : .12, headings, moving, animate ? sceneRef.current.worker : null, fields);
        last = tick;
      }
      if (moving.some(Boolean)) frame = requestAnimationFrame(render);
      else timer = window.setTimeout(render, animate ? 48 : 250);
    };
    if (workerCount) {
      render();
      void import('../game/explorerModel').then(module => active ? module.createVillagers(canvases) : undefined)
        .then(result => {
          if (!active) return result?.dispose();
          villagers = result;
          if (result) {
            result.draw(.1, canvases.map(() => Math.PI), canvases.map(() => false));
            canvases.forEach(samplePortrait);
          }
          last = 0;
        }).catch(() => {
          if (active) workerButtons.current.forEach(button => { button.dataset.fallback = 'true'; });
        });
    }
    return () => {
      active = false;
      map.off('zoom', resizePeople);
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      villagers?.dispose();
      workerMarkers.current.forEach(marker => marker.remove());
      workerMarkers.current = [];
      workerButtons.current = [];
    };
  }, [lat, lng, map, workerCount, isMapReady, revision]);

  useEffect(() => {
    workerButtons.current.forEach((button, index) => button.setAttribute('aria-pressed', String(worker === index)));
  }, [worker, state]);

  return <>
    <ArenaMarkers map={map} arenas={state?.arenas} />
    {scene.placement && <FarmVillagePlacement map={map} placement={scene.placement} isMapReady={isMapReady} />}
  </>;
}
