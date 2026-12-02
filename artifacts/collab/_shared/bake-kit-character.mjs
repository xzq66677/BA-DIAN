/**
 * 把 client/src/battle3d/characters 下 kit.ts 专属 rig 逐帧采样烘焙为 GLB。
 * 说明：kit rig 的关节命名与 Humanoid 不同，因此不能走 build-character-glb.mjs
 * 的 Humanoid 分支；本工具供马保国/今日勇者/大屁孩等 kit rig 复用。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { applyHairStyle } from '../../../client/src/battle3d/characters/hair-style.ts';

globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const FPS = 30;
const BODY_NODES = ['pelvis', 'body', 'head', 'headTop', 'armL', 'armR', 'elbowL', 'elbowR', 'thighL', 'thighR', 'kneeL', 'kneeR'];

const CLIPS = [
  { name: 'idle', duration: 2.64, progress: false, pose: (r, t) => r.idle(t) },
  { name: 'walk', duration: 1, progress: false, pose: (r, t) => r.walk(t) },
  { name: 'attack', duration: 0.9, progress: true, pose: (r, t) => r.attackSwing(t) },
  { name: 'cast', duration: 1.2, progress: false, pose: (r, t) => r.cast(t) },
  { name: 'flinch', duration: 0.64, pose: (r, t) => r.flinch(t) },
  { name: 'dead', duration: 1.25, pose: (r, t) => r.dead(t) },
  { name: 'revive', duration: 0.9, pose: (r, t) => r.reviveRise(t) },
  { name: 'victory', duration: 2.2, progress: false, pose: (r, t) => r.cheer(t) },
  { name: 'crouch', duration: 0.7, pose: (r, t) => r.crouch(t) },
];

function bakeClip(rig, { name, duration, progress, pose }) {
  const frames = Math.max(2, Math.round(duration * FPS));
  const times = [];
  const values = new Map(BODY_NODES.map(nodeName => [nodeName, { position: [], quaternion: [] }]));
  const previous = new Map();
  for (let frame = 0; frame <= frames; frame++) {
    const ratio = frame / frames;
    const t = progress ? ratio : ratio * duration;
    rig.resetPose();
    pose(rig, t);
    times.push(ratio * duration);
    for (const [nodeName, tracks] of values) {
      const node = rig.root.getObjectByName(nodeName);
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

export async function bakeKitCharacter({ id, rootName, createRig, out, label, hairStyle = true }) {
  const rig = createRig(1);
  rig.root.name = rootName;
  if (hairStyle) applyHairStyle(rig, id);
  rig.resetPose();
  const baked = CLIPS.map(clip => {
    rig.resetPose();
    return bakeClip(rig, clip);
  });
  // 静态场景与 idle 第 0 帧一致；播放时 mixer 从 rest 过渡。
  rig.resetPose();
  const data = await new GLTFExporter().parseAsync(rig.root, {
    binary: true, animations: baked, trs: true,
  });
  const bytes = Buffer.from(data);
  const target = typeof out === 'string' ? out : fileURLToPath(out);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, bytes);
  console.log(`${id}.glb · ${bytes.byteLength} bytes · ${baked.length} clips · height ${rig.headHeight().toFixed(3)}m · ${label}`);
}
