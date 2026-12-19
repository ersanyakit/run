import { MathUtils, Quaternion, Vector3, type Group, type Object3D } from 'three';

// Add small, reversible adjustments to the sampled skeleton, never to the map position.
export function humanMotion(avatar: Group, slot: Group, farmer: boolean, index: number) {
  const joints = new Map<string, { bone: Object3D; rotation: Quaternion }>();
  avatar.traverse(bone => {
    if (/^(hips|spine|chest|neck|head|upperarm_|forearm_|thigh_|calf_|foot_|index_|middle_|ring_|pinky_)/.test(bone.name)) {
      joints.set(bone.name, { bone, rotation: new Quaternion() });
    }
  });
  const hips = joints.get('hips')!.bone;
  const root = new Vector3();
  const axis = new Vector3(), local = new Quaternion();
  let sampled = false;
  let elapsed = index * 5.7;
  let relaxed = farmer ? 1 : 0;
  const tilt = (name: string, x: number, y = 0, z = 0) => {
    const joint = joints.get(name);
    if (!joint) return;
    const length = Math.hypot(x, y, z);
    if (length < .001) return;
    const bone = joint.bone;
    bone.getWorldQuaternion(local).invert().multiply(slot.quaternion);
    axis.set(x, y, z).normalize().applyQuaternion(local);
    bone.rotateOnAxis(axis, length);
  };
  return {
    restore() {
      if (!sampled) return;
      hips.position.copy(root);
      for (const { bone, rotation } of joints.values()) bone.quaternion.copy(rotation);
    },
    apply(dt: number, speed: number, greeting: number, nearField: boolean) {
      sampled = true;
      root.copy(hips.position);
      for (const { bone, rotation } of joints.values()) rotation.copy(bone.quaternion);
      elapsed += dt * (index % 2 ? .92 : 1.06);
      relaxed = MathUtils.damp(relaxed, farmer && !speed ? 1 : 0, 8, dt);
      const rest = relaxed * (1 - greeting);
      const swing = Math.sin(elapsed * 1.21 + .7 * Math.sin(elapsed * .71));
      const lean = rest * (.058 * swing + (index % 2 ? .017 : -.017));
      const inspect = nearField ? rest * MathUtils.smoothstep(Math.cos(elapsed * .64 - .6), .48, .98) : 0;
      const bend = .56 * inspect + .025 * rest;
      // Opposite thigh and calf rotations keep both boots planted during the knee bend.
      hips.position.x += lean;
      hips.position.y -= .81 * (1 - Math.cos(bend));
      tilt('spine', .08 * rest + .45 * inspect, 0, -.38 * lean);
      tilt('chest', .05 * rest * Math.sin(elapsed * 2), .16 * swing * rest, lean);
      tilt('head', .25 * inspect, .32 * rest * Math.sin(elapsed * .93), .09 * rest * swing);
      for (const side of ['L','R']) {
        const sign = side === 'L' ? 1 : -1;
        tilt('thigh_' + side, -bend, 0, -lean / .81);
        tilt('calf_' + side, 2 * bend);
        tilt('foot_' + side, -bend, 0, lean / .81);
        const bentArm = (side === 'L') === (index % 2 === 0);
        const reach = rest * (bentArm ? .53 + .28 * swing : .03) * (1 - inspect);
        tilt('upperarm_' + side, .14 * rest + .31 * reach - (bentArm ? .88 : .25) * inspect, 0, sign * .2 * reach);
        tilt('forearm_' + side, -reach, -sign * .15 * reach, -sign * .28 * reach);
      }
      for (const [name, { bone }] of joints) {
        if (/^(index_|middle_|ring_|pinky_)/.test(name)) bone.rotateX(-.28 * (1 - greeting));
      }
    },
  };
}
