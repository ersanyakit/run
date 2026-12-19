import { useEffect, useRef, type RefObject } from 'react';
import { getFruitBadge } from '../game/cropArt';
import type { RunState } from './api';

interface Props {
  lane: number;
  latest: RefObject<{ state: RunState; readAt: number } | undefined>;
  turn: (direction: number) => void;
}
export function RunTrack({ lane, latest, turn }: Props) {
  const track = useRef<HTMLCanvasElement>(null);
  const avatar = useRef<HTMLCanvasElement>(null);
  const swipe = useRef<number | undefined>(undefined);
  const hand = useRef(lane);
  hand.current = lane;
  useEffect(() => {
    const road = track.current!;
    const ctx = road.getContext('2d')!;
    let active = true, frame = 0, last = performance.now();
    let currentLane = 1, mm = 0, width = 0, height = 0, offset = 0;
    const images = new Map<string, HTMLImageElement>();
    let actor: Awaited<ReturnType<typeof import('../game/explorerModel').createExplorer>> | undefined;
    void import('../game/explorerModel').then(module => active ? module.createExplorer(avatar.current!) : undefined)
      .then(model => { if (active) actor = model; else model?.dispose(); })
      .catch(() => { if (active) road.parentElement?.setAttribute('data-avatar-fallback', 'true'); });
    const resize = new ResizeObserver(() => {
      width = road.clientWidth;
      height = road.clientHeight;
      const scale = Math.min(devicePixelRatio, 1.5);
      road.width = width * scale;
      road.height = height * scale;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    });
    resize.observe(road);
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (!width || !height) return;
      const dt = Math.min(.08, (now - last) / 1000);
      last = now;
      const info = latest.current;
      const desired = info ? info.state.mm + Math.min(300, now - info.readAt) * 8 : 0;
      mm += (desired - mm) * Math.min(1, dt * 12);
      const before = currentLane;
      currentLane += (hand.current - currentLane) * Math.min(1, dt * 13);
      offset += (currentLane - 1 - offset) * Math.min(1, dt * 3);
      const horizon = height * .40;
      const ground = height * .87;
      const perspective = (distance: number) => 1 / (1 + distance / 17);
      const project = (column: number, distance: number) => {
        const depth = perspective(distance);
        const bend = Math.sin((mm / 1000 + distance) * .016) * (1 - depth) * .15;
        return { x: width * (.5 + bend + (column - 1) * .255 * depth - offset * .032),
          y: horizon + (ground - horizon) * depth, depth };
      };
      const paint = (points: { x: number; y: number }[], color: string) => {
        ctx.beginPath();
        points.forEach(({ x,y }, i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
        ctx.closePath(); ctx.fillStyle = color; ctx.fill();
      };
      ctx.clearRect(0, 0, width, height);
      for (let segment = 29; segment >= 0; segment--) {
        const near = segment * 4 - (mm / 1000 % 4);
        const far = near + 4.03;
        const left = -0.56, right = 2.56;
        paint([project(left, near), project(right, near), project(right, far), project(left, far)],
          (segment + Math.floor(mm / 4000)) % 2 ? '#53452f' : '#594b34');
        for (const col of [left, right, .5, 1.5]) {
          const edge = col === left || col === right;
          if (!edge && (segment + Math.floor(mm / 4000)) % 2) continue;
          const size = edge ? .022 : .013;
          paint([project(col-size,near),project(col+size,near),project(col+size,far),project(col-size,far)],edge?'#bd9354':'#efbf7688');
        }
      }
      paint([project(-.56,-5),project(2.56,-5),project(2.56,-mm/1000%4),project(-.56,-mm/1000%4)], '#52452f');
      for (const drop of [...(info?.state.drops ?? [])].reverse()) {
        const distance = (drop.at - mm) / 1000;
        if (distance < -.3 || distance > 100) continue;
        const point = project(drop.lane, Math.max(0, distance));
        const size = Math.min(53, width * .14) * point.depth;
        let image = images.get(drop.variety);
        if (!image) { image = new Image(); image.src = getFruitBadge(drop.variety) ?? ''; images.set(drop.variety,image); }
        if (image.complete && image.naturalWidth) {
          ctx.shadowBlur = 11;
          ctx.shadowColor = '#ffcf79';
          ctx.drawImage(image,point.x-size/2,point.y-size,size,size);
          ctx.shadowBlur = 0;
        }
      }
      const foot = project(currentLane, 0);
      const person = avatar.current;
      if (person) {
        person.style.left = foot.x + 'px';
        person.style.top = foot.y + 'px';
      }
      ctx.beginPath(); ctx.ellipse(foot.x,foot.y,19,6,0,0,2*Math.PI); ctx.fillStyle='#120e0880'; ctx.fill();
      actor?.draw(dt, (currentLane - before) * 3, info ? 8 : 0);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      resize.disconnect();
      actor?.dispose();
    };
  }, [latest]);
  return <div className="telegram-track" aria-label="Üç şeritli koşu parkuru"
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
    <canvas ref={track} className="telegram-road" />
    <canvas ref={avatar} className="telegram-avatar" />
  </div>;
}
