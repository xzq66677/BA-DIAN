import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Humanoid, buildProp } from '../../../client/src/battle3d/rig.ts';

// GLTFExporter 在 Node 下需要 FileReader 完成 Blob 组装；本资产不含贴图。
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const FPS = 30;
const BODY_NODES = ['Hips', 'Torso', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'];

function std(color, roughness = 0.62, metalness = 0.06, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function mesh(parent, name, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0]) {
  const object = new THREE.Mesh(geometry, material);
  object.name = name;
  object.position.set(...position);
  object.rotation.set(...rotation);
  parent.add(object);
  return object;
}

/** 蜜蜂侠外观：黄黑条纹、背部半透明蜂翼、触角、右手尾刺。 */
export function decorateBee(h) {
  const black = std(0x2a2620, 0.55, 0.05);
  const gold = std(0xf0c040, 0.35, 0.35);
  // 蜜蜂侠：金色头壳 + 黑色头带，眼睛在黑色面部上更清晰。
  const head = h.root.getObjectByName('Head');
  const headShell = head?.children.find(child =>
    child instanceof THREE.Mesh && child.geometry instanceof THREE.SphereGeometry && child.geometry.parameters.radius === 0.22);
  if (headShell instanceof THREE.Mesh) {
    headShell.material = gold;
    h.mats.push(gold);
  }
  if (head) {
    mesh(head, 'BeeHeadBand', new THREE.CylinderGeometry(0.224, 0.224, 0.045, 16, 1, true), black,
      [0, 0.075, 0]);
  }
  for (const y of [0.14, 0.3, 0.42]) {
    const band = mesh(h.torso, `BeeStripe${y}`, new THREE.CylinderGeometry(0.218, 0.218, 0.045, 12, 1, true), black, [0, y, 0]);
    band.rotation.y = Math.PI / 12;
  }
  const wingMat = std(0xf2f6ff, 0.25, 0.1, {
    transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false,
  });
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = side < 0 ? 'WingL' : 'WingR';
    pivot.position.set(side * 0.14, 0.2, -0.02);
    h.back.add(pivot);
    // 双叶蜂翼：上大下小，向上外侧展开，正面也能读到半透明轮廓。
    const upper = mesh(pivot, `BeeWingUpper${side < 0 ? 'L' : 'R'}`,
      new THREE.SphereGeometry(1, 12, 8), wingMat,
      [side * 0.22, 0.1, -0.02], [-1.05, side * 0.15, side * 0.55]);
    upper.scale.set(0.27, 0.014, 0.15);
    const lower = mesh(pivot, `BeeWingLower${side < 0 ? 'L' : 'R'}`,
      new THREE.SphereGeometry(1, 10, 7), wingMat,
      [side * 0.14, 0.02, -0.01], [-0.95, side * 0.1, side * 0.45]);
    lower.scale.set(0.17, 0.012, 0.1);
    wings.push(pivot);
  }
  for (const side of [-1, 1]) {
    const antenna = mesh(h.headTop, `BeeAntenna${side < 0 ? 'L' : 'R'}`,
      new THREE.CylinderGeometry(0.008, 0.012, 0.2, 5), black,
      [side * 0.09, 0.12, 0.03], [0.25, 0, side * -0.32]);
    mesh(antenna, `BeeAntennaTip${side < 0 ? 'L' : 'R'}`,
      new THREE.SphereGeometry(0.025, 6, 6), gold, [0, 0.11, 0]);
  }
  const spike = mesh(h.handR, 'BeeStinger', new THREE.ConeGeometry(0.045, 0.32, 8), gold,
    [0, 0, 0.14], [Math.PI / 2, 0, 0]);
  spike.scale.set(1, 1, 0.9);
  return wings;
}

/** 麦克雷外观：宽檐帽、红色披风/poncho、胡茬、雪茄、右手左轮。 */
export function decorateMcree(h) {
  const leather = std(0x4a2e1c, 0.78, 0.04);
  const red = std(0x8f2f27, 0.68, 0.04, { side: THREE.DoubleSide });
  const gold = std(0xd8b04a, 0.4, 0.45);
  const hat = new THREE.Group();
  hat.name = 'CowboyHat';
  hat.position.y = 0.06;
  h.headTop.add(hat);
  mesh(hat, 'CowboyHatBrim', new THREE.CylinderGeometry(0.31, 0.33, 0.035, 16), leather, [0, 0, 0]);
  mesh(hat, 'CowboyHatCrown', new THREE.CylinderGeometry(0.15, 0.19, 0.2, 12), leather, [0, 0.115, 0]);
  mesh(hat, 'CowboyHatBand', new THREE.CylinderGeometry(0.158, 0.158, 0.035, 12, 1, true), gold, [0, 0.06, 0]);
  const poncho = mesh(h.torso, 'McreePoncho', new THREE.CylinderGeometry(0.3, 0.46, 0.56, 8, 1, true), red, [0, 0.3, 0]);
  poncho.scale.z = 0.82;
  mesh(h.torso, 'McreeBelt', new THREE.BoxGeometry(0.43, 0.08, 0.32), leather, [0, 0.03, 0]);
  mesh(h.torso, 'McreeBuckle', new THREE.BoxGeometry(0.09, 0.07, 0.02), gold, [0, 0.03, 0.17]);
  const head = h.root.getObjectByName('Head');
  mesh(head, 'McreeBeard', new THREE.BoxGeometry(0.19, 0.1, 0.08), std(0x2b211a, 0.9), [0, -0.11, 0.16]);
  mesh(head, 'McreeCigar', new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5), std(0x6b3b1f, 0.8), [0.11, -0.06, 0.19], [Math.PI / 2, 0, 0.2]);
  const revolver = buildProp('revolver').hand;
  if (revolver) {
    revolver.name = 'McreeRevolver';
    h.handR.add(revolver);
  }
  return [];
}

function applyPose(h, id, clip, t) {
  if (clip === 'idle') return h.idle(t);
  if (clip === 'walk') return h.walk(t);
  if (clip === 'attack') return id === 'bee-hero' ? h.attackSting(t) : h.attackShoot(t);
  if (clip === 'cast') return h.cast(t);
  if (clip === 'flinch') return h.flinch(t);
  if (clip === 'dead') return h.dead(t);
  if (clip === 'revive') return h.reviveRise(t);
  if (clip === 'victory') return h.cheer(t);
  if (clip === 'reload') return h.reload(t);
  if (clip === 'roll') return h.roll(t);
  if (clip === 'heal') return h.healBullet(t);
  if (clip === 'highNoon') return h.highNoon(t);
  if (clip === 'crouch') return h.crouch(t);
  return h.idle(t);
}

function wingFlap(clip, t, progress) {
  if (clip === 'attack') return Math.sin(progress * Math.PI * 10) * 0.5;
  if (clip === 'cast') return Math.sin(t * 8) * 0.36;
  if (clip === 'idle') return Math.sin(t * 7) * 0.12;
  if (clip === 'walk') return Math.sin(t * 9) * 0.18;
  return 0;
}

function bakeClip(h, id, clip, duration, progress, wings) {
  const frames = Math.max(2, Math.round(duration * FPS));
  const times = [];
  const values = new Map([...BODY_NODES, ...(wings.length ? ['WingL', 'WingR'] : [])]
    .map(name => [name, { position: [], quaternion: [] }]));
  const previous = new Map();
  for (let frame = 0; frame <= frames; frame++) {
    const ratio = frame / frames;
    const t = progress ? ratio : ratio * duration;
    h.resetPose();
    applyPose(h, id, clip, t);
    if (wings.length) {
      const flap = wingFlap(clip, t, ratio);
      for (const wing of wings) {
        const sign = wing.name === 'WingL' ? 1 : -1;
        wing.rotation.y = sign * (0.18 + flap);
        wing.rotation.z = sign * -0.12;
      }
    }
    times.push(ratio * duration);
    for (const [name, tracks] of values) {
      const node = h.root.getObjectByName(name);
      if (!node) continue;
      tracks.position.push(node.position.x, node.position.y, node.position.z);
      const q = node.quaternion.clone();
      const last = previous.get(name);
      if (last && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      previous.set(name, q);
      tracks.quaternion.push(q.x, q.y, q.z, q.w);
    }
  }
  const tracks = [];
  for (const [name, data] of values) {
    tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`, times, data.position));
    tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, data.quaternion));
  }
  return new THREE.AnimationClip(clip, duration, tracks).optimize();
}

/** 生成一个角色的 GLB：程序化人形 + 外观件 + 烘焙动作。 */
export async function buildCharacterGlb({ id, rootName, colors, decorate, clips, out }) {
  const h = new Humanoid(colors);
  h.root.name = rootName;
  const wings = decorate ? decorate(h) : [];
  const baked = clips.map(({ name, duration, progress = true }) =>
    bakeClip(h, id, name, duration, progress, wings));
  // 静态场景保持与 idle 第 0 帧一致的站姿，运行时 mixer 接管后从 rest 过渡。
  h.resetPose();
  const data = await new GLTFExporter().parseAsync(h.root, {
    binary: true, animations: baked, trs: true,
  });
  const bytes = Buffer.from(data);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, bytes);
  console.log(`${id}.glb · ${bytes.byteLength} bytes · ${baked.length} clips`);
  return { bytes: bytes.byteLength, clips: baked.map(c => ({ name: c.name, duration: c.duration })) };
}
