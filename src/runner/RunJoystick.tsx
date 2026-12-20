import { useEffect, useRef, type PointerEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import type { RunSteering } from './runnerPath';

interface Props {
  disabled: boolean;
  duel: boolean;
  steering: RunSteering;
  steer: (lane: number) => void;
  jump: () => void;
  turnBack: () => void;
}

export function RunJoystick({ duel, disabled, steering, steer, jump, turnBack }: Props) {
  const gesture = useRef<{ id: number; x: number; y: number; steered: boolean; reversing: boolean } | undefined>(undefined);
  const knob = useRef<HTMLSpanElement>(null);

  function moveKnob(x: number, y: number) {
    knob.current?.style.setProperty('--stick-x', x + 'px');
    knob.current?.style.setProperty('--stick-y', y + 'px');
  }

  function reset() {
    gesture.current = undefined;
    moveKnob(0, 0);
    steering.cancel();
  }

  useEffect(() => {
    if (disabled) reset();
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
      steering.cancel();
    };
  }, [disabled, steering]);

  function move(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (disabled || !current || current.id !== event.pointerId) return;
    const x = event.clientX - current.x, y = event.clientY - current.y;
    const distance = Math.hypot(x, y);
    const scale = distance > 32 ? 32 / distance : 1;
    moveKnob(x * scale, y * scale);
    if (distance < (current.steered ? 9 : 15)) {
      current.reversing = false;
      if (current.steered) {
        steering.cancel();
        steer(1);
      }
      return;
    }
    current.steered = true;
    const angle = Math.atan2(x, -y);
    if (Math.abs(angle) > (current.reversing ? 2.32 : 2.6)) {
      steering.cancel();
      if (!current.reversing) turnBack();
      current.reversing = true;
    } else {
      current.reversing = false;
      steering.move(angle);
      const lateral = Math.sin(angle);
      if (Math.abs(lateral) > .54) steer(lateral < 0 ? 0 : 2);
      else if (Math.abs(lateral) < .32) steer(1);
    }
  }

  return <div className="telegram-joystick" role="group" tabIndex={disabled ? -1 : 0}
    aria-label={duel ? "Joystick. Pull down to slide. Tap to jump." : "Joystick. Hold toward a street to steer. Pull down to turn back. Tap the center to jump."}
    aria-disabled={disabled}
    onPointerDown={event => {
      if (disabled || gesture.current || event.button !== 0) return;
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      gesture.current = { id: event.pointerId, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, steered: false, reversing: false };
      event.currentTarget.setPointerCapture(event.pointerId);
      move(event);
    }}
    onPointerMove={move}
    onPointerUp={event => {
      const current = gesture.current;
      if (!current || current.id !== event.pointerId || disabled) return;
      if (!current.steered) jump();
      else steering.release(performance.now());
      gesture.current = undefined;
      moveKnob(0, 0);
    }}
    onPointerCancel={event => { if (gesture.current?.id === event.pointerId) reset(); }}
    onLostPointerCapture={event => {
      if (gesture.current?.id === event.pointerId) reset();
    }}>
    <ArrowUp className="telegram-stick-up" size={18} aria-hidden="true" />
    <ArrowLeft className="telegram-stick-left" size={18} aria-hidden="true" />
    <ArrowRight className="telegram-stick-right" size={18} aria-hidden="true" />
    <ArrowDown className="telegram-stick-down" size={18} aria-hidden="true" />
    <span ref={knob} className="telegram-stick-knob" />
  </div>;
}
