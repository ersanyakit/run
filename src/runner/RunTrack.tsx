import { useEffect, useRef, useState, type RefObject } from 'react';
import { Map as MapLibre, Marker, setWorkerUrl } from 'maplibre-gl';
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import sky from '../assets/images/map-sky.webp';
import { sprites, jumpHeight } from './characters';
import { buildPokemonGoMapStyle } from '../game/pokemonGoStyle';
import { EXPLORER_ZOOM, walkStep } from '../game/walking';
import { angleDelta, distance, Streets } from '../game/streets';
import { loadStreetLines } from '../game/farmLandData';
import { getFruitBadge } from '../game/cropArt';
import { PEPPERS } from '../game/peppers';
import { BridgeDeck } from './BridgeDeck';
import { StreetScene } from '../components/StreetScene';
import { pointAlong, type Course } from './course';
import { TurnGuideLayer } from './TurnGuideLayer';
import { RunnerPath, type RunSteering } from './runnerPath';
import { NearbyRunners, drawRunnerSprite } from './nearbyRunners';
import { runSound } from './sound';
import { jumpDuration, type RunUpdate } from './useRunner';
import type { Character, Checkpoint, Drop, RunPose } from './api';

setWorkerUrl(worker);
const radians = Math.PI / 180;
const pitch = 68;
const skyline = Math.max(0, .66 - 1 / (2 * Math.tan(55 * radians / 2) * Math.tan(pitch * radians)));
type ScreenPoint = { x: number; y: number };

function lanePosition(point: ReturnType<typeof pointAlong>['point'], heading: number, lane: number) {
  return walkStep(point, Math.cos(heading) * Math.sign(lane), -Math.sin(heading) * Math.sign(lane), Math.abs(lane) * .9);
}

interface Props {
  course: Course;
  character: Character;
  checkpoint: RefObject<Checkpoint | undefined>;
  onReady: (ready: boolean) => void;
  jumpAt: RefObject<number>;
  latest: RefObject<RunUpdate | undefined>;
  pose: RefObject<RunPose | undefined>;
  steering: RunSteering;
  pickupOrigin: RefObject<((drop: Drop) => ScreenPoint | undefined) | undefined>;
  turn: (direction: number) => void;
  jump: () => void;
  turnBack: () => void;
}
export function RunTrack({ course, character, checkpoint, onReady, latest, pose, steering, jumpAt, pickupOrigin, turn, jump, turnBack }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const tapStreet = useRef<((point: ScreenPoint) => void) | undefined>(undefined);
  const swipe = useRef<(ScreenPoint & { id: number }) | undefined>(undefined);
  const [map, setMap] = useState<MapLibre>();
  const [guide] = useState(() => new TurnGuideLayer());
  // Mount after the street and building layers in StreetScene.
  useEffect(() => {
    if (map && !map.getLayer(guide.id)) map.addLayer(guide);
  }, [map, guide]);
  useEffect(() => {
    const surface = container.current!;
    const start = pointAlong(course, 0);
    const path = new RunnerPath(course);
    let world: MapLibre;
    try {
      world = new MapLibre({
        container: surface, style: buildPokemonGoMapStyle(), center: start.point,
        bearing: start.heading / radians, zoom: EXPLORER_ZOOM, minZoom: EXPLORER_ZOOM, maxZoom: EXPLORER_ZOOM,
        pitch, maxPitch: 74, minPitch: 35, interactive: false, attributionControl: false,
        pixelRatio: Math.min(devicePixelRatio, 1.2), renderWorldCopies: false,
      });
    } catch {
      surface.dataset.unavailable = 'true';
      return;
    }
    world.setVerticalFieldOfView(55);
    tapStreet.current = ({ x, y }) => {
      const rect = surface.getBoundingClientRect();
      if (course.room || !latest.current?.live || y - rect.top < rect.height * skyline) return;
      const goal = world.unproject([x - rect.left, y - rect.top]);
      if (path.goTo(goal)) steering.cancel();
    };
    const resize = new ResizeObserver(() => {
      world.resize();
      world.jumpTo({ padding: { top: surface.clientHeight * .32 } });
    });
    resize.observe(surface);
    // Avoid advancing the server clock while the first map and shader
    // compilation are blocking touch input on slower devices.
    let mapReady = false, actorReady = false, warmFrames = 0;
    world.once('load', () => {
      mapReady = true;
      setMap(world);
    });
    const warmupLimit = window.setTimeout(() => { actorReady = true; }, 3000);
    let active = true, frame = 0, last = performance.now(), lastPepperFrame = -Infinity;
    let currentLane = 1, bearing = start.heading, renderedMM = course.resume?.mm ?? 0, reverse = course.resume?.reverse ?? false;
    let stride = 0, wasAirborne = false, wasLive = false;
    let streetRequest = false, hasStreetNetwork = course.local && !!course.streets, nextStreetRequest = -Infinity;
    const loadStreets = (now: number) => {
      if (course.room || streetRequest || now < nextStreetRequest ||
          (hasStreetNetwork && distance(path.position, path.origin) < 350)) return;
      streetRequest = true;
      nextStreetRequest = now + 8000;
      const origin = path.position;
      void loadStreetLines(origin, true).then(lines => {
        if (!active || !lines.length) return;
        hasStreetNetwork = path.useStreets(new Streets(origin, lines)) || hasStreetNetwork;
      }).catch(() => {}).finally(() => { streetRequest = false; });
    };
    const markerEl = document.createElement('div');
    markerEl.className = 'telegram-map-runner';
    markerEl.dataset.fallback = 'true';
    const canvas = document.createElement('canvas');
    canvas.className = 'telegram-avatar';
    const sprite = document.createElement('span');
    sprite.className = 'telegram-avatar-sprite';
    sprite.style.backgroundImage = `url("${sprites[character]}")`;
    const body = document.createElement('div');
    body.className = 'telegram-runner-body';
    body.append(canvas, sprite);
    markerEl.append(body);
    const runner = new Marker({ element: markerEl }).setLngLat(start.point).addTo(world);
    const nearbyRunners = new NearbyRunners(world);
    let actor: Awaited<ReturnType<typeof import('./sumoModel').createRunner>> | undefined;
    const fallback = () => { markerEl.dataset.fallback = 'true'; };
    canvas.addEventListener('webglcontextlost', fallback);
    void import('./sumoModel').then(module => active ? module.createRunner(canvas, character) : undefined)
      .then(model => {
        if (!active) { model?.dispose(); return; }
        if (model) { actor = model; delete markerEl.dataset.fallback; }
      }).catch(fallback).finally(() => { actorReady = true; });

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const peppers = new Map<number, { marker: Marker; fruit: HTMLElement; pulling: boolean }>();
    pickupOrigin.current = () => {
      const rect = body.getBoundingClientRect();
      return { x: rect.left, y: rect.top - 66 };
    };

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 16) return;
      const dt = Math.min(.05, (now - last) / 1000);
      last = now;
      const update = latest.current;
      const info = update?.state;
      const live = !!update?.live && now - update.receivedAt < 480 && !document.hidden;
      const speed = live && info ? info.speedMM / 1000 : 0;
      const previousHeading = path.heading;
      let moved = 0;
      if (info && live) {
        let before = renderedMM;
        if (reverse !== info.reverse) {
          reverse = info.reverse;
          path.advance(Math.max(0, info.mm - renderedMM) / 1000);
          path.reverse();
          guide.clear();
          steering.cancel();
          renderedMM = before = info.mm;
        } else if (!wasLive) renderedMM = info.mm;
        const predicted = info.mm + Math.min(160, Math.max(0, now - update.sampledAt)) * speed;
        renderedMM += Math.max(0, predicted - renderedMM) * (1 - Math.exp(-dt * 16));
        moved = path.advance(Math.max(0, renderedMM - before) / 1000,
          course.room ? undefined : steering.direction(now), () => steering.consume(now));
      }
      const point = path.position, heading = path.heading;
      checkpoint.current = { lng: point.lng, lat: point.lat, heading: angleDelta(heading) };
      bearing += angleDelta(heading - bearing) * (1 - Math.exp(-dt * 7));
      const lastLane = currentLane;
      currentLane += ((info?.lane ?? 1) - currentLane) * (1 - Math.exp(-dt * 22));
      const position = lanePosition(point, heading, currentLane - 1);
      const camera = world.getCenter();
      if (Math.abs(camera.lng - point.lng) + Math.abs(camera.lat - point.lat) > .0000001 ||
          Math.abs(angleDelta(world.getBearing() * radians - bearing)) > .002) {
        world.jumpTo({ center: point, bearing: bearing / radians });
      }
      runner.setLngLat(position);
      loadStreets(now);

      const progress = (now - jumpAt.current) / jumpDuration;
      const airborne = live && progress >= 0 && progress < 1;
      const air = airborne ? 4 * progress * (1 - progress) : 0;
      pose.current = {
        lng: Number(position.lng.toFixed(6)),
        lat: Number(position.lat.toFixed(6)),
        heading: angleDelta(heading),
        air,
      };
      nearbyRunners.draw(live ? info?.nearby ?? [] : [], pose.current, bearing, dt);
      const bounce = live && progress >= 1 && progress < 1.22 ? Math.sin((progress - 1) * Math.PI / .22) : 0;
      body.style.transform = `translateY(${-jumpHeight * air}px) scale(${1 + .10 * bounce},${1 - .14 * bounce})`;
      markerEl.style.setProperty('--jump-lift', String(air));
      if (live && wasLive && wasAirborne !== airborne) runSound(airborne ? 'jump' : 'land');
      if (speed > .5 && !airborne && moved > 0) {
        const next = stride + moved * Math.min(2.45, 1.25 + speed * .074) / speed;
        if (!wasAirborne && Math.floor(next * 2) !== Math.floor(stride * 2)) runSound('step');
        stride = next % 1;
      }
      wasAirborne = airborne;
      wasLive = live;
      const look = Math.atan2(.9 * (currentLane - lastLane), Math.max(.1, moved)) * .72;
      const facing = angleDelta(heading + look - bearing);
      if (actor && markerEl.dataset.fallback !== 'true') {
        const turnRate = angleDelta(heading - previousHeading) / dt;
        actor.draw(dt, facing, moved > 0 ? speed : 0, { phase: stride, air, turnRate });
      } else {
        drawRunnerSprite(sprite, facing, stride, moved > 0, air);
      }

      if (mapReady && actorReady && warmFrames < 3 && ++warmFrames === 3) {
        onReady(true);
      }
      const requested = course.room ? undefined : steering.direction(now);
      guide.update(path, requested, renderedMM / 1000, now, live);
      if (now - lastPepperFrame < 30) return;
      lastPepperFrame = now;
      const displayed = new Set<number>();
      const ahead = path.forecast(requested);
      const runnerPoint = world.project(position);
      const upcoming = [...(info?.drops ?? [])].sort((a, b) => a.at - b.at);
      for (const drop of upcoming) {
        const distance = drop.at - renderedMM;
        if (distance < -800 || distance > 49000) continue;
        const { point: centerline, heading: tangent } = ahead(Math.max(0, distance) / 1000);
        const place = lanePosition(centerline, tangent, drop.lane - 1);
        const screen = world.project(place);
        const scale = 1 - .43 * Math.max(0, distance) / 49000;
        const height = (drop.high ? 94 : 25) * scale;
        if (screen.y - height < surface.clientHeight * skyline + 8 || screen.y - height > surface.clientHeight - 28 ||
            screen.x < 8 || screen.x > surface.clientWidth - 8) continue;
        displayed.add(drop.number);
        let pepper = peppers.get(drop.number);
        if (!pepper) {
          const anchor = document.createElement('div');
          anchor.className = 'telegram-road-pepper';
          anchor.dataset.high = String(drop.high);
          anchor.style.setProperty('--pepper-delay', `-${(drop.number % 7) * .19}s`);
          const fruit = document.createElement('span');
          fruit.className = 'telegram-road-fruit';
          const img = document.createElement('img');
          img.src = getFruitBadge(drop.variety) || '';
          img.alt = PEPPERS[drop.variety].name + (drop.high && course.room ? ', jump for a boost' : '');
          fruit.append(img);
          anchor.append(fruit);
          const marker = new Marker({ element: anchor }).setLngLat(place).addTo(world);
          pepper = { marker, fruit, pulling: false };
          peppers.set(drop.number, pepper);
        } else if (Math.abs(place.lng - pepper.marker.getLngLat().lng) + Math.abs(place.lat - pepper.marker.getLngLat().lat) > .0000002) {
          pepper.marker.setLngLat(place);
        }
        const el = pepper.marker.getElement();
        const reach = reduced ? 2200 : 7400;
        if (distance <= reach) pepper.pulling = true;
        if (pepper.pulling) {
          const progress = Math.min(1, Math.max(0, (reach - distance) / (reach - 700)));
          const pull = progress * progress * (3 - 2 * progress);
          const dx = (runnerPoint.x - screen.x) * pull;
          const dy = (runnerPoint.y - 66 - air * jumpHeight - screen.y + height) * pull - (reduced ? 0 : 46) * Math.sin(Math.PI * pull);
          pepper.fruit.style.translate = `${dx}px ${dy}px`;
          pepper.fruit.style.scale = String(1 + .28 * Math.sin(Math.PI * pull) - .56 * pull ** 4);
          pepper.fruit.style.rotate = (reduced ? 0 : Math.sin(Math.PI * pull) * 36) + 'deg';
          el.dataset.pulling = 'true';
        }
        el.style.setProperty('--pepper-scale', String(scale));
        el.style.setProperty('--pepper-height', `${height}px`);
      }
      for (const [id, pepper] of peppers) {
        if (displayed.has(id)) continue;
        pepper.marker.remove();
        peppers.delete(id);
      }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      active = false;
      window.clearTimeout(warmupLimit);
      cancelAnimationFrame(frame);
      resize.disconnect();
      pickupOrigin.current = undefined;
      tapStreet.current = undefined;
      pose.current = undefined;
      checkpoint.current = undefined;
      peppers.forEach(({ marker }) => marker.remove());
      runner.remove();
      nearbyRunners.clear();
      canvas.removeEventListener('webglcontextlost', fallback);
      actor?.dispose();
      if (world.getStyle() && world.getLayer(guide.id)) world.removeLayer(guide.id);
      guide.clear();
      world.remove();
    };
  }, [course, character, checkpoint, onReady, latest, pose, steering, jumpAt, pickupOrigin, guide]);

  return <div className="telegram-track" data-lane={latest.current?.state.lane ?? 1} aria-label="Real-world running map"
    style={{ '--telegram-sky-height': `${skyline * 100}%` } as React.CSSProperties}
    onPointerDown={event => {
      if (swipe.current || event.button !== 0) return;
      swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      const start = swipe.current;
      if (!start || start.id !== event.pointerId) return;
      const dx = event.clientX - start.x, dy = event.clientY - start.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
      swipe.current = undefined;
      if (Math.abs(dx) > Math.abs(dy)) {
        steering.request(Math.sign(dx));
        turn(Math.sign(dx));
      }
      else if (dy < 0) jump();
      else turnBack();
    }}
    onPointerUp={event => {
      if (swipe.current?.id !== event.pointerId) return;
      swipe.current = undefined;
      tapStreet.current?.({ x: event.clientX, y: event.clientY });
    }}
    onLostPointerCapture={event => {
      if (swipe.current?.id === event.pointerId) swipe.current = undefined;
    }}>
    <div className="telegram-real-map" ref={container} />
    <img className="telegram-map-sky" src={sky} alt="" />
    {map && <StreetScene map={map} runnerView />}
    {map && course.room && <BridgeDeck map={map} course={course} />}
  </div>;
}
