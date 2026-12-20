import timing from '../../backend/motion.json';

export const motion = timing;
export const jumpDuration = motion.jumpMS;
export const defaultSlideDuration = motion.slideMS;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (value: number) => {
  const t = clamp(value);
  return t*t*(3-2*t);
};

export function jumpLift(ms: number) {
  const t = clamp((ms-motion.anticipationMS)/(jumpDuration-motion.anticipationMS));
  const u = (2*t-1)**2;
  // Keep the ballistic arc, soften gravity around the apex.
  return (1-u)*(1+.18*u);
}

export function compression(ms: number) {
  if (ms >= 0 && ms < 2*motion.anticipationMS) return .62*Math.sin(Math.PI*ms/(2*motion.anticipationMS));
  const settle = (ms-jumpDuration)/motion.landingMS;
  return settle >= 0 && settle < 1 ? Math.sin(Math.PI*settle) : 0;
}

export function slideBlend(ms: number, duration: number) {
  return smooth(ms/motion.slideEnterMS)*smooth((duration-ms)/motion.slideExitMS);
}

// Integrate a speed-limited approach and its exponential braking tail exactly.
// Even a long frame crossing the braking point consumes just its remaining time.
export function moveLane(lane: number, target: number, dt: number) {
  const distance = Math.abs(target-lane);
  const speed = 1600/motion.laneMS;
  const tail = .31;
  const cruising = Math.min(dt, Math.max(0, distance-tail)/speed);
  const remaining = (distance-cruising*speed)*Math.exp(-(dt-cruising)*speed/tail);
  return remaining < .001 ? target : target + Math.sign(lane-target)*remaining;
}

export function bufferDelay(now: number, jumpAt: number, slideAt: number, duration: number, action: 'jump' | 'slide' = 'slide') {
  // Jump takes priority over a skid. Repeats still respect the normal buffer.
  const delay = Math.max(0, jumpAt+jumpDuration-now, action === 'jump' ? 0 : slideAt+duration-now);
  return delay <= motion.bufferMS ? delay : undefined;
}

export class FollowCamera {
  x = 0;
  y = 0;
  pitch = 0;
  step(dt: number, lane: number, air: number, landing: number, slide: number, speed: number) {
    const mix = 1-Math.exp(-dt/motion.cameraSeconds);
    const pace = clamp((speed-8)/7.5);
    this.x += ((1-lane)*8-this.x)*mix;
    this.y += (air*18-slide*10+pace*4-this.y)*mix;
    this.pitch += (slide*1.6-air*.7+pace*.85-this.pitch)*mix;
    return this.y - landing*5;
  }
}

export function swipeAction(dx: number, dy: number) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < motion.swipePX) return;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'jump' : 'slide';
}
