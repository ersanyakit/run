import { useEffect, useRef, useState, type RefObject } from 'react';
import { Map as MapLibre, Marker, setWorkerUrl } from 'maplibre-gl';
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import sky from '../assets/images/map-sky.webp';
import runnerSprite from './runner-sprite.webp';
import { buildPokemonGoMapStyle } from '../game/pokemonGoStyle';
import { EXPLORER_ZOOM, walkStep } from '../game/walking';
import { angleDelta } from '../game/streets';
import { getFruitBadge } from '../game/cropArt';
import { PEPPERS } from '../game/peppers';
import { StreetScene } from '../components/StreetScene';
import { pointAlong, type Course } from './course';
import { runHaptic, runSound } from './sound';
import { jumpDuration } from './useRunner';
import type { Drop, RunState } from './api';

setWorkerUrl(worker);
const radians = Math.PI / 180;
type ScreenPoint = { x: number; y: number };
function pepperPosition(course: Course, drop: Drop) {
  const { point, heading } = pointAlong(course, drop.at);
  const lane = drop.lane - 1;
  return walkStep(point, Math.cos(heading) * Math.sign(lane), -Math.sin(heading) * Math.sign(lane), Math.abs(lane) * .9);
}

interface Props {
  course: Course;
  lane: number;
  pitch: number;
  jumpAt: RefObject<number>;
  latest: RefObject<{ state: RunState; readAt: number } | undefined>;
  pickupOrigin: RefObject<((drop: Drop) => ScreenPoint | undefined) | undefined>;
  turn: (direction: number) => void;
  jump: () => void;
  turnBack: () => void;
}
export function RunTrack({ course, lane, pitch, latest, jumpAt, pickupOrigin, turn, jump, turnBack }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const swipe = useRef<ScreenPoint | undefined>(undefined);
  const hand = useRef(lane);
  const tilt = useRef(pitch);
  const [map, setMap] = useState<MapLibre>();
  hand.current = lane;
  tilt.current = pitch;
  useEffect(() => {
    const surface = container.current!;
    const start = pointAlong(course, 0);
    let world: MapLibre;
    try {
      world = new MapLibre({
        container: surface, style: buildPokemonGoMapStyle(), center: start.point,
        bearing: start.heading / radians, zoom: EXPLORER_ZOOM, minZoom: EXPLORER_ZOOM, maxZoom: EXPLORER_ZOOM,
        pitch: 68, maxPitch: 74, minPitch: 35, interactive: false, attributionControl: false,
        pixelRatio: Math.min(devicePixelRatio, 1.2), renderWorldCopies: false,
      });
    } catch {
      surface.dataset.unavailable = 'true';
      return;
    }
    world.setVerticalFieldOfView(55);
    world.jumpTo({ padding: { top: surface.clientHeight * .32 } });
    const resize = new ResizeObserver(() => {
      world.resize();
      world.jumpTo({ padding: { top: surface.clientHeight * .32 } });
    });
    resize.observe(surface);
    world.once('load', () => setMap(world));
    let active = true, frame = 0, last = performance.now(), footfall = -1;
    let currentLane = 1, bearing = start.heading, renderedMM = 0;
    const markerEl = document.createElement('div');
    markerEl.className = 'telegram-map-runner';
    markerEl.dataset.fallback = 'true';
    const canvas = document.createElement('canvas');
    canvas.className = 'telegram-avatar';
    const sprite = document.createElement('span');
    sprite.className = 'telegram-avatar-sprite';
    sprite.style.backgroundImage = `url("${runnerSprite}")`;
    const body = document.createElement('div');
    body.className = 'telegram-runner-body';
    body.append(canvas, sprite);
    markerEl.append(body);
    const runner = new Marker({ element: markerEl }).setLngLat(start.point).addTo(world);
    let actor: Awaited<ReturnType<typeof import('../game/explorerModel').createExplorer>> | undefined;
    void import('../game/explorerModel').then(module => active ? module.createExplorer(canvas) : undefined)
      .then(model => {
        if (!active) { model?.dispose(); return; }
        if (model) { actor = model; delete markerEl.dataset.fallback; }
      }).catch(() => {});
    canvas.addEventListener('webglcontextlost', () => { markerEl.dataset.fallback = 'true'; actor = undefined; });
    const peppers = new Map<number, Marker>();
    pickupOrigin.current = drop => {
      const bubble = peppers.get(drop.number)?.getElement().getBoundingClientRect();
      if (bubble) return { x: bubble.x + bubble.width / 2, y: bubble.y + bubble.height / 2 };
      const screen = world.project(pepperPosition(course, drop));
      const rect = surface.getBoundingClientRect();
      return { x: rect.x + screen.x, y: rect.y + screen.y - (drop.high ? 44 : 17) };
    };
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 23) return;
      const dt = Math.min(.09, (now - last) / 1000);
      last = now;
      const update = latest.current;
      const info = update?.state;
      const age = update ? now - update.readAt : 0;
      const direction = info?.reverse ? -1 : 1;
      const speed = info && age < 650 ? info.speedMM / 1000 : 0;
      const target = Math.max(0, Math.min(course.lengthMM, (info?.routeMM ?? 0) + direction * Math.min(age, 300) * speed));
      renderedMM += (target - renderedMM) * Math.min(1, dt * 11);
      const { point, heading: ahead } = pointAlong(course, renderedMM);
      const heading = ahead + (info?.reverse ? Math.PI : 0);
      bearing += angleDelta(heading - bearing) * Math.min(1, dt * 6);
      const physicalLane = info?.reverse ? 2 - hand.current : hand.current;
      currentLane += (physicalLane - currentLane) * Math.min(1, dt * 14);
      const sideways = currentLane - 1;
      const position = walkStep(point, Math.cos(ahead) * Math.sign(sideways), -Math.sin(ahead) * Math.sign(sideways), Math.abs(sideways) * .9);
      const camera = world.getCenter();
      if (Math.abs(camera.lng - point.lng) + Math.abs(camera.lat - point.lat) > .0000001 ||
          Math.abs(angleDelta(world.getBearing() * radians - bearing)) > .002 || world.getPitch() !== tilt.current) {
        world.jumpTo({ center: point, bearing: bearing / radians, pitch: tilt.current });
      }
      const skyline = Math.max(0,.66 - 1 / (2 * Math.tan(55 * radians / 2) * Math.tan(tilt.current * radians)));
      surface.parentElement?.style.setProperty('--telegram-sky-height', skyline * 100 + '%');
      runner.setLngLat(position);
      const airborne = (now - jumpAt.current) / jumpDuration;
      const lift = airborne >= 0 && airborne < 1 ? 53 * Math.sin(airborne * Math.PI) : 0;
      body.style.transform = `translateY(${-lift}px)`;
      markerEl.dataset.running = String(speed > 0);
      actor?.draw(dt, heading - bearing, speed);
      if (speed > .5 && lift < 7) {
        const step = Math.floor((info?.mm ?? 0) / (speed > 9 ? 2100 : 1800));
        if (step !== footfall) { footfall = step; runSound('step'); }
      }

      const displayed = new Set<number>();
      const slots: ScreenPoint[] = [];
      const upcoming = (info?.drops ?? []).filter(drop => {
        const ahead = direction * (drop.at - renderedMM);
        return ahead > 120 && ahead < 54000;
      }).sort((a, b) => direction * (a.at - b.at));
      for (const d of upcoming) {
        const place = pepperPosition(course, d);
        const screen = world.project(place);
        if (world.getLayer('walk-buildings') && world.queryRenderedFeatures(screen, { layers: ['walk-buildings'] }).length) continue;
        screen.y -= d.high ? 44 : 17;
        if (screen.y < surface.clientHeight * skyline + 22 || screen.y > surface.clientHeight * .75 ||
            screen.x < 23 || screen.x > surface.clientWidth - 23 ||
            slots.some(s => Math.abs(s.x - screen.x) < 46 && Math.abs(s.y - screen.y) < 46)) continue;
        slots.push(screen);
        displayed.add(d.number);
        if (peppers.has(d.number)) continue;
        const bubble = document.createElement('button');
        bubble.type = 'button';
        bubble.className = 'telegram-pepper-bubble';
        bubble.dataset.high = String(d.high);
        bubble.setAttribute('aria-label', PEPPERS[d.variety].name + (d.high ? ', jump to collect' : ''));
        const img = document.createElement('img');
        img.src = getFruitBadge(d.variety) || '';
        img.alt = '';
        bubble.append(img);
        peppers.set(d.number,new Marker({ element:bubble, offset:[0,d.high ? -44 : -17] }).setLngLat(place).addTo(world));
      }
      for (const [id, marker] of peppers) if (!displayed.has(id)) { marker.remove(); peppers.delete(id); }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      resize.disconnect();
      pickupOrigin.current = undefined;
      peppers.forEach(marker => marker.remove());
      runner.remove();
      actor?.dispose();
      world.remove();
    };
  }, [course,latest,jumpAt,pickupOrigin]);

  const gesture = (x: number, y: number, target?: EventTarget | null) => {
    const start = swipe.current;
    if (!start) return;
    const dx = x - start.x, dy = y - start.y;
    const tap = Math.max(Math.abs(dx),Math.abs(dy)) < 20;
    if (tap && target === undefined) return;
    swipe.current = undefined;
    if (tap) {
      if (target instanceof HTMLElement && target.closest('.telegram-pepper-bubble')) { runSound('pepper'); runHaptic('start'); }
      return;
    }
    if (Math.abs(dx) > Math.abs(dy)) turn(Math.sign(dx));
    else if (dy < 0) jump();
    else turnBack();
  };
  return <div className="telegram-track" data-lane={lane} aria-label="Real-world running map"
    onTouchStart={event => {
      swipe.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : undefined;
    }}
    onTouchMove={event => {
      const touch = event.touches[0];
      if (touch) gesture(touch.clientX, touch.clientY);
    }}
    onTouchEnd={event => {
      const touch = event.changedTouches[0];
      if (touch) gesture(touch.clientX,touch.clientY,event.target);
    }}
    onTouchCancel={() => { swipe.current = undefined; }}
    onPointerDown={event => {
      if (!event.isPrimary || event.pointerType === 'touch') return;
      swipe.current = { x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      if (event.isPrimary && event.pointerType !== 'touch') gesture(event.clientX, event.clientY);
    }}
    onPointerUp={event => {
      if (event.isPrimary && event.pointerType !== 'touch') {
        gesture(event.clientX,event.clientY,document.elementFromPoint(event.clientX,event.clientY));
      }
    }}
    onPointerCancel={() => { swipe.current = undefined; }}>
    <div className="telegram-real-map" ref={container} />
    <img className="telegram-map-sky" src={sky} alt="" />
    {map && <StreetScene map={map} runnerView />}
  </div>;
}
