import assert from 'node:assert/strict';
import test from 'node:test';
import { connectJunctions } from '../game/streetJunctions';
import { distance, Streets } from '../game/streets';
import { defaultCourse, type Course } from './course';
import { RunnerPath, RunSteering } from './runnerPath';

function junction() {
  const west = { lng: 28.9998, lat: 41 };
  const center = { lng: 29, lat: 41 };
  const east = { lng: 29.0004, lat: 41 };
  const north = { lng: 29, lat: 41.0005 };
  const coordinate = (point: typeof center) => [point.lng, point.lat];
  const streets = new Streets(center, [
    [west, center, east].map(coordinate),
    [center, north].map(coordinate),
  ]);
  const lengthMM = distance(west, east) * 1000;
  const course: Course = { key: 'junction', points: [west, east], distances: [0, lengthMM], lengthMM, local: true, streets };
  return { path: new RunnerPath(course), center, toJunction: distance(west, center) };
}

test('a joystick heading sends the runner and its pepper forecast onto the same branch', () => {
  const { path, center, toJunction } = junction();
  const start = path.position;
  const straight = path.forecast()(toJunction + 6);
  const stick = new RunSteering();
  stick.move(-Math.PI / 2);
  stick.release(100);
  const turned = path.forecast(stick.direction(600))(toJunction + 6);
  assert.ok(straight.point.lng > center.lng);
  assert.ok(turned.point.lat > center.lat);
  assert.equal(path.position, start);
  assert.ok(path.advance(toJunction + 6, stick.direction(800), () => stick.consume(800)) > toJunction);
  assert.equal(stick.direction(900), undefined);
  assert.ok(distance(path.position, turned.point) < .02);
  assert.ok(Math.abs(path.heading) < .01);
});

test('reversing projects pickups toward the route behind the runner', () => {
  const { path, toJunction } = junction();
  path.advance(toJunction + 14, -Math.PI / 2);
  path.reverse();
  const behind = path.forecast()(6);
  assert.ok(behind.point.lat < path.position.lat);
  path.advance(6);
  assert.ok(distance(path.position, behind.point) < .02);
  assert.ok(Math.abs(Math.abs(path.heading) - Math.PI) < .01);
});

test('the Kadıköy practice start has a steerable junction nearby', () => {
  const path = new RunnerPath(defaultCourse);
  const straight = path.forecast()(33);
  const right = path.forecast(Math.PI / 2)(33);
  assert.ok(distance(straight.point, right.point) > 5);
});

test('steering expires, cancels, and accepts a new direction during one drag', () => {
  const stick = new RunSteering();
  stick.move(1.5);
  stick.consume(0);
  stick.move(1.45);
  assert.equal(stick.direction(10), undefined);
  assert.equal(stick.direction(700), 1.45);
  stick.move(-1.4);
  assert.equal(stick.direction(710), -1.4);
  stick.release(720);
  assert.equal(stick.direction(3950), undefined);
  stick.move(1);
  stick.cancel();
  assert.equal(stick.direction(3960), undefined);
});

test('left, straight and right separate on the bundled map and allow a late turn', () => {
  const path = new RunnerPath(defaultCourse);
  const start = path.heading;
  const left = path.forecast(-Math.PI / 2)(35);
  const right = path.forecast(Math.PI / 2)(35);
  assert.ok(Math.sin(left.heading - start) < -.8);
  assert.ok(Math.sin(right.heading - start) > .8);
  assert.ok(distance(left.point, right.point) > 19);
  path.advance(26);
  path.advance(13, -Math.PI / 2);
  assert.ok(distance(path.position, left.point) < .05);
});

test('tap routes steer the real runner and the forecast through the same turn', () => {
  const {path, toJunction} = junction();
  const target = path.forecast(-Math.PI / 2)(toJunction + 12).point;
  assert.ok(path.goTo(target));
  const after = path.forecast()(toJunction + 16);
  path.advance(toJunction + 16);
  assert.ok(distance(path.position, after.point) < .01);
  assert.ok(path.position.lat > target.lat);
});

test('a right turn survives a left-only junction and reaches the next right', () => {
  const start = { lng: 29, lat: 41 };
  const end = { lng: 29, lat: 41.001 };
  const lines = connectJunctions([
    [[29,41], [29,41.001]],
    [[28.999,41.0001], [29,41.0001]],
    [[29,41.0002], [29.001,41.0002]],
  ]);
  const path = new RunnerPath({
    key: 'fork', points: [start, end], distances: [0, 111195], lengthMM: 111195,
    local: true, streets: new Streets(start, lines),
  });
  let turns = 0;
  path.advance(16, Math.PI / 2, () => turns++);
  assert.equal(turns, 0);
  path.advance(16, Math.PI / 2, () => turns++);
  assert.equal(turns, 1);
  assert.ok(path.position.lng > start.lng);
  assert.equal(path.position.lat, 41.0002);
});

test('a ground-level crossing becomes a four-way intersection', () => {
  const origin = { lng: 29, lat: 41 };
  const streets = new Streets(origin, connectJunctions([
    [[28.999,41],[29.001,41]], [[29,40.999],[29,41.001]],
  ]));
  assert.equal(streets.nearbyRoads(origin, 1).length, 4);
  assert.ok(streets.route({lng:28.999,lat:41},{lng:29,lat:41.001}));
});

test('the same six-minute run stays on course across frame rates and U-turns', () => {
  const simulate = (fps: number) => {
    const path = new RunnerPath(defaultCourse);
    const positions = [];
    let turn: number | undefined;
    for (let second = 0; second < 360; second++) {
      if (second % 4 === 0) turn = second % 12 === 4 ? -Math.PI / 2 : Math.PI / 2;
      if (second % 17 === 16) {
        path.reverse();
        turn = undefined;
      }
      const speed = Math.min(15.5, 9.2 + second * .3);
      const target = path.forecast(turn)(speed);
      for (let frame = 0; frame < fps; frame++) {
        const moved = path.advance(speed / fps, turn, () => { turn = undefined; });
        assert.ok(Math.abs(moved - speed / fps) < .001);
      }
      assert.ok(distance(target.point, path.position) < .01);
      positions.push(path.position);
    }
    return positions;
  };
  const base = simulate(60);
  for (const fps of [12, 30, 120]) {
    simulate(fps).forEach((point, i) => assert.ok(distance(base[i], point) < .01));
  }
});

test('a tangential entry cannot keep the runner circling a roundabout', () => {
  const ring = Array.from({length: 24}, (_, i) => {
    const angle = i * Math.PI / 12;
    return [29 + .00012 * Math.cos(angle), 41 + .00009 * Math.sin(angle)];
  });
  const start = { lng: ring[0][0], lat: 40.99995 };
  const entry = { lng: ring[0][0], lat: 41 };
  const streets = new Streets(start, [
    [[start.lng,start.lat],ring[0]], [...ring,ring[0]], [ring[12],[28.998,41]],
  ]);
  const path = new RunnerPath({ key:'ring', points:[start,entry], distances:[0,5500], lengthMM:5500, local:true, streets });
  const prediction = path.forecast()(120);
  for (let i = 0; i < 600; i++) path.advance(.2);
  assert.ok(distance(entry,path.position) > 24);
  assert.ok(distance(path.position,prediction.point) < .05);
});

test('autopilot avoids a straight cul-de-sac but steering can still select it', () => {
  const start={lng:29,lat:41}, end={lng:29,lat:41.0003};
  const streets=new Streets(start,[[[29,41],[29,41.0001],[29,41.0002],[29,41.0003]],[[29,41.0001],[29.003,41.0001]]]);
  const course={key:'spur',points:[start,end],distances:[0,33000],lengthMM:33000,local:true,streets};
  const path=new RunnerPath(course);
  const ahead=path.forecast()(80);
  path.advance(80);
  assert.ok(path.position.lng>29.0007 && distance(path.position,ahead.point)<.01);
  const manual=new RunnerPath(course);
  manual.advance(21,0);
  assert.ok(manual.position.lat>41.00015);
});

test('isolated tile cannot bounce forever, reconnects to a through road', () => {
  const start={lng:29,lat:41}, end={lng:29,lat:41.0001};
  const path=new RunnerPath({key:'isolated',points:[start,end],distances:[0,11000],lengthMM:11000,local:true});
  const ahead=path.forecast()(80);
  for(let i=0;i<400;i++) path.advance(.2);
  assert.ok(path.betweenStreets && distance(start,path.position)>50 && distance(path.position,ahead.point)<.01);
  const graph = new Streets(start,[[[29,40.995],[29,41]]]);
  assert.ok(path.useStreets(graph));
  assert.ok(!path.betweenStreets);
  path.advance(50);
  assert.ok(path.position.lat<40.9991);
});
