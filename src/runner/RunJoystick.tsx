import { useEffect, useRef, type PointerEvent } from 'react';
import type { RunSteering } from './runnerPath';
import { stick, StickDrag } from './joystick';

interface Props {
  disabled: boolean;
  duel: boolean;
  steering: RunSteering;
  steer: (lane: number) => void;
  jump: () => void;
  turnBack: () => void;
}

interface Gesture {
  id: number;
  start: number;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  drag: StickDrag;
}

export function RunJoystick({ duel, disabled, steering, steer, jump, turnBack }: Props) {
  const gesture = useRef<Gesture | undefined>(undefined);
  const dial = useRef<HTMLSpanElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const compass = useRef<HTMLSpanElement>(null);
  const frame = useRef(0);

  function draw(g?: Gesture, amount = 1) {
    if (!dial.current || !knob.current || !compass.current) return;
    dial.current.style.transform = g ? `translate3d(${g.offsetX*amount}px,${g.offsetY*amount}px,0)` : '';
    knob.current.style.transform = g ? `translate3d(${g.drag.x*amount}px,${g.drag.y*amount}px,0)` : '';
    compass.current.style.opacity = g?.drag.active ? String(Math.min(1, g.drag.magnitude*2)*amount) : '0';
    if (g?.drag.active) compass.current.style.transform = `rotate(${g.drag.angle}rad)`;
  }

  function reset() {
    cancelAnimationFrame(frame.current);
    gesture.current = undefined;
    steering.touching = false;
    steering.cancel();
    draw();
  }

  useEffect(() => {
    if (disabled) reset();
    window.addEventListener('blur', reset);
    window.addEventListener('orientationchange', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('blur', reset);
      window.removeEventListener('orientationchange', reset);
      document.removeEventListener('visibilitychange', reset);
      reset();
    };
  }, [disabled, steering]);

  function move(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (disabled || !g || g.id !== event.pointerId) return;
    const { drag } = g;
    const wasReversing = drag.reversing, wasActive = drag.active;
    drag.sample(event.clientX - g.x, event.clientY - g.y);
    draw(g);
    if (drag.reversing) {
      if (!wasReversing) {
        steering.cancel();
        turnBack();
      }
    } else if (drag.active) {
      steering.move(drag.angle);
      steer(drag.lane);
    } else if (wasActive) {
      steering.cancel();
      steer(1);
    }
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (disabled || gesture.current || event.button !== 0) return;
    event.preventDefault();
    cancelAnimationFrame(frame.current);
    const rect = event.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width/2, cy = rect.top + rect.height/2;
    const dx = event.clientX-cx, dy = event.clientY-cy;
    const distance = Math.hypot(dx, dy);
    // Grab anywhere on the cap or just outside the ring to float the
    // origin under the thumb. A direct press on the rim still steers.
    const floating = distance <= rect.width*stick.grip || distance > rect.width/2;
    // Clamp only the drawing near a screen edge. The touch origin must
    // not shift or a stationary finger could command an unwanted turn.
    const reach = rect.width * (stick.travel + .20) + 2;
    const offsetX = floating ? Math.max(reach-cx, Math.min(dx, innerWidth*.55-cx-reach)) : 0;
    const offsetY = floating ? Math.min(dy, innerHeight-cy-reach) : 0;
    gesture.current = {
      id: event.pointerId, start: event.timeStamp,
      x: floating ? event.clientX : cx, y: floating ? event.clientY : cy,
      offsetX, offsetY, drag: new StickDrag(rect.width*stick.travel),
    };
    steering.touching = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    move(event);
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId || disabled) return;
    // A WebView may deliver the entire flick as a down/up pair.
    move(event);
    gesture.current = undefined;
    steering.touching = false;
    if (g.drag.tapped(event.timeStamp-g.start)) jump();
    else if (g.drag.active) steering.release(performance.now());

    // Return only the visual stick. Input is free for another drag immediately.
    const at = performance.now();
    function settle(now: number) {
      const t = Math.max(0, now-at)/stick.returnMS;
      if (t >= 1) return draw();
      draw(g, (1-t)**3);
      frame.current = requestAnimationFrame(settle);
    }
    frame.current = requestAnimationFrame(settle);
  }

  function cancel(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.id === event.pointerId) reset();
  }

  return <div className="telegram-joystick" role="group" tabIndex={disabled ? -1 : 0}
    aria-label={duel ? "Joystick. Pull down to slide. Tap to jump." : "Joystick. Hold toward a street to steer. Pull down to turn back. Tap the center to jump."}
    aria-disabled={disabled} onContextMenu={e => e.preventDefault()}
    onPointerDown={start} onPointerMove={move} onPointerUp={end}
    onPointerCancel={cancel} onLostPointerCapture={cancel}>
    <span ref={dial} className="telegram-stick-dial" aria-hidden="true">
      <svg viewBox="0 0 100 100" fill="none">
        <circle cx="50" cy="50" r="48" stroke="#ffe2a2" strokeOpacity=".72"/>
        <circle cx="50" cy="50" r="44" stroke="#e4f9ff" strokeOpacity=".46" strokeWidth="2.5" pathLength="64" strokeDasharray=".25 3.75"/>
        {[0,90,180,270].map(angle => <path key={angle} transform={`rotate(${angle} 50 50)`} d="M44 13L50 7L56 13L50 11Z" fill="#fff4cf"/>)}
      </svg>
      <span ref={compass} className="telegram-stick-compass" />
      <span ref={knob} className="telegram-stick-knob" />
    </span>
  </div>;
}
