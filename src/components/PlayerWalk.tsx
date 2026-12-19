import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { Download, Footprints, LocateFixed, Navigation, Pause, Play, X, Zap } from 'lucide-react';
import { Marker, type Map as WorldMap, type MapMouseEvent } from 'maplibre-gl';
import { EXPLORER_ZOOM, FAST_RUN_SPEED, MAX_TRAVEL_FRAME_SECONDS, travelPace, walkDelta } from '../game/walking';
import { getFruitBadge } from '../game/cropArt';
import { PEPPERS, PepperVariety } from '../game/peppers';
import { PepperRun, type RunPepper } from '../game/runPeppers';
import { loadStreetLines } from '../game/farmLandData';
import { angleDelta, azimuth, distance as gap, Streets, StreetWalker } from '../game/streets';
import type { VillageArena, VillagePoint } from '../game/village';
import './PlayerWalk.css';

const radians = Math.PI / 180;
const guide = 'Bir yola dokun veya kumandayı kullan';
const directions: Record<string, number[]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export function PlayerWalk({ map, village, close, arenas, pepperRun }: { map: WorldMap; arenas: VillageArena[]; pepperRun: RefObject<PepperRun | undefined>; village?: VillagePoint; close: () => void }) {
  const [running, setRunning] = useState(false);
  const autoRun = useRef(false);
  const pendingTurn = useRef<number | undefined>(undefined);
  const gestureStart = useRef<{ x: number; y: number } | undefined>(undefined);
  const score = useRef<HTMLDivElement>(null);
  const effects = useRef<HTMLDivElement>(null);
  const [boosted, setBoosted] = useState(false);
  const boost = useRef(false);
  const [pepperCount, setPepperCount] = useState(() => pepperRun.current?.pickups.size ?? 0);
  const [gps, setGps] = useState(false);
  const [message, setMessage] = useState('Gezgin hazırlanıyor…');
  const [distance, setDistance] = useState(0);
  const input = useRef({ x: 0, y: 0 });
  const gpsActive = useRef(false);
  const position = useRef<VillagePoint>(map.getCenter());
  const start = useRef(village);
  const walker = useRef<StreetWalker | undefined>(undefined);
  const locate = useRef<(p: VillagePoint, maxGap?: number) => void>(() => {});
  const sites = useRef(arenas);
  const follow = useRef(true);
  useEffect(() => {
    if (sites.current === arenas) return;
    sites.current = arenas;
    const actor = walker.current;
    if (!actor) return;
    const { origin, lines } = actor.streets;
    actor.stop();
    actor.streets = new Streets(origin, lines, arenas);
    if (!actor.streets.nearest(actor.position, .0001)) locate.current(actor.position, 5);
  }, [arenas]);
  const toggleRun = (enabled: boolean) => {
    pendingTurn.current = undefined;
    gestureStart.current = undefined;
    autoRun.current = enabled;
    setRunning(enabled);
    walker.current?.stop();
    if (!enabled) {
      boost.current = false;
      setBoosted(false);
    }
    if (enabled) {
      pepperRun.current ??= new PepperRun();
      follow.current = true;
    }
  };
  const stick = useRef<HTMLButtonElement>(null);
  const exit = useRef(close);
  exit.current = close;
  const resetStick = () => {
    input.current = { x: 0, y: 0 };
    stick.current?.style.removeProperty('--stick-x');
    stick.current?.style.removeProperty('--stick-y');
  };
  const drag = (e: PointerEvent<HTMLButtonElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left - box.width / 2;
    const y = e.clientY - box.top - box.height / 2;
    const scale = Math.max(1, Math.hypot(x, y) / 34);
    input.current = { x: x / (scale * 34), y: y / (scale * 34) };
    e.currentTarget.style.setProperty('--stick-x', x / scale + 'px');
    e.currentTarget.style.setProperty('--stick-y', y / scale + 'px');
  };

  useEffect(() => {
    gpsActive.current = gps;
    if (!gps) return;
    toggleRun(false);
    resetStick();
    let active = true;
    let watch: number | undefined;
    const fail = (error?: GeolocationPositionError) => {
      if (!active) return;
      // Browsers can report a temporary loss of signal immediately before a valid fix.
      if (error && error.code !== error.PERMISSION_DENIED) {
        setMessage('GPS sinyali bekleniyor. Kumanda için GPS’i kapat.');
        return;
      }
      setGps(false);
      setMessage('Konum alınamadı. Kumandayla yürüyebilirsin.');
    };
    if (!navigator.geolocation) { fail(); return; }
    setMessage('Konum bekleniyor…');
    let previous: VillagePoint | undefined;
    let firstFix = true;
    watch = navigator.geolocation.watchPosition(({ coords }) => {
      if (!active) return;
      if (Math.abs(coords.latitude) > 85 || coords.accuracy > 60) {
        setMessage('GPS sinyali zayıf. Daha hassas konum bekleniyor.');
        return;
      }
      const point = { lng: coords.longitude, lat: coords.latitude };
      if (previous && gap(previous, point) < Math.max(1.5, coords.accuracy * .25)) return;
      previous = point;
      follow.current = true;
      if (firstFix || !walker.current) {
        firstFix = false;
        locate.current(point, 60);
      } else if (walker.current.goTo(point, Math.min(coords.accuracy + 5, 30))) {
        setMessage('GPS açık · ±' + Math.round(coords.accuracy) + ' m');
      } else {
        walker.current.stop();
        setMessage('GPS açık · Bağlantılı bir yol bekleniyor');
      }
    }, fail, { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 });
    return () => {
      active = false;
      navigator.geolocation.clearWatch(watch);
      walker.current?.stop();
    };
  }, [map, gps]);

  useEffect(() => {
    const initial = { pitch: map.getPitch(), bearing: map.getBearing(), zoom: map.getZoom(), padding: map.getPadding() };
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canvas = document.createElement('canvas');
    const holder = document.createElement('div');
    holder.className = 'farm-walker';
    holder.setAttribute('aria-label', 'Karakterim');
    const ring = document.createElement('span');
    holder.append(ring, canvas);
    holder.hidden = true;
    const marker = new Marker({ element: holder }).setLngLat(position.current).addTo(map);
    const keys = new Set<string>();
    let active = true;
    let actor: Awaited<ReturnType<typeof import('../game/explorerModel').createExplorer>> | undefined;
    void import('../game/explorerModel').then(module => active ? module.createExplorer(canvas) : undefined).then(model => {
      if (!active) return model?.dispose();
      actor = model;
      if (walker.current && !gpsActive.current) setMessage(guide);
    }).catch(() => { if (active) setMessage('Karakter yüklenemedi. Yürüyüşü yeniden aç.'); });
    const site = start.current;
    let revision = 0;
    let loading = false;
    let retryAt = 0;
    let cameraTurn = false;
    let velocity = 0;
    const load = async (origin: VillagePoint, maxGap = 350, extend = false) => {
      const request = ++revision;
      loading = true;
      if (!extend) {
        setMessage('Yakındaki yollar aranıyor…');
        walker.current = undefined;
        holder.hidden = true;
      }
      try {
        const network = new Streets(origin, await loadStreetLines(origin), sites.current);
        if (!active || revision !== request) return;
        if (extend) {
          const player = walker.current;
          if (player && network.nearest(player.position, .0001)) player.streets = network;
          return;
        }
        const fix = network.nearest(origin, maxGap);
        if (!fix) {
          setMessage(gpsActive.current ? 'GPS açık · Yakında yol bulunamadı' : 'Yakında yol yok. Haritada bir sokağa dokun.');
          return;
        }
        const bearing = map.getBearing() * radians;
        const ahead = network.steer(fix.point, bearing);
        const heading = ahead ? azimuth(fix.point, ahead.target) : bearing;
        position.current = fix.point;
        walker.current = new StreetWalker(network, fix.point, heading);
        marker.setLngLat(fix.point);
        holder.hidden = false;
        follow.current = true;
        cameraTurn = false;
        velocity = 0;
        map.easeTo({ center: fix.point, zoom: EXPLORER_ZOOM, bearing: heading / radians, pitch: 74,
          padding: { left: 0, right: 0, top: Math.round(map.getContainer().clientHeight * .31), bottom: 0 },
          duration: reducedMotion ? 0 : 550 });
        setMessage(gpsActive.current ? 'GPS açık · Yola bağlandı' : actor ? guide : 'Gezgin hazırlanıyor…');
      } catch {
        if (active && revision === request && !extend) setMessage('Yol verisi alınamadı. Tekrar denemek için haritaya dokun.');
      } finally {
        if (revision === request) { loading = false; retryAt = performance.now() + 4000; }
      }
    };
    locate.current = load;
    void load(position.current);
    const keyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey ||
        (e.target as HTMLElement)?.closest?.('input,select,textarea,[contenteditable]')) return;
      if (e.code === 'Escape') { e.stopImmediatePropagation(); exit.current(); return; }
      if (gpsActive.current || !directions[e.code]) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (autoRun.current && !e.repeat && directions[e.code][0]) {
        pendingTurn.current = directions[e.code][0] * Math.PI / 2;
      }
      keys.add(e.code);
    };
    const keyUp = (e: KeyboardEvent) => { keys.delete(e.code); };
    const stop = () => { keys.clear(); resetStick(); toggleRun(false); velocity = 0; };
    const container = map.getContainer();
    const surface = container.parentElement!;
    let horizon = 0;
    const sky = () => {
      const pitch = map.getPitch() * radians;
      const focal = container.clientHeight / (2 * Math.tan(map.getVerticalFieldOfView() * radians / 2));
      horizon = Math.max(0, .5 * (container.clientHeight + (map.getPadding().top ?? 0)) - focal / Math.tan(pitch));
      surface.style.setProperty('--walk-horizon', horizon + 'px');
      surface.style.setProperty('--walk-haze', String(Math.min(1, horizon / 100)));
    };
    map.on('pitch', sky);
    map.on('resize', sky);
    sky();
    const tap = (e: MapMouseEvent) => {
      if (!gpsActive.current && Math.abs(e.lngLat.lat) < 85) {
        if (!walker.current) { void load(e.lngLat, 5); return; }
        if (e.point.y < horizon * .85) return;
        if (autoRun.current) toggleRun(false);
        if (!walker.current.goTo(e.lngLat)) {
          walker.current.stop();
          setMessage('Yalnızca yollarda yürüyebilirsin. Bir yola dokun.');
          return;
        }
        setMessage(guide);
        follow.current = true;
      }
    };
    const pan = () => { follow.current = false; };
    const hide = () => {
      if (document.hidden) {
        stop();
        if (gpsActive.current) { setGps(false); setMessage('GPS durduruldu.'); }
      }
    };
    map.on('click', tap);
    map.on('dragstart', pan);
    window.addEventListener('keydown', keyDown, true);
    window.addEventListener('keyup', keyUp, true);
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', hide);
    const pepperMarkers = new Map<string, Marker>();
    let drops: RunPepper[] = [];
    const lastSeen = new Map<string, number>();
    const occluded = new Map<string, boolean>();
    let lastVisibilityCheck = -Infinity;
    let dropCenter: VillagePoint | undefined;
    let dropNetwork: Streets | undefined;
    const clearPeppers = () => {
      pepperMarkers.forEach(marker => marker.remove());
      pepperMarkers.clear();
      lastSeen.clear();
      occluded.clear();
      lastVisibilityCheck = -Infinity;
      drops = [];
      dropCenter = undefined;
    };
    const showPeppers = (player: StreetWalker, run: PepperRun, now: number) => {
      if (now - lastVisibilityCheck >= 90) {
        lastVisibilityCheck = now;
        occluded.clear();
      }
      if (!dropCenter || dropNetwork !== player.streets || gap(player.position, dropCenter) >= 12) {
        dropCenter = player.position;
        dropNetwork = player.streets;
        drops = run.nearby(player.streets, player.position);
      }
      const bearing = map.getBearing() * radians;
      const eastward = Math.sin(bearing), northward = Math.cos(bearing);
      const screenPosition = (drop: RunPepper) => {
        if (!run.available(drop)) return;
        const { east, north } = walkDelta(player.position, drop.point);
        const ahead = east * eastward + north * northward;
        const lateral = east * northward - north * eastward;
        if (ahead <= .4 || Math.abs(lateral) > ahead * .85) return;
        const screen = map.project(drop.point);
        if (screen.x < 22 || screen.x > container.clientWidth - 22
          || screen.y < horizon + 22 || screen.y > container.clientHeight - 75) return;
        if (!occluded.has(drop.id)) {
          const buildings = map.getLayer('walk-buildings') ? ['walk-buildings'] : [];
          if (map.getLayer('walk-arenas')) buildings.push('walk-arenas');
          occluded.set(drop.id, !!buildings.length && !!map.queryRenderedFeatures(screen, { layers: buildings }).length);
        }
        if (occluded.get(drop.id)) return;
        return screen;
      };
      const nearby = drops.slice().sort((a, b) => gap(player.position, a.point) - gap(player.position, b.point));
      const visibleDrops: RunPepper[] = [];
      const occupied: { x: number; y: number }[] = [];
      for (const drop of nearby) {
        const screen = screenPosition(drop);
        if (!screen || occupied.some(point => Math.abs(point.x - screen.x) < 47 && Math.abs(point.y - screen.y) < 47)) continue;
        visibleDrops.push(drop);
        occupied.push(screen);
        if (visibleDrops.length === 8) break;
      }
      for (const [id, seen] of lastSeen) if (now - seen > 300) lastSeen.delete(id);
      const visible = new Set(visibleDrops.map(drop => drop.id));
      for (const [id, pickupMarker] of pepperMarkers) {
        if (visible.has(id)) continue;
        pickupMarker.remove();
        pepperMarkers.delete(id);
      }
      for (const drop of visibleDrops) {
        lastSeen.set(drop.id, now);
        if (pepperMarkers.has(drop.id)) continue;
        const element = document.createElement('div');
        element.className = 'walk-pepper';
        element.setAttribute('aria-label', PEPPERS[drop.variety].name);
        const image = document.createElement('img');
        image.src = getFruitBadge(drop.variety) ?? '';
        image.alt = '';
        element.append(image);
        pepperMarkers.set(drop.id, new Marker({ element, offset: [0, -13] }).setLngLat(drop.point).addTo(map));
      }
    };
    const animatePepper = (pickup: RunPepper, source?: Marker) => {
      const target = score.current;
      const layer = effects.current;
      if (!target || !layer) return;
      target.animate(
        [{ boxShadow: '0 0 13px #ffd576' }, { boxShadow: '0 0 0 #ffd57600' }],
        { duration: 340, delay: reducedMotion ? 0 : 285 },
      );
      if (reducedMotion) return;
      const bounds = layer.getBoundingClientRect();
      const scoreBox = target.getBoundingClientRect();
      const projected = map.project(pickup.point);
      const markerBox = source?.getElement().getBoundingClientRect();
      const x = markerBox ? markerBox.x + markerBox.width / 2 - bounds.x : projected.x;
      const y = markerBox ? markerBox.y + markerBox.height / 2 - bounds.y : projected.y;
      const dx = scoreBox.left + 22 - bounds.x - x;
      const dy = scoreBox.top + scoreBox.height / 2 - bounds.y - y;
      const fruit = document.createElement('img');
      fruit.src = getFruitBadge(pickup.variety) ?? '';
      fruit.alt = '';
      fruit.className = 'walk-pepper-flight';
      fruit.style.left = x + 'px';
      fruit.style.top = y + 'px';
      layer.append(fruit);
      const flight = fruit.animate([
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
        { transform: 'translate(-50%, -50%) translateY(-22px) rotate(-12deg) scale(1.22)', offset: .24 },
        { transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(.35)`, opacity: .2 },
      ], { duration: 415, easing: 'cubic-bezier(.22,.66,.37,1)', fill: 'forwards' });
      void flight.finished.then(() => fruit.remove(), () => fruit.remove());
    };
    let frame = 0, last = performance.now(), metres = 0, moving = false;
    let turnUntil = 0;
    let collecting = false;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const player = walker.current;
      if (!player || !actor || now - last < (moving ? 12 : 32)) return;
      const dt = Math.min(MAX_TRAVEL_FRAME_SECONDS, (now - last) / 1000);
      last = now;
      if (document.querySelector('dialog[open]')) { stop(); return; }
      let { x, y } = input.current;
      for (const code of keys) { x += directions[code][0]; y += directions[code][1]; }
      const bearing = map.getBearing() * radians;
      const strength = Math.min(1, Math.hypot(x, y));
      const auto = autoRun.current && !gpsActive.current;
      if (!auto) turnUntil = 0;
      const turningBack = auto && now < turnUntil;
      const manual = !gpsActive.current && strength > .12;
      const direction = manual ? Math.atan2(x, -y) : auto ? 0 : undefined;
      if (manual) follow.current = true;
      const targetPace = auto && boost.current
        ? FAST_RUN_SPEED
        : travelPace(manual && !auto ? strength : undefined, gpsActive.current);
      const turnAmount = Math.abs(angleDelta(player.heading - bearing));
      const cornerFactor = 1 - .38 * Math.min(1, Math.max(0, (turnAmount - .25) / 1.1));
      const pace = reducedMotion || gpsActive.current ? targetPace : targetPace * cornerFactor;
      const acceleration = velocity < pace ? 17 : 31;
      velocity += Math.max(-acceleration * dt, Math.min(acceleration * dt, pace - velocity));
      const course = auto && !manual ? player.heading : bearing;
      const run = !gpsActive.current && (auto || (collecting && velocity >= 3.5))
        ? (pepperRun.current ??= new PepperRun()) : undefined;
      if (!run && (pepperMarkers.size || dropCenter)) clearPeppers();
      const eligible = run ? drops.filter(drop => now - (lastSeen.get(drop.id) ?? -Infinity) <= 300) : [];
      const travelled = player.advance(turningBack ? 0 : dt * velocity, course, direction, auto, (from, to) => {
        const session = pepperRun.current ??= new PepperRun();
        const accepted = run?.collect(eligible, from, to, player.streets) ?? [];
        session.markPassage(from, to);
        if (!accepted.length) return;
        for (const pickup of accepted) {
          const source = pepperMarkers.get(pickup.id);
          animatePepper(pickup, source);
          source?.remove();
          pepperMarkers.delete(pickup.id);
        }
        setPepperCount(session.pickups.size);
      }, auto ? () => {
        const turn = pendingTurn.current;
        pendingTurn.current = undefined;
        if (turn !== undefined) setMessage('Koşu açık · Kavşakta yön ver');
        return turn;
      } : undefined);
      moving = travelled > 0;
      collecting = moving;
      if (player.turnedBack) {
        pendingTurn.current = undefined;
        setMessage('Koşu açık · Kavşakta yön ver');
        turnUntil = now + 320;
        velocity = 0;
        cameraTurn = true;
      }
      if (!moving) {
        velocity = 0;
        if (auto && !turningBack && !player.turnedBack) {
          toggleRun(false);
          setMessage('Yol bitti. Devam etmek için yön değiştir.');
        }
      }
      if (moving) {
        position.current = player.position;
        marker.setLngLat(player.position);
        if (Math.floor(metres + travelled) !== Math.floor(metres)) setDistance(Math.floor(metres + travelled));
        metres += travelled;
        cameraTurn = !reducedMotion;
        if (!loading && now > retryAt && gap(player.streets.origin, player.position) > 285) void load(player.position, 0, true);
      }
      if (follow.current && (moving || cameraTurn)) {
        const delta = angleDelta(player.heading - bearing);
        const turnSpeed = now < turnUntil ? 5.5 : 1.6;
        const turn = cameraTurn ? Math.sign(delta) * Math.min(turnSpeed * dt, Math.abs(delta) * (1 - Math.exp(-5 * dt))) : 0;
        if (Math.abs(delta) < .002) cameraTurn = false;
        map.jumpTo({ center: player.position, bearing: (bearing + turn) / radians });
      }
      if (run) showPeppers(player, run, now);
      const lift = actor.draw(dt, player.heading - map.getBearing() * radians, travelled / dt);
      ring.style.opacity = String(1 - lift * .45);
      ring.style.scale = String(1 + lift * .25);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      active = false;
      walker.current = undefined;
      cancelAnimationFrame(frame);
      clearPeppers();
      actor?.dispose();
      marker.remove();
      window.removeEventListener('keydown', keyDown, true);
      window.removeEventListener('keyup', keyUp, true);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', hide);
      map.off('pitch', sky);
      map.off('resize', sky);
      surface.style.removeProperty('--walk-horizon');
      surface.style.removeProperty('--walk-haze');
      map.off('click', tap);
      map.off('dragstart', pan);
      if (map.getContainer()?.isConnected) {
        map.jumpTo({ ...initial, center: site ?? position.current });
      }
    };
  }, [map, pepperRun]);

  const downloadRun = () => {
    const run = pepperRun.current;
    if (!run?.pickups.size) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(run.receipt(), null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'habafarm-kosu-kaydi.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <section className="walk-panel" aria-label="Karakter kontrolü">
    {running && <div className="walk-turn-surface" aria-hidden="true"
      onPointerDown={event => {
        if (!event.isPrimary) return;
        gestureStart.current = { x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerCancel={() => { gestureStart.current = undefined; }}
      onPointerUp={event => {
        if (!event.isPrimary) return;
        const origin = gestureStart.current;
        gestureStart.current = undefined;
        if (!origin) return;
        const dx = event.clientX - origin.x;
        const dy = event.clientY - origin.y;
        if (Math.abs(dx) < 32 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
        pendingTurn.current = Math.sign(dx) * Math.PI / 2;
        setMessage(dx < 0 ? 'Sonraki kavşakta sola dön' : 'Sonraki kavşakta sağa dön');
      }}
    />}
    <div className="walk-pepper-effects" ref={effects} aria-hidden="true" />
    <div className="walk-status"><Footprints size={20} /><strong>{distance} m</strong><span role="status">{message}</span></div>
    <div className="walk-pepper-score" ref={score} aria-label="Koşu skoru">
      <img src={getFruitBadge(PepperVariety.Kapia)} alt="" />
      <strong>{pepperCount} biber</strong>
      {pepperCount > 0 && <button type="button" onClick={downloadRun} aria-label="Koşu kaydını indir"><Download size={16} /></button>}
    </div>
    {!gps && <button className="walk-stick" type="button" ref={stick} aria-label="Yön kumandası"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }}
      onPointerMove={drag} onPointerUp={resetStick} onLostPointerCapture={resetStick} onPointerCancel={resetStick}>
      <i /><span>W A S D</span>
    </button>}
    <div className="walk-actions">
      {running && <button type="button" aria-pressed={boosted} onClick={() => {
        boost.current = !boost.current;
        setBoosted(boost.current);
      }}><Zap size={17} />{boosted ? 'Normal hız' : 'Hızlan'}</button>}
      {!gps && <button type="button" aria-pressed={running}
        disabled={!walker.current}
        onClick={() => {
          toggleRun(!running);
          setMessage(running ? guide : 'Koşu açık · Dönmek için kaydır veya yön ver');
        }}>
        {running ? <Pause size={17} /> : <Play size={17} />}
        {running ? 'Dur' : 'Koş'}
      </button>}
      <button type="button" onClick={() => { follow.current = true; map.easeTo({ center: position.current, zoom: EXPLORER_ZOOM, pitch: 74, duration: 350 }); }}
        aria-label="Karaktere odaklan"><LocateFixed size={21} /></button>
      <button type="button" aria-pressed={gps} onClick={() => {
        if (gps) setMessage('Kumanda açık');
        setGps(!gps);
      }}><Navigation size={16} />GPS</button>
      <button type="button" onClick={close}><X size={17} />Bitir</button>
    </div>
  </section>;
}
