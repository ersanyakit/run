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

export function jumpTrick(ms: number) {
  const phase = clamp((ms - motion.anticipationMS) / (jumpDuration - motion.anticipationMS));
  return {
    spin: 2 * Math.PI * smooth((phase - .06) / .86),
    reach: smooth(phase / .22) * (1 - smooth((phase - .67) / .31)),
  };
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

// The server reports mm and mm/s. Integrate velocity between snapshots and
// reconcile position gradually so the arrival of a packet is not visible.
const fullSpeedSeconds = .24;
const coastSeconds = .24;
export const runSampleTimeoutMS = (fullSpeedSeconds + coastSeconds) * 1000;

function predictedSeconds(age: number) {
  if (age <= fullSpeedSeconds) return age;
  const coast = Math.min(coastSeconds, age - fullSpeedSeconds);
  return fullSpeedSeconds + coast * (1 - coast / (2 * coastSeconds));
}

export function moveRunDistance(distanceMM: number, sampleMM: number, speedMM: number, ageSeconds: number, dt: number) {
  // Turns and countdowns intentionally report zero pace.
  if (speedMM <= 0 || dt <= 0) return distanceMM;
  const predictedEnd = sampleMM + speedMM * predictedSeconds(ageSeconds);
  const baseline = speedMM * (predictedSeconds(ageSeconds) - predictedSeconds(ageSeconds - dt));
  const error = predictedEnd - distanceMM - baseline;
  const correction = error * (1 - Math.exp(-dt * 5));
  const limit = speedMM * dt * .24;
  const adjusted = baseline + Math.max(-limit, Math.min(limit, correction));
  // A late snapshot may put the runner ahead of the estimate. Ease back to
  // the server's pace without moving against the running direction.
  const horizon = sampleMM + speedMM * predictedSeconds(fullSpeedSeconds + coastSeconds);
  const step = Math.max(0, Math.min(adjusted, Math.max(baseline, predictedEnd - distanceMM), horizon - distanceMM));
  return distanceMM + step;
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
