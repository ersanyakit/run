import { useEffect, useRef, useState, type RefObject } from 'react';
import { Map as MapLibre, Marker, setWorkerUrl } from 'maplibre-gl';
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import sky from '../assets/images/map-sky.webp';
import { buildPokemonGoMapStyle } from '../game/pokemonGoStyle';
import { EXPLORER_ZOOM, walkStep } from '../game/walking';
import { angleDelta } from '../game/streets';
import { getFruitBadge } from '../game/cropArt';
import { PEPPERS } from '../game/peppers';
import { StreetScene } from '../components/StreetScene';
import { runSound } from './sound';
import type { Fix, RunState } from './api';

setWorkerUrl(worker);
const rad = Math.PI / 180;

interface Props {
  lane: number;
  pitch: number;
  latest: RefObject<{ state: RunState; readAt: number } | undefined>;
  gps: RefObject<Fix | undefined>;
  turn: (direction: number) => void;
}
export function RunTrack({ lane, pitch, latest, gps, turn }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const avatar = useRef<HTMLCanvasElement>(null);
  const swipe = useRef<number | undefined>(undefined);
  const hand = useRef(lane);
  const tilt = useRef(pitch);
  const [map, setMap] = useState<MapLibre>();
  hand.current = lane;
  tilt.current = pitch;
  useEffect(() => {
    const surface = container.current!;
    let world: MapLibre;
    try {
      world = new MapLibre({
        container: surface, style: buildPokemonGoMapStyle(), center: [29.0294,40.9906],
        zoom: EXPLORER_ZOOM, minZoom: EXPLORER_ZOOM, maxZoom: EXPLORER_ZOOM,
        pitch: 74, maxPitch: 74, minPitch: 35, interactive: false, attributionControl: false,
        pixelRatio: Math.min(devicePixelRatio, 1.3), renderWorldCopies: false,
      });
    } catch {
      surface.dataset.unavailable = 'true';
      return;
    }
    world.setVerticalFieldOfView(55);
    world.once('load', () => setMap(world));
    let active = true, frame = 0, last = performance.now(), stamp = 0;
    let currentLane = 1, bearing = 0, footfall = -1, seen = false;
    let position: { lng: number; lat: number } | undefined;
    let center: { lng: number; lat: number } | undefined;
    const markerEl = document.createElement('div');
    markerEl.className = 'telegram-map-runner';
    const canvas = avatar.current!;
    const runner = new Marker({ element: markerEl });
    markerEl.append(canvas);
    let actor: Awaited<ReturnType<typeof import('../game/explorerModel').createExplorer>> | undefined;
    void import('../game/explorerModel').then(module => active ? module.createExplorer(canvas) : undefined)
      .then(model => { if (active) actor = model; else model?.dispose(); })
      .catch(() => { if (active) markerEl.dataset.fallback = 'true'; });
    const peppers = new Map<number, Marker>();
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 23) return;
      const dt = Math.min(.09, (now - last) / 1000);
      last = now;
      const info = latest.current?.state;
      const actual = info?.position || gps.current;
      if (!actual) return;
      const target = { lng: actual.lng, lat: actual.lat };
      if (!seen) {
        center = target;
        bearing = info?.heading ?? 0;
        seen = true;
        world.jumpTo({ center: target, padding: { top: surface.clientHeight * .32 } });
        runner.setLngLat(target).addTo(world);
      }
      center ??= target;
      center = { lng: center.lng + (target.lng - center.lng) * Math.min(1, dt * 6),
        lat: center.lat + (target.lat - center.lat) * Math.min(1, dt * 6) };
      const heading = info?.heading ?? 0;
      bearing += angleDelta((heading - bearing) * rad) / rad * Math.min(1, dt * 4);
      currentLane += (hand.current - currentLane) * Math.min(1, dt * 11);
      const angle = heading * rad;
      const sideways = currentLane - 1;
      position = walkStep(center, Math.cos(angle) * Math.sign(sideways), -Math.sin(angle) * Math.sign(sideways), Math.abs(sideways) * 1.15);
      const camera = world.getCenter();
      if (Math.abs(camera.lng - center.lng) + Math.abs(camera.lat - center.lat) > .0000001 ||
          Math.abs(angleDelta((world.getBearing() - bearing) * rad)) > .002 || world.getPitch() !== tilt.current) {
        world.jumpTo({ center, bearing, pitch: tilt.current });
      }
      const skyline = Math.max(0,.66 - 1 / (2 * Math.tan(55 * rad / 2) * Math.tan(tilt.current * rad)));
      surface.parentElement?.style.setProperty('--telegram-sky-height', skyline * 100 + '%');
      runner.setLngLat(position);
      const speed = info && Date.now() - actual.timestamp < 3500 ? info.speed : 0;
      actor?.draw(dt, (heading - bearing) * rad, speed);
      if (info && speed > .7) {
        const step = Math.floor(info.mm / (speed >= 4 ? 2200 : 1300));
        if (step !== footfall) { footfall = step; runSound('step'); }
      }
      if (now - stamp < 75) return;
      stamp = now;
      const displayed = new Set<number>();
      const slots: {x:number;y:number}[] = [];
      for (const d of info?.drops ?? []) {
        const screen = world.project([d.lng,d.lat]);
        if (screen.y < surface.clientHeight * skyline + 12 || screen.y > surface.clientHeight * .74 || screen.x < 22 || screen.x > surface.clientWidth - 22 ||
           slots.some(s => Math.hypot(s.x-screen.x,s.y-screen.y)<45)) continue;
        if (world.getLayer('walk-buildings') && world.queryRenderedFeatures(screen,{layers:['walk-buildings']}).length) continue;
        slots.push(screen);
        displayed.add(d.number);
        if (peppers.has(d.number)) continue;
        const bubble = document.createElement('div');
        bubble.className = 'telegram-pepper-bubble';
        bubble.setAttribute('aria-label',PEPPERS[d.variety].name);
        const img = document.createElement('img');
        img.src = getFruitBadge(d.variety) || '';
        img.alt = '';
        bubble.append(img);
        peppers.set(d.number,new Marker({ element:bubble, offset:[0,-17] }).setLngLat([d.lng,d.lat]).addTo(world));
      }
      for (const [id,marker] of peppers) if (!displayed.has(id)) { marker.remove(); peppers.delete(id); }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      peppers.forEach(marker => marker.remove());
      runner.remove();
      actor?.dispose();
      world.remove();
    };
  }, [latest,gps]);
  return <div className="telegram-track" aria-label="Real-world running map"
    onPointerDown={event => {
      if (!event.isPrimary) return;
      swipe.current = event.clientX;
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerUp={event => {
      if (swipe.current === undefined || !event.isPrimary) return;
      const delta = event.clientX - swipe.current;
      swipe.current = undefined;
      if (Math.abs(delta) >= 28) turn(Math.sign(delta));
    }}
    onPointerCancel={() => { swipe.current = undefined; }}>
    <div className="telegram-real-map" ref={container} />
    <img className="telegram-map-sky" src={sky} alt="" />
    <div hidden><canvas ref={avatar} className="telegram-avatar" /></div>
    {map && <StreetScene map={map} />}
    <a className="telegram-map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap · OpenFreeMap</a>
  </div>;
}
