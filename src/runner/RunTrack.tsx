import jetURL from './hunters/jet.webp';
import { FireBreath, fireBreath } from './FireBreath';
import { LavaHydra } from './LavaHydra';
import { Weather } from './weather';
import { sceneAt, scenes, type newSceneCycle } from './scenes';
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { Map as MapLibre, setWorkerUrl } from 'maplibre-gl';
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import sky from '../assets/images/map-sky.webp';
import { sprites, jumpHeight } from './characters';
import { buildPokemonGoMapStyle } from '../game/pokemonGoStyle';
import { EXPLORER_ZOOM, walkStep } from '../game/walking';
import { angleDelta, distance, Streets } from '../game/streets';
import { loadStreetLines } from '../game/farmLandData';
import { RoadLayer, flatProjection, type Ground } from './RoadLayer';
import { FollowCamera, jumpDuration, defaultSlideDuration, compression, jumpLift, jumpTrick, moveLane, moveRunDistance, runSampleTimeoutMS, slideBlend, swipeAction } from './motion';
import { HunterPack, isFireHunter } from './hunter';
import { Chase } from './chase';
import { CatchEffect } from './CatchEffect';
import { JungleLayer } from './JungleLayer';
import { BridgeDeck } from './BridgeDeck';
import { StreetScene } from '../components/StreetScene';
import { pointAlong, type Course } from './course';
import { TurnGuideLayer } from './TurnGuideLayer';
import { RunnerPath, type RunSteering } from './runnerPath';
import { NearbyRunners, drawRunnerSprite, preloadJumpPoses } from './nearbyRunners';
import { playRunSound, runHaptic, runSound } from './sound';
import type { RunUpdate } from './useRunner';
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
  cycle?: ReturnType<typeof newSceneCycle>;
  course: Course;
  character: Character;
  checkpoint: RefObject<Checkpoint | undefined>;
  onReady: (ready: boolean) => void;
  jumpAt: RefObject<number>;
  slideAt: RefObject<number>;
  desiredLane: RefObject<number>;
  latest: RefObject<RunUpdate | undefined>;
  pose: RefObject<RunPose | undefined>;
  steering: RunSteering;
  pickupOrigin: RefObject<((drop: Drop) => ScreenPoint | undefined) | undefined>;
  turn: (direction: number) => void;
  jump: () => void;
  slide: () => void;
}
export function RunTrack({ course, cycle, character, checkpoint, onReady, latest, pose, steering, jumpAt, slideAt, desiredLane, pickupOrigin, turn, jump, slide }: Props) {
  const objects = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLDivElement>(null);
  const offline = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const tapStreet = useRef<((point: ScreenPoint) => void) | undefined>(undefined);
  const swipe = useRef<(ScreenPoint & { id: number }) | undefined>(undefined);
  const [map, setMap] = useState<MapLibre>();
  const [guide] = useState(() => new TurnGuideLayer());
  const [jungle] = useState(() => new JungleLayer());
  const [scene,setScene] = useState(() => cycle?.opening ?? 'forest');
  useEffect(() => {
    if (!map || course.room) return;
    const palette = scenes[scene];
    jungle.setScene(scene);
    const fire = scene==='inferno', snow = scene==='snow';
    map.setSky({...map.getSky(),
      'horizon-color': fire ? '#ffb34a' : snow ? '#ffeae1' : '#a1eff8',
      'fog-color': fire ? '#dd441f' : snow ? '#d2ecff' : '#3ee7c4',
    });
    map.setPaintProperty('land-base','background-color',palette.ground);
    for(const id of ['landcover-park','landuse-park','park-fill']) {
      if(map.getLayer(id)) map.setPaintProperty(id,'fill-color',palette.park);
    }
    if(map.getLayer('walk-lanessurface')) {
      map.setPaintProperty('walk-lanessurface','line-color',palette.road);
      map.setPaintProperty('walk-lanescurb','line-color',palette.rim);
    }
  },[scene,map,jungle,course.room]);
  // Keep the route markers above the forest and road layers.
  useEffect(() => {
    if (!map) return;
    if (!course.room && !map.getLayer(jungle.id)) map.addLayer(jungle);
    if (!map.getLayer(guide.id)) map.addLayer(guide);
  }, [map, guide, jungle, course.room]);
  useEffect(() => {
    const surface = container.current!;
    const start = pointAlong(course, 0);
    const path = new RunnerPath(course);
    jungle.setStreets(path.streets);
    let world: MapLibre | undefined;
    const backup = offline.current!;
    const layer = new RoadLayer(objects.current!,matchMedia('(prefers-reduced-motion: reduce)').matches);
    const stripes = Array.from({length:12}, () => backup.appendChild(document.createElement('i')));
    let width = surface.clientWidth, height = surface.clientHeight;
    let hasTiles = false, mapReady = false, actorReady = false, warmFrames = 0;
    try {
      world = new MapLibre({
        container: surface, style: buildPokemonGoMapStyle(), center: start.point,
        bearing: start.heading / radians, zoom: EXPLORER_ZOOM, minZoom: EXPLORER_ZOOM, maxZoom: EXPLORER_ZOOM,
        pitch, maxPitch: 74, minPitch: 35, interactive: false, attributionControl: false,
        canvasContextAttributes: { antialias: !course.room },
        pixelRatio: Math.min(devicePixelRatio, course.room ? 1.2 : 1.6), renderWorldCopies: false,
      });
      const view = world;
      view.setVerticalFieldOfView(55);
      view.on('sourcedata', event => {
        if (event.sourceId==='openmaptiles' && event.tile?.state==='loaded') hasTiles=true;
      });
      view.on('error', event => {
        if ('sourceId' in event && event.sourceId==='openmaptiles' && view.getSource('openmaptiles') && !view.querySourceFeatures('openmaptiles').length) hasTiles=false;
      });
      view.once('load', () => {
        if (!active) return;
        mapReady = true;
        hasTiles ||= !!view.querySourceFeatures('openmaptiles').length;
        setMap(view);
      });
      tapStreet.current = ({ x, y }) => {
        const rect = surface.getBoundingClientRect();
        if (!backup.hidden || course.room || !latest.current?.live || y - rect.top < rect.height * skyline) return;
        const goal = view.unproject([x - rect.left, y - rect.top]);
        if (path.goTo(goal)) steering.cancel();
      };
    } catch {
      world?.remove();
      surface.replaceChildren();
      world = undefined;
    }
    const resize = new ResizeObserver(() => {
      width = surface.clientWidth;
      height = surface.clientHeight;
      world?.resize();
      world?.jumpTo({ padding: { top: height * .32 } });
    });
    resize.observe(surface);
    const began = performance.now();
    const warmupLimit = window.setTimeout(() => { actorReady = true; }, 3000);
    let active = true, frame = 0, last = performance.now(), lastHit = -Infinity, seenHits = -1, wasSliding = false;
    let currentLane = 1, bearing = start.heading, renderedMM = course.resume?.mm ?? 0, reverse = course.resume?.reverse ?? false;
    let previousSlide = 0, stride = 0, wasAirborne = false, wasLive = false;
    let streetRequest = false, hasStreetNetwork = course.local && !!course.streets, nextStreetRequest = -Infinity;
    const loadStreets = (now: number) => {
      if (course.room || streetRequest || now < nextStreetRequest ||
          (!path.betweenStreets && hasStreetNetwork && distance(path.position, path.origin) < 350)) return;
      streetRequest = true;
      nextStreetRequest = now + 8000;
      const origin = path.position;
      void loadStreetLines(origin, true).then(lines => {
        if (!active || !lines.length) return;
        if (path.useStreets(new Streets(origin, lines))) {
          hasStreetNetwork = true;
          jungle.setStreets(path.streets);
        }
      }).catch(() => {}).finally(() => { streetRequest = false; });
    };
    const markerEl = player.current!;
    const chase = course.room ? undefined : new Chase();
    let capture: CatchEffect | undefined;
    const jet = new Image();
    if (chase) jet.src=jetURL;
    const hunter = chase && new HunterPack();
    if (hunter) markerEl.append(hunter.root);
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
    const nearbyRunners = world && new NearbyRunners(world);
    let actor: Awaited<ReturnType<typeof import('./sumoModel').createRunner>> | undefined;
    const fallback = () => {
      markerEl.dataset.fallback = 'true';
      preloadJumpPoses();
    };
    canvas.addEventListener('webglcontextlost', fallback);
    void import('./sumoModel').then(module => active ? module.createRunner(canvas, character, chase) : undefined)
      .then(model => {
        if (!active) { model?.dispose(); return; }
        if (model) { actor = model; delete markerEl.dataset.fallback; }
      }).catch(fallback).finally(() => { actorReady = true; });

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const camera = new FollowCamera();
    let cameraY = 0, lastPitch = pitch;
    // Reuse dust particles throughout the skid instead of spawning DOM nodes.
    const dust = Array.from({ length: reduced ? 0 : 10 }, () => {
      const puff = document.createElement('i');
      puff.className = 'skid-dust';
      puff.hidden = true;
      markerEl.append(puff);
      return puff;
    });

    pickupOrigin.current = () => {
      const rect = body.getBoundingClientRect();
      return { x: rect.left, y: rect.top - 66 };
    };

    let projection: ReturnType<RunnerPath['forecast']> | undefined;
    const project = (metres: number): Ground => {
      if (!world || !projection) {
        const point = flatProjection(width,height,metres);
        point.x += camera.x * point.spacing/60;
        point.y += cameraY * point.spacing/60;
        return point;
      }
      const at = projection(metres);
      const center = world.project(at.point);
      const right = world.project(lanePosition(at.point,at.heading,1));
      return {x:center.x, y:center.y, spacing:Math.max(10,Math.min(width*.23,Math.hypot(right.x-center.x,right.y-center.y)))};
    };
    let hydra: LavaHydra | undefined;
    let flames: FireBreath | undefined;
    let weather: Weather | undefined;
    let nextSearch = 0;
    const entryMM = course.resume?.mm ?? 0;
    let environment = cycle?.opening ?? 'forest';
    setScene(environment);
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 8) return;
      const dt = Math.min(.05, (now - last) / 1000);
      last = now;
      const update = latest.current;
      const info = update?.state;
      const next = sceneAt((info?.mm ?? renderedMM)-entryMM, !!course.room, cycle?.opening);
      if (next !== environment) {
        environment = next;
        cycle?.remember(next);
        setScene(next);
      }
      const live = !!update?.live && now - update.receivedAt < runSampleTimeoutMS && !document.hidden;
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
          renderedMM = before = Math.max(renderedMM, info.mm);
        }
        const raceLimit = course.room ? 400_000 : info.limitMM;
        const distance = moveRunDistance(renderedMM, info.mm, info.speedMM, (now - update.sampledAt) / 1000, dt);
        renderedMM = Math.max(renderedMM, Math.min(raceLimit, distance));
        moved = path.advance(Math.max(0, renderedMM - before) / 1000,
          course.room ? undefined : steering.direction(now), () => steering.consume(now));
      }
      if (!reduced && (environment==='inferno' || environment==='snow')) {
        weather ??= new Weather(surface.parentElement!);
        weather.draw(environment,now,width,height);
      } else if (weather) {
        weather.dispose();
        weather=undefined;
      }
      if (environment==='inferno') {
        hydra ??= new LavaHydra(objects.current!);
      } else if (hydra) {
        hydra.dispose();
        hydra=undefined;
      }
      const point = path.position, heading = path.heading;
      checkpoint.current = { lng: point.lng, lat: point.lat, heading: angleDelta(heading) };
      bearing += angleDelta(heading - bearing) * (1 - Math.exp(-dt * 7));
      const lastLane = currentLane;
      currentLane = moveLane(currentLane, live ? desiredLane.current : info?.lane ?? 1, dt);
      const position = lanePosition(point, heading, currentLane - 1);
      if (path.betweenStreets && now >= nextSearch) {
        nextSearch = now+180;
        path.useStreets(path.streets);
      }
      const mapped = !!world && mapReady && hasTiles && !path.betweenStreets;
      const elapsed = now-jumpAt.current;
      const airborne = live && elapsed >= 0 && elapsed < jumpDuration;
      const air = live ? jumpLift(elapsed) : 0;
      const slide = live && info ? slideBlend(now-slideAt.current, info.slideDuration || defaultSlideDuration) : 0;
      // Release the skid pose during takeoff without delaying the jump hitbox.
      const poseSlide = airborne ? Math.max(0,previousSlide-dt/.06) : slide;
      previousSlide = poseSlide;
      const bounce = live ? compression(elapsed) : 0;
      const landing = elapsed >= jumpDuration ? bounce : 0;
      if (!reduced) cameraY = camera.step(dt, currentLane, air, landing, slide, speed);
      if (world && mapReady) {
        const at = world.getCenter();
        const viewPitch = pitch + camera.pitch;
        if (Math.abs(at.lng - point.lng) + Math.abs(at.lat - point.lat) > .0000001 ||
            Math.abs(angleDelta(world.getBearing() * radians - bearing)) > .002 ||
            Math.abs(lastPitch-viewPitch) > .002) {
          world.jumpTo({
            center: point, bearing: bearing / radians, pitch: viewPitch,
            padding: { top: height*.32 + cameraY*2, left: Math.max(0,camera.x*2), right: Math.max(0,-camera.x*2) },
          });
          lastPitch = viewPitch;
        }
      }
      loadStreets(now);
      if (backup.hidden !== mapped) backup.hidden = mapped;
      if (!mapped) {
        projection = undefined;
        for (let i=0;i<stripes.length;i++) {
          const distance = (i*4 + 48 - (renderedMM/1000)%48)%48;
          const stripe = project(distance);
          stripes[i].style.width = stripe.spacing+'px';
          stripes[i].style.transform = `translate3d(calc(-50% + ${stripe.x-width*.5}px),${stripe.y}px,0)`;
        }
      }
      const requested = course.room ? undefined : steering.direction(now);
      projection = mapped ? path.forecast(requested) : undefined;
      const center = project(0);
      const screen = mapped && world ? world.project(position) : {x:center.x+(currentLane-1)*center.spacing,y:center.y};
      const runnerPoint = { x: screen.x, y: screen.y, spacing:center.spacing };
      markerEl.style.transform = `translate3d(${screen.x}px,${screen.y}px,0)`;
      if (live && info && info.hits>seenHits && seenHits>=0 && info.stumbleMS>0) {
        lastHit=now;
        if (!reduced) surface.parentElement?.animate?.([
          { transform:'translateX(0)' }, { transform:'translateX(-6px)' }, { transform:'translateX(5px)' },
          { transform:'translateX(-3px)' }, { transform:'translateX(0)' },
        ], {duration:210,easing:'ease-out'});
      }
      if (info) seenHits=info.hits;
      const impact = Math.max(0,1-(now-lastHit)/390);
      if (slide>0 && !wasSliding) playRunSound('slide');
      if (slide > 0 || wasSliding) {
        for (let i=0; i<dust.length; i++) {
          const puff = dust[i];
          puff.hidden = slide === 0;
          const t = ((now-slideAt.current)/275 + i*.37) % 1;
          const x = (i%2 ? 1 : -1) * (14 + (21+i*2)*t);
          const y = 3 + t*(17+speed) - Math.sin(t*Math.PI)*(5+i);
          puff.style.opacity = String(.72*slide*(1-t));
          puff.style.transform = `translate3d(${x}px,${y}px,0) scale(${.4+1.5*t})`;
        }
      }
      wasSliding = slide>0;
      pose.current = { lng: position.lng, lat: position.lat, heading:angleDelta(heading), air, slide };
      nearbyRunners?.draw(live && mapped ? info?.nearby ?? [] : [], pose.current, bearing, dt);
      const lift = Math.min(jumpHeight,height*.195)*air;
      const fallbackSprite = !actor || markerEl.dataset.fallback === 'true';
      let fireHunter = false;
      let burning = false;
      if (chase && info?.hunter && live) {
        chase.step(info,dt,width,screen.x,height-screen.y,reduced);
        const hydraLeads = !!hydra && update.hydra;
        fireHunter = hydraLeads || isFireHunter(info.hunter);
        const distance = Math.max(0,renderedMM-entryMM);
        const breath = fireHunter ? fireBreath(distance, chase.catchAge, reduced) : undefined;
        hydra?.draw(distance,now,width,height,reduced,screen.x,screen.y,chase,hydraLeads,hydraLeads ? breath?.strength ?? 0 : 0);
        const leader = hydraLeads && hydra?.presence ? 'hydra' : info.hunter;
        if (markerEl.dataset.hunter !== leader) markerEl.dataset.hunter = leader;
        const fade = hydra?.presence ?? 0;
        if (hunter) {
          const opacity=fade===0 ? '' : String(1-fade);
          if (hunter.root.style.opacity!==opacity) hunter.root.style.opacity=opacity;
        }
        const mouth = fade < 1 ? hunter?.draw(chase,info.id,dt,width,screen.x,height-screen.y,speed,reduced,breath?.strength ?? 0) : undefined;
        const from = hydraLeads ? hydra?.mouth : mouth && {x:screen.x+mouth.x, y:screen.y+mouth.y};
        if (breath && from && breath.strength > .02) {
          flames ??= new FireBreath(surface.parentElement!,jet);
          const target = { x:screen.x, y:screen.y-lift-57 };
          if (flames.draw(width,height,from,target,breath,now,reduced)) runSound('fire',leader);
          burning = breath.hit;
        } else flames?.hide();
      } else flames?.hide();
      markerEl.toggleAttribute('data-burning', burning);
      const crouch = fallbackSprite ? .49*slide : 0;
      const stretch = airborne ? .048*Math.sin(Math.PI*air) : 0;
      const skid = fallbackSprite ? `rotate(${-17*slide}deg) skewX(${12*slide}deg)` : '';
      const swallowed = live && !fireHunter ? chase?.swallowed ?? 0 : 0;
      const visible = 1-swallowed;
      body.style.transform = `translateY(${-58*swallowed}px) scale(${visible}) translateY(${-lift}px) ${skid} scale(${1+.07*bounce-stretch*.5},${1-.08*bounce-crouch+stretch})`;
      markerEl.style.setProperty('--jump-lift', String(air));
      const action = info?.caughtMS ? 'caught' : impact>0 ? 'hit' : airborne ? 'jump' : slide>0 ? 'slide' : 'run';
      if (markerEl.dataset.action !== action) markerEl.dataset.action = action;
      if (live && wasLive && wasAirborne !== airborne) {
        playRunSound(airborne ? 'jump' : 'land');
        if (!airborne) runHaptic('land');
      }
      if (speed > .5 && moved > 0) {
        const next = stride + moved * Math.min(2.45, 1.25 + speed * .074) / speed;
        if (!airborne && !wasAirborne && slide < .12 && Math.floor(next * 2) !== Math.floor(stride * 2)) runSound('step');
        stride = next % 1;
      }
      wasAirborne = airborne;
      wasLive = live;
      const lateral = Math.max(-1, Math.min(1, (currentLane-lastLane)/(dt*9)));
      const look = .3*lateral;
      const facing = angleDelta(heading + look - bearing);
      const trick = airborne ? jumpTrick(elapsed) : undefined;
      if (actor && markerEl.dataset.fallback !== 'true') {
        const turnRate = angleDelta(heading - previousHeading) / dt;
        actor.draw(dt, facing, moved > 0 ? speed : 0, { phase: stride, air, turnRate, slide:poseSlide, impact, lateral, compression:bounce, spin:trick?.spin, reach:trick?.reach });
      } else {
        drawRunnerSprite(sprite, facing + (trick?.spin ?? 0), stride, moved > 0, air, character);
      }
      if (live && chase && chase.catchTime>=0 && !fireHunter) {
        capture ??= new CatchEffect(surface.parentElement!);
        capture.draw(chase,width,height,screen.x,screen.y,fallbackSprite ? undefined : canvas);
      } else if (capture) {
        capture.dispose();
        capture=undefined;
      }

      if ((mapped || !world || now-began>1600) && actorReady && warmFrames < 3 && ++warmFrames === 3) onReady(true);
      guide.update(path, requested, renderedMM / 1000, now, live && mapped);
      if (info) layer.draw(info,renderedMM,project,runnerPoint,lift,airborne);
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
      layer.clear();
      backup.replaceChildren();
      for (const puff of dust) puff.remove();
      body.remove();
      hunter?.root.remove();
      capture?.dispose();
      hydra?.dispose();
      flames?.dispose();
      weather?.dispose();
      nearbyRunners?.clear();
      canvas.removeEventListener('webglcontextlost', fallback);
      actor?.dispose();
      if (world?.getStyle() && world.getLayer(guide.id)) world.removeLayer(guide.id);
      if (world?.getStyle() && world.getLayer(jungle.id)) world.removeLayer(jungle.id);
      guide.clear();
      world?.remove();
    };
  }, [course, cycle, character, checkpoint, onReady, latest, pose, steering, jumpAt, slideAt, desiredLane, pickupOrigin, guide, jungle]);

  function consumeSwipe(event: PointerEvent<HTMLDivElement>) {
    const start = swipe.current;
    if (!start || start.id !== event.pointerId) return;
    const action = swipeAction(event.clientX - start.x, event.clientY - start.y);
    if (!action) return;
    swipe.current = undefined;
    if (action === 'jump') jump();
    else if (action === 'slide') slide();
    else {
      const side = action === 'left' ? -1 : 1;
      if (!course.room) steering.request(side);
      turn(side);
    }
  }

  return <div className="telegram-track" data-scene={scene} data-lane={latest.current?.state.lane ?? 1} aria-label="Real-world running map"
    style={{ '--scene-ground': scenes[scene].ground, '--scene-road': scenes[scene].road, '--telegram-sky-height': `${skyline * 100}%` } as React.CSSProperties}
    onPointerDown={event => {
      if (swipe.current || event.button !== 0) return;
      swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={consumeSwipe}
    onPointerUp={event => {
      // Some WebViews coalesce a fast flick into pointerdown and pointerup.
      consumeSwipe(event);
      if (swipe.current?.id !== event.pointerId) return;
      swipe.current = undefined;
      tapStreet.current?.({ x: event.clientX, y: event.clientY });
    }}
    onLostPointerCapture={event => {
      if (swipe.current?.id === event.pointerId) swipe.current = undefined;
    }}>
    <div className="telegram-real-map" ref={container} />
    <div ref={offline} className="runner-offline" aria-hidden="true" />
    <div ref={objects} className="runner-objects" />
    <div ref={player} className="telegram-map-runner runner-player" />
    <div className="telegram-map-sky" aria-hidden="true"><img src={sky} alt="" /></div>
    {map && <StreetScene map={map} runnerView forest={!course.room} />}
    {map && course.room && <BridgeDeck map={map} course={course} />}
  </div>;
}
