import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// GLTFExporter 在 Node 下需要 FileReader 完成 Blob 组装；本资产不含贴图。
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const FPS = 30;
const BODY_NODES = ['BeeBody', 'Head', 'WingL', 'WingR'];
const out = fileURLToPath(new URL('../model/bee-hero.glb', import.meta.url));

const mat = (color, roughness = .6, metalness = .05, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const yellow = mat(0xf2c230, .42, .28);
const gold = mat(0xd79a22, .36, .5);
const black = mat(0x211b16, .66, .08);
const darkBrown = mat(0x4a3020, .82, .02);
const skin = mat(0xe7b98d, .72, 0);
const wingMat = mat(0xeaf4ff, .22, .05, { transparent: true, opacity: .38, side: THREE.DoubleSide, depthWrite: false });
const eyeMat = mat(0x100d0b, .28, .2);
const white = mat(0xffffff, .25, .05);
const ember = new THREE.MeshStandardMaterial({ color: 0xffb21f, emissive: 0xff6a00, emissiveIntensity: .9, roughness: .45 });

function mesh(parent, name, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0]) {
  const object = new THREE.Mesh(geometry, material);
  object.name = name;
  object.position.set(...position);
  object.rotation.set(...rotation);
  object.castShadow = !material.transparent;
  object.receiveShadow = !material.transparent;
  parent.add(object);
  return object;
}

function group(parent, name, position = [0, 0, 0]) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(...position);
  parent.add(g);
  return g;
}

/** 两点之间的圆柱（腿节/触角），避免每个节都手写四元数。 */
function tube(parent, name, from, to, radius, material, radiusEnd = radius) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const direction = b.clone().sub(a);
  const length = direction.length();
  const object = mesh(parent, name, new THREE.CylinderGeometry(radiusEnd, radius, length, 6), material);
  object.position.copy(a).add(b).multiplyScalar(.5);
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return object;
}

function buildBee() {
  const root = new THREE.Group();
  root.name = 'BeeHeroRoot';

  // 蜂体整体悬空；root 仍是脚底（场景落点），飞行高度由 BeeBody 承担。
  const body = group(root, 'BeeBody', [0, .66, 0]);

  // 腹部：黄底 + 三道黑环 + 尾刺。
  const abdomen = group(body, 'Abdomen', [0, -.02, -.23]);
  const belly = mesh(abdomen, 'BeeAbdomen', new THREE.SphereGeometry(.27, 18, 14), yellow);
  belly.scale.set(1, .86, 1.34);
  for (const [z, r, name] of [[-.18, .258, 'BeeStripe1'], [0, .272, 'BeeStripe2'], [.17, .255, 'BeeStripe3']]) {
    const stripe = mesh(abdomen, name, new THREE.CylinderGeometry(r, r, .052, 18, 1, true), black, [0, 0, z]);
    stripe.rotation.x = Math.PI / 2;
    stripe.scale.y = .86;
  }
  const stinger = mesh(abdomen, 'BeeStinger', new THREE.ConeGeometry(.058, .24, 8), gold, [0, -.015, -.48], [-Math.PI / 2, 0, 0]);
  stinger.scale.set(1, 1, .82);

  // 胸部：绒球 + 金色护胸；六条腿从这里垂下。
  const thorax = mesh(body, 'BeeThorax', new THREE.SphereGeometry(.205, 16, 12), gold, [0, .02, .1]);
  thorax.scale.set(1, .92, 1.05);
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI * 2 / 10;
    const tuft = mesh(body, `BeeTuft${i}`, new THREE.ConeGeometry(.032, .11, 5), i % 3 ? darkBrown : gold,
      [Math.cos(a) * .16, .12 + (i % 2) * .025, .08 + Math.sin(a) * .13], [0, 0, a]);
    tuft.rotation.x = .35;
  }

  // 头：黑亮复眼、金色短脸、触角、口器。
  const head = group(body, 'Head', [0, .09, .35]);
  const face = mesh(head, 'BeeFace', new THREE.SphereGeometry(.16, 14, 12), yellow);
  face.scale.set(1, .95, .9);
  for (const side of [-1, 1]) {
    const eye = mesh(head, `BeeEye${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(.071, 10, 8), eyeMat,
      [side * .088, .035, .105]);
    eye.scale.set(.8, 1.25, .72);
    mesh(head, `BeeEyeGlint${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(.018, 5, 4), white,
      [side * .105, .065, .163]);
    // 触角：两节，末端小球
    const base = [side * .065, .13, .03];
    const mid = [side * .095, .27, .10];
    const tip = [side * .13, .34, .16];
    tube(head, `BeeAntenna${side < 0 ? 'L' : 'R'}A`, base, mid, .012, black, .009);
    tube(head, `BeeAntenna${side < 0 ? 'L' : 'R'}B`, mid, tip, .009, black, .006);
    mesh(head, `BeeAntennaTip${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(.025, 6, 5), gold, tip);
  }
  // 口器：两片小钳 + 金色下唇
  for (const side of [-1, 1]) {
    mesh(head, `BeeMandible${side < 0 ? 'L' : 'R'}`, new THREE.ConeGeometry(.025, .08, 5), darkBrown,
      [side * .045, -.11, .105], [.7, 0, side * .35]);
  }
  mesh(head, 'BeeMouth', new THREE.SphereGeometry(.035, 7, 5), ember, [0, -.085, .135]);

  // 双对蜂翼：大而透，翅根在胸部两侧。
  for (const side of [-1, 1]) {
    const wing = group(body, side < 0 ? 'WingL' : 'WingR', [side * .12, .16, .06]);
    const upper = mesh(wing, `BeeWingUpper${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(1, 14, 8), wingMat,
      [side * .31, .06, -.04], [.18, side * .26, side * .22]);
    upper.scale.set(.4, .012, .18);
    const lower = mesh(wing, `BeeWingLower${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(1, 12, 7), wingMat,
      [side * .25, -.005, -.12], [.1, side * .32, side * .18]);
    lower.scale.set(.28, .01, .13);
  }

  // 六条分节腿：前/中/后三对，后腿带花粉篮。
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const z = .16 - i * .17;
      const x = side * .16;
      const hip = [x, -.08, z];
      const knee = [x + side * .10, -.22 - i * .01, z + .06];
      const foot = [x + side * .16, -.36 - i * .02, z + .01];
      tube(body, `BeeLeg${side < 0 ? 'L' : 'R'}${i}Upper`, hip, knee, .018, black, .014);
      tube(body, `BeeLeg${side < 0 ? 'L' : 'R'}${i}Lower`, knee, foot, .014, darkBrown, .009);
      mesh(body, `BeeFoot${side < 0 ? 'L' : 'R'}${i}`, new THREE.SphereGeometry(.018, 5, 4), black, foot);
      if (i === 2) mesh(body, `BeePollen${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(.052, 7, 6), gold,
        [knee[0], knee[1] - .01, knee[2] + .01]);
    }
  }

  // 背部小蜂刺装饰，增加俯视辨识度。
  mesh(body, 'BeeBackMark', new THREE.SphereGeometry(.055, 7, 6), black, [0, .17, -.02]);
  return { root, body, head };
}

function reset(bee) {
  bee.body.position.set(0, .66, 0);
  bee.body.rotation.set(0, 0, 0);
  bee.head.rotation.set(0, 0, 0);
  for (const wing of [bee.body.getObjectByName('WingL'), bee.body.getObjectByName('WingR')]) {
    if (wing) wing.rotation.set(0, 0, 0);
  }
}

function flap(bee, t, amount = .55, speed = 24) {
  const a = Math.sin(t * speed) * amount;
  const left = bee.body.getObjectByName('WingL');
  const right = bee.body.getObjectByName('WingR');
  if (left) left.rotation.z = a;
  if (right) right.rotation.z = -a;
  if (left) left.rotation.y = .16 + Math.cos(t * speed) * .06;
  if (right) right.rotation.y = -.16 - Math.cos(t * speed) * .06;
}

function pose(bee, clip, t, progress) {
  reset(bee);
  const p = progress ? Math.max(0, Math.min(1, t)) : null;
  const k = p === null ? 0 : Math.sin(Math.PI * p);
  switch (clip) {
    case 'idle': {
      bee.body.position.y += Math.sin(t * 3.1) * .035;
      bee.body.position.z += Math.sin(t * 1.7) * .012;
      bee.body.rotation.z = Math.sin(t * 1.4) * .035;
      bee.head.rotation.y = Math.sin(t * 1.1) * .12;
      flap(bee, t, .34, 26);
      break;
    }
    case 'walk': {
      // 飞行巡航：身体前倾、快速上下浮沉，腿随气流后摆。
      bee.body.position.y += Math.sin(t * 7.5) * .045;
      bee.body.position.z += .02 + Math.sin(t * 4.2) * .018;
      bee.body.rotation.x = .14;
      bee.body.rotation.z = Math.sin(t * 3.2) * .035;
      bee.head.rotation.x = -.1;
      flap(bee, t, .62, 30);
      break;
    }
    case 'attack': {
      bee.body.position.z += .3 * k;
      bee.body.position.y += .08 * k + Math.sin(p * Math.PI * 2) * .02;
      bee.body.rotation.x = -.34 * k;
      bee.head.rotation.x = .22 * k;
      flap(bee, t, .5 + .3 * k, 34);
      break;
    }
    case 'cast': {
      bee.body.position.y += .12 + Math.sin(t * 3.6) * .05;
      bee.body.rotation.y = Math.sin(t * 2.5) * .15;
      bee.head.rotation.x = -.12;
      flap(bee, t, .48, 28);
      break;
    }
    case 'flinch': {
      bee.body.position.z -= .16 * k;
      bee.body.position.y += .1 * k;
      bee.body.rotation.x = .3 * k;
      bee.body.rotation.z = Math.sin(p * Math.PI * 3) * .08;
      flap(bee, t, .25, 38);
      break;
    }
    case 'dead': {
      const drop = Math.min(1, p * 1.8);
      bee.body.position.y = .66 - .43 * drop;
      bee.body.position.z = -.08 * drop;
      bee.body.rotation.z = 1.25 * drop;
      bee.head.rotation.x = .2 * drop;
      flap(bee, t, .1, 8);
      break;
    }
    case 'revive': {
      const rise = Math.min(1, p * 1.4);
      bee.body.position.y = .25 + .41 * rise;
      bee.body.rotation.z = 1.25 * (1 - rise);
      bee.head.rotation.x = .2 * (1 - rise);
      flap(bee, t, .3 + .3 * rise, 20);
      break;
    }
    case 'victory': {
      bee.body.position.y += .1 + Math.sin(t * 4) * .06;
      bee.body.rotation.y = t * 3.2;
      bee.body.rotation.z = Math.sin(t * 3.2) * .05;
      bee.head.rotation.y = Math.sin(t * 2) * .15;
      flap(bee, t, .65, 26);
      break;
    }
    case 'crouch': {
      bee.body.position.y -= .25 - Math.sin(t * 3) * .015;
      bee.body.rotation.x = .18;
      bee.body.rotation.z = .05;
      flap(bee, t, .18, 18);
      break;
    }
  }
}

function bakeClip(bee, { name, duration, progress = true }) {
  const frames = Math.max(2, Math.round(duration * FPS));
  const times = [];
  const values = new Map(BODY_NODES.map(nodeName => [nodeName, { position: [], quaternion: [] }]));
  const previous = new Map();
  for (let frame = 0; frame <= frames; frame++) {
    const ratio = frame / frames;
    const t = progress ? ratio : ratio * duration;
    reset(bee);
    pose(bee, name, t, progress);
    times.push(ratio * duration);
    for (const [nodeName, tracks] of values) {
      const node = bee.root.getObjectByName(nodeName);
      if (!node) continue;
      tracks.position.push(node.position.x, node.position.y, node.position.z);
      const q = node.quaternion.clone();
      const last = previous.get(nodeName);
      if (last && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      previous.set(nodeName, q);
      tracks.quaternion.push(q.x, q.y, q.z, q.w);
    }
  }
  const tracks = [];
  for (const [nodeName, data] of values) {
    tracks.push(new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, data.position));
    tracks.push(new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, data.quaternion));
  }
  return new THREE.AnimationClip(name, duration, tracks).optimize();
}

const bee = buildBee();
const clips = [
  { name: 'idle', duration: 2.64, progress: false },
  { name: 'walk', duration: 1, progress: false },
  { name: 'attack', duration: .85 },
  { name: 'cast', duration: 1.2, progress: false },
  { name: 'flinch', duration: .64 },
  { name: 'dead', duration: 1.25 },
  { name: 'revive', duration: .9 },
  { name: 'victory', duration: 2.2, progress: false },
  { name: 'crouch', duration: .7 },
];
const baked = clips.map(clip => bakeClip(bee, clip));
reset(bee);
const data = await new GLTFExporter().parseAsync(bee.root, { binary: true, animations: baked, trs: true });
const bytes = Buffer.from(data);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, bytes);
console.log(`bee-hero.glb · ${bytes.byteLength} bytes · ${baked.length} clips · height ${new THREE.Box3().setFromObject(bee.root, true).max.y.toFixed(3)}m`);
