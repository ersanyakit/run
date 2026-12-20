import { walkStep } from '../game/walking';
import { angleDelta, azimuth, distance, Streets, StreetWalker } from '../game/streets';
import type { VillagePoint } from '../game/village';
import { pointAlong, type Course } from './course';

// Let the camera settle before a held stick selects a second exit.
// A new deflection or a reversal of the stick takes effect immediately.
export class RunSteering {
  private angle?: number;
  private expires = 0;
  private held = false;
  private taken?: number;
  private repeatAt = 0;

  move(angle: number) {
    if (!this.held || (this.taken !== undefined && Math.abs(angleDelta(angle - this.taken)) > .48)) {
      this.taken = undefined;
    }
    this.angle = angle;
    this.held = true;
  }

  request(side: number) {
    this.move(side * Math.PI / 2);
    this.release(performance.now());
  }

  release(now: number) {
    this.held = false;
    this.expires = now + 3200;
  }

  cancel() {
    this.angle = this.taken = undefined;
    this.held = false;
  }

  // A stationary thumb still owns the controls, even with no route selected.
  touching = false;
  get active() { return this.held || this.touching; }

  direction(now: number) {
    if (this.taken !== undefined && (!this.held || now < this.repeatAt)) return undefined;
    if (!this.held && now >= this.expires) return undefined;
    return this.angle;
  }

  consume(now: number) {
    this.taken = this.angle;
    this.repeatAt = now + 650;
  }
}

type Junction = { point: VillagePoint; heading: number; exits: VillagePoint[] };

function chooseExit(junction: Junction, angle: number) {
  const offset = (exit: VillagePoint) => angleDelta(azimuth(junction.point, exit) - junction.heading);
  // Skip a right-only branch while waiting for a left, and vice versa.
  const exits = junction.exits.filter(exit => Math.abs(angle) < .45 ||
    (Math.sign(angle) * offset(exit) > .28 && Math.abs(offset(exit)) < 2.97));
  return exits.sort((a, b) => Math.abs(offset(a) - angle) - Math.abs(offset(b) - angle))[0];
}

// Walker exits are graph vertices. Look through bends and short cul-de-sacs
// without snapping to the nearest road again at every vertex.
function throughRoad(from: VillagePoint, exit: VillagePoint) {
  const pending = [{from, exit, length:0}];
  const visited = new Set<VillagePoint>();
  while (pending.length && visited.size < 96) {
    const edge = pending.pop()!;
    if (visited.has(edge.exit)) continue;
    visited.add(edge.exit);
    const length = edge.length + distance(edge.from,edge.exit);
    if (length >= 110) return true;
    const links = (edge.exit as VillagePoint & { links?: Set<VillagePoint> }).links;
    if (!links) continue;
    for (const next of links) {
      if (distance(next,edge.from) < .05 || distance(next,from) < .05) continue;
      pending.push({from:edge.exit,exit:next,length});
    }
  }
  return false;
}

export class RunnerPath {
  private readonly solo: boolean;
  private deadEnd = false;
  private bridging = false;

  get betweenStreets() { return this.bridging; }
  private walker: StreetWalker;
  private lastJunction?: Junction;
  private returning?: Junction;
  // Remember automatic exits so the straightest edge cannot trap a runner
  // on a ring. Forecasts get their own copy and never steer the live runner.
  private exits = new Map<string, VillagePoint>();

  constructor(course: Course | RunnerPath) {
    if (course instanceof RunnerPath) {
      this.solo = course.solo;
      this.deadEnd = course.deadEnd;
      this.bridging = course.bridging;
      this.walker = course.walker.fork();
      this.exits = new Map(course.exits);
      this.lastJunction = course.lastJunction;
      this.returning = course.returning;
      return;
    }
    this.solo = !course.room;
    const { point, heading } = pointAlong(course, 0);
    const streets = course.streets ?? new Streets(point, [course.points.map(({ lng, lat }) => [lng, lat])]);
    this.walker = new StreetWalker(streets, point, heading);
  }

  get streets() { return this.walker.streets; }
  get position() { return this.walker.position; }
  get heading() { return this.returning?.heading ?? this.walker.heading; }
  get origin() { return this.walker.streets.origin; }
  get navigating() { return this.walker.followingRoute; }

  goTo(goal: VillagePoint) {
    if (distance(goal, this.position) > 110 || !this.walker.goTo(goal, 6)) return false;
    this.exits.clear();
    this.lastJunction = this.returning = undefined;
    return true;
  }

  useStreets(streets: Streets) {
    const road = streets.nearest(this.position, 6, this.heading);
    if (!road || this.navigating) return false;
    if (this.bridging && ![road.a, road.b].some(exit =>
      distance(road.point,exit) > .05 && Math.cos(azimuth(road.point,exit)-this.heading) > .05 && throughRoad(road.point,exit))) return false;
    this.bridging = false;
    this.walker = new StreetWalker(streets, road.point, this.heading);
    this.lastJunction = this.returning = undefined;
    return true;
  }

  reverse() {
    this.deadEnd = false;
    this.exits.clear();
    this.walker.stop();
    this.walker.heading = angleDelta(this.heading + Math.PI);
    this.lastJunction = this.returning = undefined;
  }

  advance(metres: number, turn?: number, onTurn?: () => void) {
    const walker = this.walker;
    if (this.bridging) {
      walker.position = walkStep(walker.position,Math.sin(walker.heading),Math.cos(walker.heading),metres);
      return metres;
    }
    if (turn !== undefined && this.navigating) {
      walker.stop();
      walker.heading = this.heading;
      this.returning = undefined;
    }
    // Allow a slightly late gesture. Retrace the short distance to the
    // junction without spinning the camera through two U-turns.
    const recent = this.lastJunction;
    if (turn !== undefined && Math.abs(turn) >= .45 && recent) {
      const exit = chooseExit(recent, turn);
      if (exit && distance(recent.point, this.position) <= 4 && walker.goTo(recent.point, .1)) {
        this.returning = { ...recent, heading: azimuth(recent.point, exit) };
        this.lastJunction = undefined;
        turn = undefined;
        onTurn?.();
      }
    }
    const takeTurn = (exits: VillagePoint[]) => {
      const junction = { point: walker.position, heading: walker.heading, exits };
      const key = walker.position.lng.toFixed(6) + '/' + walker.position.lat.toFixed(6);
      const previous = this.exits.get(key);
      const requested = turn !== undefined ? chooseExit(junction, turn) : undefined;
      const through = this.solo && !requested ? exits.filter(v => throughRoad(walker.position,v)) : [];
      if (through.length || requested) this.deadEnd = false;
      const candidates = through.length ? through : exits;
      const options = previous && candidates.length>1 ? candidates.filter(exit => distance(exit, previous) > .05) : candidates;
      const exit = requested ?? chooseExit({ ...junction, exits: options }, 0) ?? exits[0];
      this.exits.delete(key);
      if (this.exits.size >= 32) this.exits.delete(this.exits.keys().next().value!);
      this.exits.set(key, exit);
      if (requested) {
        this.lastJunction = undefined;
        turn = undefined;
        onTurn?.();
      } else this.lastJunction = junction;
      return angleDelta(azimuth(walker.position, exit) - walker.heading);
    };
    let remaining = metres;
    if (walker.followingRoute) {
      remaining -= walker.advance(remaining, walker.heading);
      if (this.returning && !walker.followingRoute) {
        walker.heading = this.returning.heading;
        this.returning = undefined;
      }
    }
    while (remaining > .0001) {
      const moved = walker.advance(Math.min(3, remaining), walker.heading, 0, true, undefined, takeTurn);
      remaining = Math.max(0, remaining - moved);
      if (this.solo && (walker.turnedBack || moved < .0001)) {
        // One U-turn can lead back to a junction. A second without a usable
        // exit means an isolated tile fragment. Continue on the offline track
        // while RunTrack looks for another connected road.
        if (this.deadEnd || !walker.turnedBack) {
          if (walker.turnedBack) walker.heading = angleDelta(walker.heading + Math.PI);
          walker.stop();
          this.bridging = true;
          this.lastJunction = undefined;
          walker.position = walkStep(walker.position,Math.sin(walker.heading),Math.cos(walker.heading),remaining);
          return metres;
        }
        this.deadEnd = true;
      } else if (moved < .0001 && !walker.turnedBack) break;
    }
    if (this.lastJunction && distance(this.lastJunction.point, this.position) > 4) this.lastJunction = undefined;
    return metres - remaining;
  }

  forecast(turn?: number) {
    const next = new RunnerPath(this);
    let distance = 0;
    return (ahead: number): { point: VillagePoint; heading: number } => {
      distance += next.advance(Math.max(0, ahead - distance), turn, () => { turn = undefined; });
      return { point: next.position, heading: next.heading };
    };
  }
}
