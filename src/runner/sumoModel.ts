import { runnerFace } from './runnerFace';
import {
  CanvasTexture, Float32BufferAttribute, SRGBColorSpace, DirectionalLight, Group, HemisphereLight, LatheGeometry, MathUtils, Mesh, MeshStandardMaterial,
  OrthographicCamera, Scene, SphereGeometry, Vector2, WebGLRenderer,
} from 'three';

import type { Chase } from './chase';
import type { Character } from './api';

interface Pose { slide: number; lateral: number; compression: number; impact: number; spin?: number; reach?: number; phase: number; air: number; turnRate: number }

export function createRunner(canvas: HTMLCanvasElement, character: Character, chase?: Chase) {
  const sumo = character === 'sumo', sheikh = character === 'sheikh';
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  const bald = character === 'bald', mei = character === 'mei', leo = character === 'blonde';
  const noor = character === 'noor', mali = character === 'mali';
  const max = character === 'max';
  const custom = max || bald || mei || leo || noor || mali;
  renderer.setSize(320, 352, false);
  const scene = new Scene();
  const camera = new OrthographicCamera(-1.14, 1.14, 1.254, -1.254, .1, 15);
  camera.position.set(0, 2.1, 6);
  camera.lookAt(0, 1.12, 0);
  const key = new DirectionalLight(0xfff1e0, 2.05);
  key.position.set(-3, 5, 3);
  const rim = new DirectionalLight(0xbbe4ff, 3.55);
  rim.position.set(2, 3, -4);
  scene.add(new HemisphereLight(0xfff9f3, 0x654760, 1.18), key, rim);

  const cloth = (color: number, roughness = .72) => new MeshStandardMaterial({ color, roughness });
  const skin = cloth(max ? 0xdf905c : sumo ? 0xe48b55 : sheikh ? 0xb6744e : bald ? 0xc47e57 : mei ? 0xf1ad82 : leo ? 0xf4aa7e : noor ? 0xb86f49 : mali ? 0xc87b4c : 0x653729), hair = cloth(max ? 0x090b10 : 0x151425, .45);
  const belt = cloth(0xc60d2f), fold = cloth(0x860824), knot = cloth(0xf22b38);
  const gold = cloth(0xf8aa30, .4), wraps = cloth(0xffefd2);
  gold.metalness = .42;
  const ball = new SphereGeometry(1, 20, 14);
  ball.setAttribute('color',new Float32BufferAttribute(new Float32Array(ball.attributes.position.count*3).fill(1),3));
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
    const contour=rows.map(([y,radius])=>new Vector2(radius,y));
    const dressed=(parent===trunk || parent===hips || parent===skirt) && rows.length>2 && material!==skin;
    const geometry = new LatheGeometry(contour,dressed ? 64 : 24);
    if(dressed) {
      // Shallow pleats follow the garment around the waist, deeper at a loose hem.
      const vertices=geometry.attributes.position;
      for(let i=0;i<vertices.count;i++) {
        const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
        const angle=Math.atan2(x,z);
        const amplitude=(noor || sheikh) ? .026 : .012;
        const fold=1+amplitude*(Math.sin(16*angle+y*4)+.48*Math.sin(24*angle-y*9));
        vertices.setXYZ(i,x*fold,y,z*fold);
      }
      geometry.computeVertexNormals();
    }
    // Bake contact shading into the mesh once, keeping mobile rendering
    // independent of shadow maps or extra lighting passes.
    const position=geometry.attributes.position;
    const tint:number[]=[];
    const lo=rows[0][0],range=rows[rows.length-1][0]-lo;
    for(let i=0;i<position.count;i++) {
      const t=(position.getY(i)-lo)/range;
      const contact=range>.22 ? .69+.31*Math.max(0,Math.sin(Math.PI*t))**.6 : 1;
      const a=Math.atan2(position.getX(i),position.getZ(i));
      const shade=contact*(dressed ? .92+.08*Math.cos(16*a+position.getY(i)*4) : 1);
      tint.push(shade,shade,shade);
    }
    geometry.setAttribute('color',new Float32BufferAttribute(tint,3));
    material.vertexColors=true;
    const mesh = new Mesh(geometry, material);
    mesh.scale.z = depth;
    parent.add(mesh);
    return mesh;
  };

  const runner = group(scene);
  if (max) runner.scale.set(.995,1.072,.985);
  if (bald) runner.scale.set(.93,1.115,.92);
  if (mei) runner.scale.set(.88,.985,.92);
  if (leo) runner.scale.set(1.06,1.072,1.04);
  if (mali) runner.scale.set(.92,1.058,.93);
  if (noor) runner.scale.set(.93,1.015,.93);
  const pivot = group(runner);
  const hips = group(pivot);
  const trunk = group(hips);
  const skirt = group(hips);
  // A longer stride and narrower shoulder line keep the silhouettes distinct
  // without moving the ground anchor used by the map and collision system.
  hips.scale.set(sumo ? .87 : .765, 1, sumo ? .88 : .77);
  trunk.scale.y = sumo ? .925 : .905;
  const ivory = cloth(0xfff9e9), navy = cloth(0x17213a), green = cloth(0x00bc82), lemon = cloth(0xffde15);
  const jersey = cloth(max ? 0x064661 : noor ? 0x111223 : mali ? 0xe11a47 : leo ? 0x176ad4 : mei ? 0xed265c : 0xf35b10);
  const trim = cloth(max ? 0x28f2ce : noor ? 0x564e62 : mali ? 0xffbc42 : leo ? 0xffd353 : mei ? 0x80fff0 : 0xfff0c4);
  const locks: Group[] = [];
  const tie = group(hips, 0, .085, .415);
  if (sumo) {
    // The belt moves with the pelvis, independently of the upper body's twist.
    oval(hips,skin,0,.179,0,.444,.207,.354);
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
    // Embed the chest volumes in the torso so they bend with the upper body.
    const chestDetail = cloth(0xb86a46);
    for (const side of [-1, 1]) {
      oval(trunk, skin, side * .211, .566, -.299, .244, .151, .139).rotation.z = side * .15;
      oval(trunk, chestDetail, side * .254, .526, -.427, .03, .021, .011);
    }
  } else if (sheikh) {
    // Gold piping around a navy bisht over the white thobe.
    profile(trunk, navy, .86, [[-.35,.45],[-.16,.43],[.3,.33],[.66,.399],[.766,.31],[.83,.15]]);
    profile(trunk, gold, .89, [[-.35,.472],[-.302,.47]]);
    profile(trunk, gold, .9, [[.663,.417],[.705,.386]]);
    const lining=new Mesh(new LatheGeometry([[-.35,.459],[-.16,.447],[.3,.35],[.66,.417],[.766,.337],[.83,.169]].map(([y,r])=>new Vector2(r,y)),18,Math.PI-.43,.86),ivory);
    lining.geometry.setAttribute('color',new Float32BufferAttribute(new Float32Array(lining.geometry.attributes.position.count*3).fill(1),3));
    lining.scale.z=.885;
    trunk.add(lining);
    for (const side of [-1,1]) {
      oval(trunk, gold,side*.172,.224,-.288,.035,.53,.038).rotation.z=-side*.058;
      oval(trunk, gold,side*.275,.2,.22,.019,.534,.025).rotation.z=side*.085;
    }
    oval(hips, ivory,0,-.21,0,.325,.19,.265);
  } else if (noor) {
    // Overlapping skirt and jacket keep the outfit closed during a deep skid.
    profile(skirt,jersey,.98,[[-.556,.466],[-.45,.44],[.08,.337],[.2,.324]]);
    profile(skirt,trim,.985,[[-.535,.465],[-.514,.464]]);
    profile(trunk,jersey,.91,[[-.09,.363],[.29,.319],[.63,.37],[.79,.228],[.84,.163]]);
    for(const side of [-1,1]) {
      oval(trunk,trim,side*.226,.25,.221,.021,.303,.023).rotation.z=side*.18;
    }
  } else if (mali) {
    // High-cut racing suit with a deep V neckline and gold piping.
    profile(trunk,skin,.85,[[.46,.255],[.622,.308],[.69,.293],[.78,.15],[.85,.126]]);
    profile(trunk,jersey,.88,[[-.01,.274],[.245,.211],[.372,.225],[.51,.286],[.59,.312]]);
    oval(hips,jersey,0,0,0,.292,.174,.231);
    profile(trunk,trim,.899,[[.25,.211],[.278,.221]]);
    for(const side of [-1,1]) {
      oval(trunk,jersey,side*.139,.565,-.147,.151,.152,.143).rotation.z=-side*.31;
      oval(trunk,jersey,side*.193,.654,-.137,.059,.152,.065).rotation.z=-side*.24;
      oval(trunk,trim,side*.122,.603,-.273,.009,.099,.014).rotation.z=-side*.64;
      oval(trunk,jersey,side*.109,.632,.19,.045,.204,.052).rotation.z=-side*.76;
    }
  } else if (custom) {
    const waist=leo ? .394 : mei ? .212 : .247;
    const chest=max ? .369 : leo ? .406 : mei ? .296 : .312;
    const hip=leo ? .385 : mei ? .295 : .252;
    profile(trunk,jersey,.88,[[0,hip],[.23,waist],[.39,waist+.018],[.59,chest],[.68,chest],[.76,.242],[.81,.138]]);
    profile(trunk,trim,.91,[[.583,chest+.011],[.639,chest+.011]]);
    profile(trunk,navy,.91,[[.526,chest-.014],[.563,chest]]);
    oval(hips,navy,0,0,0,hip+.012,.18,hip*.88);
    profile(hips,trim,.91,[[.019,hip+.014],[.069,hip+.011]]);
    oval(trunk,skin,0,.808,0,.133,.152,.138);
    for(const side of [-1,1]) {
      oval(trunk,jersey,side*chest*.91,.615,.008,.132,.153,.158);
      oval(trunk,trim,side*(waist-.008),.304,0,.043,.228,.094).rotation.z=-side*.105;
    }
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
  let fabric:CanvasTexture|undefined;
  if(!sumo && !noor && !sheikh && !mali) {
    // A curved, printed race bib follows the back through twists and slides.
    const panel=document.createElement('canvas');
    panel.width=256; panel.height=224;
    const ink=panel.getContext('2d')!;
    ink.fillStyle='#101928';
    ink.fillRect(0,0,256,224);
    ink.fillStyle='#'+(custom ? trim : lemon).color.getHexString();
    ink.fillRect(0,0,256,48);
    ink.fillStyle='#111728';
    ink.textAlign='center';
    ink.font='900 36px sans-serif';
    ink.fillText('CHILI RUN',128,38);
    ink.fillStyle='#fff7df';
    ink.font='italic 900 168px sans-serif';
    ink.fillText(max ? '09' : leo ? '06' : bald ? '04' : mei ? '05' : '03',122,198);
    fabric=new CanvasTexture(panel);
    fabric.colorSpace=SRGBColorSpace;
    const kit=cloth(0xffffff);
    kit.map=fabric;
    const chest=max ? .369 : leo ? .406 : mei ? .296 : bald ? .312 : .343;
    const waist=leo ? .394 : mei ? .212 : bald || max ? .247 : .26;
    const patch=new LatheGeometry([new Vector2(waist+.045,.29),new Vector2(chest+.016,.56)],16,-.525,1.05);
    const bib=new Mesh(patch,kit);
    bib.scale.z=bald || max || leo || mei ? .91 : .85;
    trunk.add(bib);
  }
  const head = group(trunk, 0, sumo ? 1.004 : 1.031, -.026);
  profile(trunk,skin,.9,[[.71,.147],[.805,.112],[.937,.103],[1,.12]]);
  const soft=mei || noor || mali;
  head.add(runnerFace(character));
  oval(head,skin,0,.024,.031,.254,.302,.238);
  if (sumo) {
    oval(head, hair, 0, .11, .046, .322, .256, .302);
    oval(head, hair, 0, .025, .124, .287, .223, .208);
    oval(head, hair, 0, .218, -.076, .268, .104, .152);
    oval(head, hair, 0, .347, .068, .101, .125, .096);
    oval(head, gold, 0, .379, .056, .111, .038, .1);
    oval(head, hair, 0, .45, -.006, .188, .092, .15);
  } else if (sheikh) {
    oval(head,hair,0,-.18,-.048,.242,.158,.172);
    oval(head,ivory,0,.148,.03,.352,.254,.326);
    oval(head,ivory,0,-.103,.234,.388,.485,.163);
    for (const side of [-1,1]) {
      oval(head,ivory,side*.315,-.095,.015,.103,.407,.228).rotation.z=side*.16;
    }
    for (const y of [.171,.236]) profile(head,hair,.99,[[y,.36],[y+.035,.368],[y+.062,.339]]);
    profile(head,gold,1,[[.218,.365],[.235,.37]]);
  } else if (noor) {
    // Frame the face with a dark folded scarf and a shoulder-length drape.
    oval(head,jersey,0,.044,.093,.357,.361,.347);
    oval(head,hair,0,-.174,.175,.372,.365,.241);
    oval(head,jersey,0,-.415,-.038,.386,.114,.369);
    for(const side of [-1,1]) {
      oval(head,jersey,side*.259,-.107,-.088,.107,.307,.171).rotation.z=side*.1;
      oval(head,hair,side*.147,.213,-.142,.181,.091,.106).rotation.z=side*.19;
    }
    oval(head,gold,.246,-.285,-.261,.036,.043,.031);
  } else if (mali) {
    head.scale.set(.84,.89,.86);
    oval(head,hair,0,.13,.061,.329,.267,.316);
    oval(head,hair,0,-.035,.198,.32,.28,.21);
    oval(head,hair,0,.319,.149,.177,.154,.163);
    oval(head,gold,0,.246,.15,.177,.046,.174);
    for(const side of [-1,1]) {
      oval(head,hair,side*.234,.144,-.139,.089,.183,.109).rotation.z=side*.68;
      oval(head,gold,side*.31,-.126,0,.028,.059,.035);
    }
    for(let i=0;i<5;i++) {
      const a=i*Math.PI*2/5;
      oval(head,ivory,.266+.067*Math.cos(a),.204+.067*Math.sin(a),-.12,.047,.055,.04);
    }
    oval(head,lemon,.266,.204,-.16,.042,.042,.038);
  } else if (max) {
    head.scale.set(.935,.957,.92);
    const gloss = cloth(0x191b24,.37);
    oval(head,hair,0,.137,.052,.327,.23,.306);
    oval(head,hair,0,.038,.171,.269,.196,.148);
    for (let i=0;i<7;i++) {
      const x=(i-3)*.074;
      const lock=oval(head,i%3===1 ? gloss : hair,x,.322-.062*Math.abs(i-3)/3,-.032,.095,.111,.283);
      lock.rotation.set(-.22,.26,-.43);
    }
    for (const side of [-1,1]) {
      oval(head,hair,.274*side,.063,-.092,.043,.13,.069);
      oval(head,hair,side*.207,-.18,-.127,.047,.134,.089).rotation.z=-side*.69;
    }
    oval(head,hair,0,-.248,-.16,.162,.067,.111);
  } else if (bald) {
    head.scale.set(1.14,.92,1.02);
    oval(head,skin,0,.081,.051,.258,.258,.224);
    oval(head,hair,0,-.235,-.188,.132,.071,.096);
  } else if (mei) {
    head.scale.set(1,.97,1);
    oval(head,hair,0,.124,.073,.328,.254,.304);
    oval(head,hair,0,-.02,.178,.309,.247,.189);
    for (const side of [-1,1]) {
      oval(head,hair,side*.24,.129,-.136,.092,.202,.096).rotation.z=side*.42;
      oval(head,gold,side*.305,-.11,0,.036,.054,.039);
    }
    const pony=group(head,0,.255,.264);
    oval(pony,jersey,0,0,0,.119,.114,.099);
    oval(pony,hair,0,.016,.139,.146,.134,.179);
    oval(pony,hair,0,-.163,.278,.124,.244,.1).rotation.x=-.47;
    oval(pony,hair,0,-.349,.371,.082,.145,.086).rotation.x=-.73;
    locks.push(pony);
  } else if (leo) {
    const amber=cloth(0xd6801d), flax=cloth(0xffdc72,.51);
    head.scale.setScalar(.943);
    oval(head,gold,0,.126,.056,.331,.25,.315);
    oval(head,amber,0,-.026,.201,.318,.228,.139);
    for(let i=0;i<11;i++) {
      const a=(i/10-.5)*3.55;
      const lock=group(head,.267*Math.sin(a),.213+.042*Math.cos(3*a),.17*Math.cos(a));
      lock.rotation.z=-.37*Math.sin(a);
      oval(lock,i%3 ? flax : gold,0,-.034,.071,.095,.119,.159);
      oval(lock,i%2 ? gold : flax,0,-.178,.146,.095,.181,.113).rotation.x=-.38;
      oval(lock,i%3 ? gold : amber,0,-.315,.222,.076,.133,.078).rotation.x=-.74;
      locks.push(lock);
    }
    for (let i=0;i<5;i++) oval(head,i%2 ? gold : flax,(i-2)*.095,.259,-.14,.095,.13,.158).rotation.z=-.52;
  } else {
    head.scale.set(1.06,.96,1);
    oval(head,hair,0,.145,.059,.32,.265,.289);
    for (let i=0;i<14;i++) {
      const angle=i*Math.PI/7;
      oval(head,hair,.229*Math.sin(angle),.261,.038+.214*Math.cos(angle),.105,.111,.104);
    }
    profile(head,lemon,1,[[.069,.321],[.118,.335],[.157,.318]]);
  }
  head.scale.x*=1.1;
  head.scale.multiplyScalar(sumo ? .79 : sheikh || noor ? .725 : .684);
  if (!noor) for(const side of [-1,1]) {
    oval(head,skin,side*.26,-.038,.001,.044,.071,.046).rotation.z=side*.19;
  }

  const leg=sumo ? .392 : .469;
  const armLength=sumo ? .35 : .406;
  const sleeve=sheikh ? navy : noor ? jersey : skin;
  const shorts=sumo || mali ? skin : sheikh ? ivory : noor ? jersey : navy;
  const stripe=sheikh ? gold : sumo ? wraps : custom ? trim : lemon;
  const limbs = [-1, 1].map(side => {
    const arm=group(trunk,side*(max ? .354 : sumo ? .452 : sheikh ? .37 : leo ? .385 : custom ? .302 : .327),.639,.01);
    const girth=sumo ? 1.16 : sheikh ? 1.06 : noor ? .92 : leo ? .94 : soft ? .62 : bald ? .69 : .82;
    arm.scale.set(girth,1,girth);
    // Deltoid, biceps, elbow and wrist taper into one another through the swing.
    profile(arm,sleeve,1.04,[[-armLength-.046,0],[-armLength,.094],[-.286,.111],[-.197,.135],[-.108,.141],[-.035,.156],[.04,.145],[.106,.096],[.132,0]]);
    if(!sumo && !sheikh && !noor && !mali && character!=='athlete') {
      profile(arm,jersey,1.1,[[-.141,.153],[-.08,.167],[.015,.17],[.085,.135],[.127,.076],[.143,0]]);
      profile(arm,trim,1.11,[[-.147,.154],[-.122,.162]]);
    }
    const elbow=group(arm,0,-armLength);
    profile(elbow,sleeve,1.08,[[-.36,.062],[-.278,.078],[-.16,.103],[-.093,.124],[-.031,.117],[.04,.085],[.08,0]]);
    profile(elbow,stripe,1.08,[[-.333,.078],[-.309,.086],[-.269,.088]]);
    oval(elbow,skin,0,-.395,-.007,.098,.109,.11);
    oval(elbow,skin,-side*.069,-.387,-.075,.054,.064,.051);
    const thigh=group(hips,side*(sumo ? .227 : leo ? .175 : .137));
    const build=sumo ? 1.26 : leo ? 1.08 : bald ? .77 : soft ? .84 : .91;
    thigh.scale.set(build,1,build);
    const lower=sheikh ? ivory : noor ? jersey : mei ? navy : skin;
    profile(thigh,lower,1.13,[[-leg-.054,0],[-leg,.098],[-leg+.083,.109],[-.243,.139],[-.119,.156],[.008,.135],[.063,0]]);
    if(!sumo && !mali) {
      profile(thigh,shorts,1.16,[[-.307,.138],[-.22,.158],[-.112,.169],[.013,.158],[.086,.093]]);
      if(!noor && !sheikh) profile(thigh,stripe,1.17,[[-.307,.14],[-.283,.147]]);
    }
    const knee=group(thigh,0,-leg);
    profile(knee,lower,1.09,[[-leg,.068],[-leg+.111,.074],[-.241,.098],[-.16,.118],[-.095,.111],[0,.097],[.062,.063],[.078,0]]);
    profile(knee,noor ? hair : wraps,1.1,[[-leg,.08],[-leg+.085,.084],[-leg+.15,.096]]);
    const ankle=group(knee,0,-leg);
    const shoe=sheikh ? hair : custom ? jersey : green;
    if(sumo) {
      oval(ankle,skin,0,-.018,-.072,.117,.078,.198);
    } else {
      oval(ankle,shoe,0,-.019,-.074,.121,.084,.204);
      oval(ankle,shoe,0,.014,.009,.113,.09,.121);
      oval(ankle,ivory,0,-.072,-.077,.127,.031,.215);
      oval(ankle,stripe,0,-.094,-.071,.123,.019,.203);
      oval(ankle,stripe,0,.006,.12,.068,.049,.013);
    }
    return {side,arm,elbow,thigh,knee,ankle};
  });

  let run = 0, lean = 0, twist = 0, headRoll = 0;
  return {
    draw(dt: number, heading: number, speed: number, { phase, air, turnRate, slide, impact, lateral, compression, spin = 0, reach = 0 }: Pose) {
      const alarm = chase?.surprise ?? 0;

      const cycle = phase * Math.PI * 2;
      run = MathUtils.damp(run, speed > .5 ? 1 : 0, 15, dt);
      // The ends of the curls lag the head. Stride is distance-based.
      for (let i=0;i<locks.length;i++) {
        const lock=locks[i];
        const wave=cycle-i*.46;
        const wind=run*Math.min(1,speed/13);
        lock.rotation.x=-wind*(.28+.21*Math.sin(wave))-.59*air+.24*compression-.35*slide;
        lock.rotation.y=.26*wind*Math.sin(wave+.75)-.38*lateral;
      }
      const gait = run * (1 - air) * (1 - slide);
      pivot.rotation.y = -spin;
      // Preserve the feet anchor while making room for the raised hand.
      pivot.scale.setScalar((bald ? .946 : max || leo ? .973 : 1) * (1-.096*reach));
      const yaw = heading + hips.rotation.y;
      hips.rotation.y -= Math.atan2(Math.sin(yaw), Math.cos(yaw)) * (1 - Math.exp(-dt * 23));
      const bank = MathUtils.clamp(turnRate * .042 + lateral * .34 + Math.sin(heading) * .11 * run, -.34, .34);
      lean = MathUtils.damp(lean, bank, 17, dt);
      headRoll = MathUtils.damp(headRoll, lean, 12, dt);
      twist = MathUtils.damp(twist, .17 * Math.cos(cycle) * gait, 32, dt);
      const weight = sumo ? 1.12 : 1;
      const bob = -.044 * Math.cos(2 * cycle) * gait;
      hips.position.y = 2*leg + .075 + bob - (2*leg-.294) * slide - .076 * impact - .07 * weight * compression;
      hips.position.x = .03 * Math.sin(cycle) * gait + .055 * lean;
      // Rotate into a one-heel skid, with the trailing leg tucked underneath.
      // The camera looks towards -Z, so a forward pitch is negative.
      trunk.rotation.set(-.14 * run - .98 * slide - .18 * compression + .29 * impact,
        twist + .38 * slide + .81 * alarm, -.054 * Math.sin(cycle) * gait - lean - .15 * slide);
      head.rotation.set(.115 + .045 * run + .65 * slide + .11 * compression, -twist * .76 + 1.26 * alarm,
        headRoll * .64 + .09 * slide);
      skirt.scale.y=1-.53*slide;
      skirt.rotation.x=.46*slide;
      tie.rotation.x = -.26 + .24 * Math.sin(2 * cycle) * gait - air * .5 + .7 * slide;
      for (const { side, arm, elbow, thigh, knee, ankle } of limbs) {
        const swing = side * Math.cos(cycle), lift = Math.max(0, -side * Math.sin(cycle));
        const trail = side === 1;
        // Counter-swing the arms, then sweep one palm down to brace the slide.
        arm.rotation.z = side * ((sumo ? .26 : .175) + .95 * air + (trail ? .06 : .42) * slide + .55 * impact + 1.14 * alarm);
        arm.rotation.x = -.19 - run*.2 - .86 * swing * gait - air * (.42 + .25 * side) + (trail ? .30 : -.34) * slide;
        elbow.rotation.x = .49 + .91 * run - .19 * swing * gait - (trail ? .85 : 1.03) * slide;
        // Raise one hand clear of the head and keep the other arm out for
        // balance. Both arms blend back to the running pose before contact.
        if (reach > 0) {
          arm.rotation.z = side * MathUtils.lerp(Math.abs(arm.rotation.z), trail ? Math.PI - .38 : .85, reach);
          arm.rotation.x = MathUtils.lerp(arm.rotation.x, trail ? -.28 : -.42, reach);
          elbow.rotation.x = MathUtils.lerp(elbow.rotation.x, trail ? .24 : .71, reach);
        }
        // Solve the two-link chain from each heel target. The planted heel
        // travels backwards while the opposite knee drives forward.
        const z = -.91 * leg * swing * gait - side * .22 * air + (trail ? .29 : -.62) * slide;
        const down = hips.position.y - .106 - leg * .97 * lift * gait - (.32 + .12 * side) * air;
        const bend = Math.acos(Math.min(1, Math.hypot(z, down) / (2*leg)));
        thigh.rotation.z = side * .25 * slide;
        thigh.rotation.x = Math.atan2(-z, down) + bend;
        knee.rotation.x = -2 * bend;
        ankle.rotation.x = -thigh.rotation.x - knee.rotation.x - lift * gait * .72 - .4 * air
          + (trail ? -.75 : .52) * slide;
      }
      renderer.render(scene, camera);
    },
    dispose(releaseContext = false) {
      fabric?.dispose();
      scene.traverse(node => {
        if (node instanceof Mesh) {
          node.geometry.dispose();
          node.material.dispose();
        }
      });
      renderer.dispose();
      if (releaseContext) renderer.forceContextLoss();
    },
  };
}
