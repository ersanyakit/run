import {
  AnimationClip, AnimationMixer, MathUtils, LoopOnce, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight,
  Mesh, MeshStandardMaterial, OrthographicCamera, Scene, SkinnedMesh, Texture, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { humanMotion } from './humanMotion';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

function dressFarmer(avatar: Group, index: number) {
  const cloth = new Color(index % 2 ? '#f78036' : '#29cbd0');
  avatar.traverse(node => {
    if (!(node instanceof SkinnedMesh)) return;
    const shirt = node.material.clone() as MeshStandardMaterial;
    // The outfit shares its texture with skin and denim. Tint the neutral sweatshirt only.
    shirt.onBeforeCompile = shader => {
      shader.uniforms.cloth = { value: cloth };
      shader.fragmentShader = 'uniform vec3 cloth;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec3 c = diffuseColor.rgb;
        float chroma = max(c.r, max(c.g,c.b)) - min(c.r, min(c.g,c.b));
        float fabric = (1.0 - smoothstep(.06, .24, chroma / max(.01, c.g))) * smoothstep(.025, .07, c.g);
        diffuseColor.rgb *= mix(vec3(1.), 2.3 * cloth, fabric);
      `);
    };
    node.material = shirt;
  });

  const head = avatar.getObjectByName('head');
  if (!head) return;
  const hat = new Group();
  const straw = new MeshStandardMaterial({ color: index % 2 ? 0xf2bf6a : 0xffdb8b });
  const band = new MeshStandardMaterial({ color: cloth });
  for (const [r1, r2, height, y, material] of [
    [.245, .265, .024, .139, straw], [.10, .138, .115, .205, straw], [.132, .14, .034, .166, band],
  ] as const) {
    const part = new Mesh(new CylinderGeometry(r1, r2, height, 24), material);
    part.position.y = y;
    hat.add(part);
  }
  head.add(hat);
}

// One atlas, one WebGL context and one draw pass for the entire village.
async function createCast(canvas: HTMLCanvasElement, count: number, villagers: boolean) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  const width = villagers ? 126 : 224;
  const height = villagers ? 180 : 320;
  renderer.setSize(width * count, height, false);
  const textures = new KTX2Loader().setTranscoderPath('/models/basis/').detectSupport(renderer);
  const loader = new GLTFLoader().setKTX2Loader(textures).setMeshoptDecoder(MeshoptDecoder);
  const loadGait = (name: 'jog' | 'sprint') => fetch('/models/explorer-' + name + '.json').then(async response => {
    if (!response.ok) throw new Error('Running animation unavailable');
    return AnimationClip.parse(await response.json());
  });
  const [gltf, jogClip, sprintClip] = await Promise.all([
    loader.loadAsync('/models/explorer.glb').finally(() => textures.dispose()),
    villagers ? undefined : loadGait('jog'),
    villagers ? undefined : loadGait('sprint'),
  ]).catch(error => {
    renderer.dispose();
    throw error;
  });
  const scene = new Scene();
  const camera = new OrthographicCamera(-.7 * count, .7 * count, 1, -1, .1, 20);
  camera.position.set(0, villagers ? 2.65 : 2.1, 5);
  camera.lookAt(0, .91, 0);
  const light = new DirectionalLight(0xffedcf, villagers ? 2.6 : 2);
  light.position.set(-3, 5, 4);
  const rim = new DirectionalLight(0xffdf87, 2.4);
  rim.position.set(1, 4, -4);
  scene.add(new HemisphereLight(0xfffaff, 0x989fad, 1.9), light, rim);
  const actors = Array.from({ length: count }, (_, index) => {
    const avatar = villagers ? clone(gltf.scene) as Group : gltf.scene;
    if (villagers) dressFarmer(avatar, index);
    const slot = new Group();
    slot.position.x = (index - (count - 1) / 2) * 1.4;
    slot.add(avatar);
    scene.add(slot);
    const mixer = new AnimationMixer(avatar);
    const clip = (name: string) => mixer.clipAction(gltf.animations.find(item => item.name === name)!);
    const walk = clip('walk').play();
    const jog = jogClip ? mixer.clipAction(jogClip).play() : undefined;
    const sprint = sprintClip ? mixer.clipAction(sprintClip).play() : undefined;
    const idle = clip(villagers ? 'look_around' : 'idle').play();
    idle.time = index * 2.37;
    idle.timeScale = index % 2 ? .81 : 1;
    const greeting = clip('wave').setLoop(LoopOnce, 1);
    const motion = humanMotion(avatar, slot, villagers, index);
    const toes = villagers ? [] : ['toe_L', 'toe_R'].map(name => avatar.getObjectByName(name)!);
    const foot = new Vector3();
    let selected = false;
    let wave = 0;
    let locomotion = 0;
    let cadence = .75;
    let runBlend = 0;
    let sprintBlend = 0;
    let stridePhase = 0;
    let previousSpeed = 0;
    let bodyLean = 0;
    let turnLean = 0;
    slot.rotation.y = villagers ? 0 : Math.PI;
    return {
      mixer,
      pose(dt: number, heading: number, speed: number, chosen = false, field = false) {
        motion.restore();
        if (chosen && !selected && !speed) {
          wave = greeting.getClip().duration;
          greeting.reset().play();
        }
        selected = chosen;
        if (speed) wave = Math.min(wave, .15);
        wave = Math.max(0, wave - dt);
        const weight = Math.min(1, wave / .32, (greeting.getClip().duration - wave) / .26);
        const moving = speed > .06;
        locomotion += (Number(moving) - locomotion) * (1 - Math.exp(-(moving ? 14 : 10) * dt));
        greeting.setEffectiveWeight(weight * (1 - locomotion));
        idle.setEffectiveWeight((1 - locomotion) * (1 - weight));
        const runWeight = jog ? MathUtils.smoothstep(speed, 1.75, 3.6) : 0;
        const sprintWeight = sprint ? MathUtils.smoothstep(speed, 4.3, 7.2) : 0;
        if (moving || locomotion < .03) {
          runBlend = MathUtils.damp(runBlend, runWeight, 10, dt);
          sprintBlend = MathUtils.damp(sprintBlend, sprintWeight, 9, dt);
        }
        walk.setEffectiveWeight(locomotion * (1 - runBlend));
        if (jog && sprint) {
          // Jog and sprint share the same footfall phase, including during the crossfade.
          if (moving) stridePhase = (stridePhase + dt * MathUtils.clamp(.62 + speed * .137, .8, 1.72)) % 1;
          jog.time = stridePhase * jog.getClip().duration;
          sprint.time = stridePhase * sprint.getClip().duration;
          jog.timeScale = sprint.timeScale = 0;
          jog.setEffectiveWeight(locomotion * runBlend * (1 - sprintBlend));
          sprint.setEffectiveWeight(locomotion * runBlend * sprintBlend);
        }
        const targetCadence = Math.min(1.75, .65 + speed * .14);
        cadence += (targetCadence - cadence) * (1 - Math.exp(-10 * dt));
        walk.timeScale = locomotion > .01 ? cadence : 0;
        const angle = Math.PI - (wave > .3 ? Math.PI : heading) - slot.rotation.y;
        const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
        slot.rotation.y += turn * (1 - Math.exp(-(moving ? 12 : 5) * dt));
        if (sprint) {
          const acceleration = (speed - previousSpeed) / Math.max(dt, .01);
          previousSpeed = speed;
          const pitch = MathUtils.clamp(acceleration * .006, -.095, .13);
          const bank = MathUtils.clamp(turn * .20, -.21, .21);
          bodyLean = MathUtils.damp(bodyLean, locomotion * pitch, 9, dt);
          turnLean = MathUtils.damp(turnLean, locomotion * bank, 11, dt);
          avatar.rotation.x = bodyLean;
          avatar.rotation.z = -turnLean;
          avatar.position.y = 0;
        }
        mixer.update(dt);
        motion.apply(dt, speed, weight, field);
        if (!sprint) return 0;
        // Keep the lowest toe at floor level on contact while retaining the flight phase.
        const floor = .015;
        const lowest = Math.min(...toes.map(toe => toe.getWorldPosition(foot).y));
        avatar.position.y = Math.max(0, floor - lowest) * locomotion;
        return MathUtils.clamp((lowest - floor) / .22, 0, 1) * locomotion * runBlend;
      },
    };
  });
  return {
    actors, width, height,
    render: () => renderer.render(scene, camera),
    dispose() {
      actors.forEach(actor => actor.mixer.stopAllAction());
      scene.traverse(node => {
        if (node instanceof SkinnedMesh) node.skeleton.dispose();
        if (!(node instanceof Mesh)) return;
        node.geometry.dispose();
        for (const material of [node.material].flat()) {
          for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
          material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

export async function createExplorer(canvas: HTMLCanvasElement) {
  const cast = await createCast(canvas, 1, false);
  return {
    draw(dt: number, heading: number, speed: number) {
      const lift = cast.actors[0].pose(dt, heading, speed);
      cast.render();
      return lift;
    },
    dispose: cast.dispose,
  };
}

export async function createVillagers(canvases: HTMLCanvasElement[]) {
  const atlas = document.createElement('canvas');
  const cast = await createCast(atlas, canvases.length, true);
  const { width, height } = cast;
  const views = canvases.map(canvas => {
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d');
  });
  return {
    draw(dt: number, headings: number[], moving: boolean[], selected: number | null = null, fields: boolean[] = []) {
      cast.actors.forEach((actor, i) => actor.pose(dt, headings[i], moving[i] ? 2.7 : 0, selected === i, fields[i]));
      cast.render();
      views.forEach((ctx, i) => {
        if (!ctx) return;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(atlas, width * i, 0, width, height, 0, 0, width, height);
      });
    },
    dispose: cast.dispose,
  };
}
