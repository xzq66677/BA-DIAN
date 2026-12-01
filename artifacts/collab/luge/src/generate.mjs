import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createLugeRig } from '../../../../client/src/battle3d/characters/luge.ts';
import { applyHairStyle } from '../../../../client/src/battle3d/characters/hair-style.ts';

// GLTFExporter 在 Node 下需要 FileReader 完成 Blob 组装；本资产不含贴图。
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const FPS = 30;
// 小撸哥使用 kit.ts 的短身骨架关节名（pelvis/body/head/armL...）。
const BODY_NODES = ['pelvis', 'body', 'head', 'armL', 'armR', 'elbowL', 'elbowR', 'thighL', 'thighR', 'kneeL', 'kneeR'];

const clips = [
  { name: 'idle', duration: 2.64, progress: false, pose: (r, t) => r.idle(t) },
  { name: 'walk', duration: 1, progress: false, pose: (r, t) => r.walk(t) },
  { name: 'attack', duration: 0.85, pose: (r, t) => r.attackSwing(t) },
  { name: 'cast', duration: 1.2, progress: false, pose: (r, t) => r.cast(t) },
  { name: 'flinch', duration: 0.64, pose: (r, t) => r.flinch(t) },
  { name: 'dead', duration: 1.25, pose: (r, t) => r.dead(t) },
  { name: 'revive', duration: 0.9, pose: (r, t) => r.reviveRise(t) },
  { name: 'victory', duration: 2.2, progress: false, pose: (r, t) => r.cheer(t) },
  { name: 'crouch', duration: 0.7, pose: (r, t) => r.crouch(t) },
  { name: 'split', duration: 0.9, pose: (r, t) => r.split(t) },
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

const rig = createLugeRig(1);
rig.root.name = 'LugeRoot';
applyHairStyle(rig, 'luge');
rig.resetPose();
const baked = clips.map(bakeClip.bind(null, rig));
const data = await new GLTFExporter().parseAsync(rig.root, {
  binary: true, animations: baked, trs: true,
});
const out = new URL('../model/luge.glb', import.meta.url);
await mkdir(dirname(out.pathname), { recursive: true });
const bytes = Buffer.from(data);
await writeFile(out, bytes);
console.log(`luge.glb · ${bytes.byteLength} bytes · ${baked.length} clips · height ${rig.headHeight().toFixed(3)}m`);
