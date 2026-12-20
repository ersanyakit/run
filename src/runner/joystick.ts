// Distances are fractions of the measured stick travel, not screen pixels.
export const stick = {
  travel: .415, grip: .21, engage: .235, release: .14,
  side: .30, center: .17, down: .52, tapMS: 260, returnMS: 145,
};

export class StickDrag {
  x = 0;
  y = 0;
  angle = 0;
  magnitude = 0;
  lane = 1;
  active = false;
  moved = false;
  reversing = false;

  constructor(readonly radius: number) {}

  sample(dx: number, dy: number) {
    const length = Math.hypot(dx, dy);
    const scale = this.radius / Math.max(this.radius, length);
    this.x = dx * scale;
    this.y = dy * scale;
    this.magnitude = Math.min(1, length / this.radius);
    this.active = this.magnitude >= (this.active ? stick.release : stick.engage);
    if (!this.active) {
      this.lane = 1;
      this.reversing = false;
      return;
    }
    this.moved = true;
    this.angle = Math.atan2(dx, -dy);
    // Pulling back must be deliberate. Widen the cone once engaged so
    // small thumb oscillations cannot trigger a second U-turn or slide.
    this.reversing = this.y / this.radius >= (this.reversing ? .25 : stick.down)
      && Math.abs(this.angle) > (this.reversing ? 2.32 : 2.6);
    if (this.reversing) return;
    const lateral = Math.abs(this.x) / this.radius;
    const bearing = Math.abs(dx) / length;
    if (lateral >= stick.side && bearing > .52) this.lane = dx < 0 ? 0 : 2;
    else if (lateral < stick.center || bearing < .31 || (this.lane - 1) * dx < 0) this.lane = 1;
  }

  tapped(ms: number) {
    return !this.moved && ms <= stick.tapMS;
  }
}
