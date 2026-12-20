import {
  DirectionalLight, Group, HemisphereLight, LatheGeometry, MathUtils, Mesh, MeshStandardMaterial,
  OrthographicCamera, Scene, SphereGeometry, Vector2, WebGLRenderer,
} from 'three';

import type { Character } from './api';

interface Pose { phase: number; air: number; turnRate: number }

export function createRunner(canvas: HTMLCanvasElement, character: Character) {
  const sumo = character === 'sumo', sheikh = character === 'sheikh';
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setSize(320, 352, false);
  const scene = new Scene();
  const camera = new OrthographicCamera(-1.14, 1.14, 1.254, -1.254, .1, 15);
  camera.position.set(0, 2.1, 6);
  camera.lookAt(0, 1.12, 0);
  const key = new DirectionalLight(0xffefdb, 2.25);
  key.position.set(-3, 5, 3);
  const rim = new DirectionalLight(0xffdea0, 3);
  rim.position.set(2, 3, -4);
  scene.add(new HemisphereLight(0xfffaff, 0xa97893, 1.64), key, rim);

  const cloth = (color: number, roughness = .72) => new MeshStandardMaterial({ color, roughness });
  const skin = cloth(sumo ? 0xe48b55 : sheikh ? 0xb6744e : 0x653729), cheek = cloth(sumo ? 0xcd5a3a : sheikh ? 0x984533 : 0x59231e), hair = cloth(0x151425, .45);
  const belt = cloth(0xc60d2f), fold = cloth(0x860824), knot = cloth(0xf22b38);
  const gold = cloth(0xf8aa30, .4), wraps = cloth(0xffefd2);
  const ball = new SphereGeometry(1, 20, 14);
  const group = (parent: Group | Scene, x = 0, y = 0, z = 0) => {
    const joint = new Group();
    joint.position.set(x, y, z);
    parent.add(joint);
    return joint;
  };
  const oval = (parent: Group, material: MeshStandardMaterial, x: number, y: number, z: number,
    width: number, height: number, depth: number) => {
    const mesh = new Mesh(ball, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    parent.add(mesh);
    return mesh;
  };
  const profile = (parent: Group, material: MeshStandardMaterial, depth: number, rows: number[][]) => {
    const geometry = new LatheGeometry(rows.map(([y, radius]) => new Vector2(radius, y)), 32);
    const mesh = new Mesh(geometry, material);
    mesh.scale.z = depth;
    parent.add(mesh);
    return mesh;
  };

  const hips = group(scene);
  const trunk = group(hips);
  const ivory = cloth(0xfff9e9), navy = cloth(0x17213a), green = cloth(0x00bc82), lemon = cloth(0xffde15);
  const tie = group(hips, 0, .085, .415);
  if (sumo) {
    // The belt moves with the pelvis, independently of the upper body's twist.
    oval(hips, fold, 0, .04, 0, .461, .238, .387);
    profile(hips, belt, .84, [[-.05, .421], [0, .481], [.13, .495], [.154, .452]]);
    profile(hips, knot, .84, [[.051, .487], [.09, .5], [.107, .49]]);
    profile(hips, gold, .84, [[.012, .486], [.028, .488]]);
    oval(hips, belt, 0, -.025, -.355, .166, .218, .068);
    oval(hips, gold, 0, -.075, -.418, .056, .056, .009);
    oval(hips, belt, 0, -.033, .363, .112, .166, .041);
    for (const side of [-1, 1]) {
      oval(tie, belt, side * .106, .008, .02, .107, .073, .069).rotation.z = side * .26;
      oval(tie, knot, side * .068, -.096, .05, .051, .14, .037).rotation.z = side * .4;
    }
    oval(tie, knot, 0, .009, .064, .078, .08, .068);
    profile(trunk, skin, .83, [
      [.09, .385], [.14, .487], [.21, .527], [.32, .553], [.425, .545],
      [.54, .513], [.662, .478], [.73, .419], [.802, .284], [.85, .19], [.86, 0],
    ]).position.z = -.025;
  } else if (sheikh) {
    // Gold piping around a navy bisht over the white thobe.
    profile(trunk, navy, .86, [[-.35,.45],[-.16,.43],[.3,.33],[.66,.399],[.766,.31],[.83,.15]]);
    profile(trunk, gold, .87, [[-.35,.455],[-.302,.45]]);
    profile(trunk, gold, .87, [[.663,.4],[.705,.368]]);
    oval(trunk, ivory, 0,.23,-.214,.215,.62,.162);
    for (const side of [-1,1]) {
      oval(trunk, gold,side*.172,.244,-.288,.035,.58,.038).rotation.z=-side*.058;
      oval(trunk, gold,side*.275,.2,.22,.019,.534,.025).rotation.z=side*.085;
    }
    oval(hips, ivory,0,-.25,0,.365,.26,.327);
  } else {
    profile(trunk, green, .8, [[0,.274],[.26,.26],[.58,.343],[.674,.345],[.75,.282],[.802,.14]]);
    profile(trunk, lemon, .81, [[.48,.325],[.555,.345]]);
    profile(trunk, navy, .81, [[.42,.307],[.472,.323]]);
    oval(hips,navy,0,0,0,.295,.19,.248);
    profile(hips, lemon,.84,[[.047,.298],[.1,.282]]);
    for (const side of [-1,1]) {
      oval(trunk,lemon,side*.245,.38,0,.049,.36,.16).rotation.z=-side*.12;
    }
  }
  const head = group(trunk, 0, .982, -.015);
  oval(head, skin, 0, -.018, 0, .305, .302, .278);
  oval(head, skin, 0, -.09, -.073, .297, .2, .242);
  if (sumo) {
    oval(head, hair, 0, .11, .046, .322, .256, .302);
    oval(head, hair, 0, .025, .124, .287, .223, .208);
    oval(head, hair, 0, .156, -.098, .278, .132, .178);
    oval(head, hair, 0, .347, .068, .101, .125, .096);
    oval(head, gold, 0, .379, .056, .111, .038, .1);
    oval(head, hair, 0, .45, -.006, .188, .092, .15);
  } else if (sheikh) {
    oval(head,hair,0,-.19,-.08,.285,.18,.228);
    oval(head,ivory,0,.148,.03,.352,.254,.326);
    oval(head,ivory,0,-.103,.234,.388,.485,.163);
    for (const side of [-1,1]) {
      oval(head,ivory,side*.315,-.095,.015,.103,.407,.228).rotation.z=side*.16;
    }
    for (const y of [.171,.236]) profile(head,hair,.99,[[y,.36],[y+.035,.368],[y+.062,.339]]);
    profile(head,gold,1,[[.218,.365],[.235,.37]]);
  } else {
    head.scale.setScalar(.88);
    oval(head,hair,0,.145,.059,.32,.265,.289);
    for (let i=0;i<14;i++) {
      const angle=i*Math.PI/7;
      oval(head,hair,.229*Math.sin(angle),.261,.038+.214*Math.cos(angle),.105,.111,.104);
    }
    profile(head,lemon,1,[[.069,.321],[.118,.335],[.157,.318]]);
  }
  oval(head, skin, 0, -.067, -.306, .055, .044, .042);
  oval(head, fold, 0, -.155, -.303, .057, .012, .012);
  for (const side of [-1, 1]) {
    oval(head, skin, side * .29, -.036, .005, .064, .085, .05);
    oval(head, hair, side * .11, .047, -.26, .09, .023, .026).rotation.z = side * .31;
    oval(head, hair, side * .11, -.014, -.279, .022, .033, .014);
    oval(head, cheek, side * .19, -.092, -.256, .05, .024, .016);
  }

  const limbs = [-1, 1].map(side => {
    const arm = group(trunk, side * (sumo ? .452 : sheikh ? .37 : .327), .617, .01);
    if (!sumo) arm.scale.set(sheikh ? .9 : .625,1,sheikh ? .9 : .625);
    oval(arm, sheikh ? navy : skin, 0, -.123, 0, .168, .273, .171);
    const elbow = group(arm, 0, -.326);
    oval(elbow, sheikh ? navy : skin, 0, -.094, 0, .14, .217, .15);
    oval(elbow, sheikh ? gold : sumo ? wraps : lemon, 0, -.238, 0, .129, .075, .131);
    oval(elbow, skin, 0, -.354, 0, .126, .142, .135);
    oval(elbow, skin, -side * .091, -.331, -.075, .062, .079, .061);
    const thigh = group(hips, side * (sumo ? .237 : .151));
    if (!sumo) thigh.scale.set(.7,1,.7);
    oval(thigh, sumo ? skin : sheikh ? ivory : navy, 0, -.167, 0, .198, .273, .205);
    const knee = group(thigh, 0, -.35);
    oval(knee, sheikh ? ivory : skin, 0, -.107, 0, .145, .212, .152);
    oval(knee, wraps, 0, -.287, 0, .118, .096, .113);
    const ankle = group(knee, 0, -.35);
    oval(ankle, sumo ? skin : sheikh ? hair : lemon, 0, -.014, -.065, .135, .091, .203);
    if (!sumo) oval(ankle,sheikh ? gold : green,0,-.076,-.065,.141,.042,.212);
    return { side, arm, elbow, thigh, knee, ankle };
  });

  let run = 0, lean = 0;
  return {
    draw(dt: number, heading: number, speed: number, { phase, air, turnRate }: Pose) {
      const cycle = phase * Math.PI * 2;
      run = MathUtils.damp(run, speed > .5 ? 1 : 0, 15, dt);
      const gait = run * (1 - air);
      const yaw = heading + hips.rotation.y;
      hips.rotation.y -= Math.atan2(Math.sin(yaw), Math.cos(yaw)) * (1 - Math.exp(-dt * 23));
      lean = MathUtils.damp(lean, MathUtils.clamp(turnRate * .05 + heading * .25, -.24, .24), 13, dt);
      hips.position.y = .748 - .047 * Math.cos(2 * cycle) * gait;
      trunk.rotation.set(-.13 * run, .16 * Math.cos(cycle) * gait, -.06 * Math.sin(cycle) * gait - lean);
      head.rotation.set(.1 * run, -trunk.rotation.y * .7, -trunk.rotation.z * .5);
      tie.rotation.x = -.26 + .24 * Math.sin(2 * cycle) * gait - air * .5;
      for (const { side, arm, elbow, thigh, knee, ankle } of limbs) {
        const swing = side * Math.cos(cycle), lift = Math.max(0, -side * Math.sin(cycle));
        arm.rotation.z = side * (.35 + 1.23 * air);
        arm.rotation.x = -.31 - .75 * swing * gait - air * .55;
        elbow.rotation.x = .58 + .77 * run - .19 * swing * gait;
        // Solve each two-link leg from its ankle target. The planted foot
        // travels backwards under the body while the other knee swings up.
        const z = -.31 * swing * gait - side * .22 * air;
        const down = hips.position.y - .106 - .33 * lift * gait - (.32 + .12 * side) * air;
        const bend = Math.acos(Math.min(1, Math.hypot(z, down) / .7));
        thigh.rotation.x = Math.atan2(-z, down) + bend;
        knee.rotation.x = -2 * bend;
        ankle.rotation.x = -thigh.rotation.x - knee.rotation.x - lift * gait * .72 - .4 * air;
      }
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse(node => {
        if (node instanceof Mesh) {
          node.geometry.dispose();
          node.material.dispose();
        }
      });
      renderer.dispose();
    },
  };
}
