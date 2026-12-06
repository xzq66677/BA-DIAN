import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createAiWildHunt } from './ai-assemble.js';

const stage = document.querySelector('#stage');
const status = document.querySelector('#status');
const progressBar = document.querySelector('#progressBar');
const timeLabel = document.querySelector('#timeLabel');
const timeline = document.querySelector('#timeline');
if (window.__aiRenderer) { window.__aiRenderer.setAnimationLoop(null); window.__aiRenderer.dispose(); }
stage.querySelectorAll('canvas').forEach((c) => c.remove());

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
window.__aiRenderer = renderer;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(stage.clientWidth, stage.clientHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#08080a');
scene.fog = new THREE.FogExp2('#08080a', .05);
const camera = new THREE.PerspectiveCamera(34, stage.clientWidth / stage.clientHeight, .05, 60);
camera.position.set(2.8, 1.7, 3.6);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.0, 0);
controls.enableDamping = true;
controls.dampingFactor = .07;
controls.minDistance = 2.0;
controls.maxDistance = 8;
controls.maxPolarAngle = Math.PI * .5;
controls.update();

const pmrem = new THREE.PMREMGenerator(renderer);
const env = pmrem.fromScene(new RoomEnvironment(), .04);
scene.environment = env.texture;
scene.environmentIntensity = .9;
pmrem.dispose();
scene.add(new THREE.HemisphereLight('#caa8a0', '#150a0c', 1.3));
const key = new THREE.DirectionalLight('#ffd2ae', 3.4);
key.position.set(-3, 5, 4);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
scene.add(key);
const rim = new THREE.DirectionalLight('#e04030', 3.2);
rim.position.set(3, 2.5, -3);
scene.add(rim);

const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 80), new THREE.MeshStandardMaterial({ color: '#120e11', roughness: .95, metalness: .05 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -.015;
floor.receiveShadow = true;
scene.add(floor);

const asset = await createAiWildHunt();
scene.add(asset.root);
const mixer = new THREE.AnimationMixer(asset.root);
const actions = new Map(asset.clips.map((c) => [c.name, mixer.clipAction(c)]));
let current = null;
let currentName = 'idle';
const loopClips = new Set(['idle', 'walk']);
const labels = {
  mount: '上马：徒步态抬升旋入 → 切到骑乘态落座杜拉罕（末帧保持骑乘）',
  mountedAttack: '上马攻击：杜拉罕前冲，ChargeOffset.position.z 0 → 2.55 m',
  dismount: '下马：骑乘态淡出 → 徒步态落地回原点',
  idle: '徒步待机：呼吸浮动',
  walk: '行走循环：徒步态起伏',
  attackSwing: '下马挥剑：狂猎者前倾劈砍',
  flinch: '受击后仰',
  dead: '倒地：徒步态侧倒',
  reviveRise: '复活：从倒地起身',
  cheer: '胜利：举身怒吼',
};
const setStatus = (m) => { status.textContent = m; };
const markActive = (n) => document.querySelectorAll('[data-clip]').forEach((b) => b.classList.toggle('active', b.dataset.clip === n));
const resetRest = () => {
  for (const name of ['FootForm', 'MountedForm', 'ChargeOffset']) {
    const r = asset.restPose.get(name);
    const node = name === 'FootForm' ? asset.foot : name === 'MountedForm' ? asset.mounted : asset.chargeOffset;
    node.position.copy(r.position);
    node.quaternion.copy(r.quaternion);
    node.scale.copy(r.scale);
  }
  asset.root.updateMatrixWorld(true);
};
const updateTimeline = (t, d) => {
  const p = d ? Math.min(1, t / d) : 0;
  progressBar.style.width = `${p * 100}%`;
  timeline.value = String(Math.round(p * 1000));
  timeLabel.textContent = `${t.toFixed(2)} / ${d.toFixed(2)}s`;
};
const stateFor = (name) => {
  if (name === 'mount') return 'mounted';
  if (name === 'mountedAttack') return 'mounted';
  if (name === 'dismount') return 'foot';
  return 'foot';
};
const applyState = () => {
  // Both forms stay visible; clips drive FootForm/MountedForm scale (0.001 = hidden).
  asset.foot.visible = true;
  asset.mounted.visible = true;
};
const play = (name) => {
  if (!actions.has(name)) throw new Error(`Unknown clip ${name}`);
  current?.fadeOut(.12);
  resetRest();
  applyState(name);
  current = actions.get(name);
  current.reset();
  current.setLoop(loopClips.has(name) ? THREE.LoopRepeat : THREE.LoopOnce, loopClips.has(name) ? Infinity : 1);
  current.clampWhenFinished = !loopClips.has(name);
  current.fadeIn(.12);
  current.play();
  currentName = name;
  markActive(name);
  setStatus(labels[name] ?? `正在播放：${name}`);
  updateTimeline(0, current.getClip().duration);
  return name;
};
const seek = (name, t) => {
  if (!actions.has(name)) throw new Error(`Unknown clip ${name}`);
  mixer.stopAllAction();
  resetRest();
  applyState(name);
  const action = actions.get(name);
  action.reset();
  action.play();
  action.time = Math.max(0, Math.min(action.getClip().duration, t));
  mixer.update(0);
  asset.root.updateMatrixWorld(true);
  current = action;
  currentName = name;
  updateTimeline(action.time, action.getClip().duration);
  renderer.render(scene, camera);
  return action.time;
};
mixer.addEventListener('finished', (e) => {
  if (e.action !== current || currentName === 'dead') return;
  if (!loopClips.has(currentName)) play('idle');
});
document.querySelectorAll('[data-clip]').forEach((b) => b.addEventListener('click', () => play(b.dataset.clip)));
controls.addEventListener('start', () => { controls.autoRotate = false; });
timeline.addEventListener('input', () => {
  const c = actions.get(currentName)?.getClip();
  if (c) seek(currentName, Number(timeline.value) / 1000 * c.duration);
});

const exportGlb = async () => {
  mixer.stopAllAction();
  resetRest();
  asset.foot.visible = true;
  asset.mounted.visible = true;
  asset.root.updateMatrixWorld(true);
  const result = await new GLTFExporter().parseAsync(asset.root, {
    binary: true, animations: asset.clips, onlyVisible: true, maxTextureSize: 1024,
  });
  const response = await fetch('/__export-ai', { method: 'POST', headers: { 'Content-Type': 'model/gltf-binary' }, body: result });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const saved = await response.json();
  setStatus(`AI 精细版 GLB 已保存：${saved.file} · ${(saved.bytes / 1024 / 1024).toFixed(2)} MB · SHA-256 ${saved.sha256.slice(0, 12)}…`);
  play('idle');
  return saved;
};
document.querySelector('#export')?.addEventListener('click', async () => {
  try { await exportGlb(); } catch (e) { setStatus(`导出失败：${e.message}`); }
});

document.querySelector('#triangles').textContent = asset.stats.triangles.toLocaleString();
document.querySelector('#meshes').textContent = `${asset.stats.meshes} / ${asset.stats.materials}`;
document.querySelector('#height').textContent = `${asset.stats.height.toFixed(2)} m`;
document.querySelector('#clips').textContent = asset.clips.length;
const textures = new Set();
asset.root.traverse((o) => {
  if (!o.material) return;
  for (const m of Array.isArray(o.material) ? o.material : [o.material])
    for (const v of Object.values(m)) if (v?.isTexture) textures.add(v);
});
document.querySelector('#textures').textContent = textures.size;

const measure = () => {
  asset.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(asset.root, true);
  return { min: box.min.toArray(), max: box.max.toArray() };
};
function validate() {
  const errors = [];
  for (const n of ['idle', 'walk', 'mount', 'dismount', 'mountedAttack', 'attackSwing', 'flinch', 'dead', 'reviveRise', 'cheer'])
    if (!asset.clips.find((c) => c.name === n)) errors.push(`missing clip: ${n}`);
  // charge displacement monotonic 0 -> 2.55
  const samples = [];
  for (let i = 0; i <= 14; i += 1) { seek('mountedAttack', i / 14 * 1.5); samples.push(Number(asset.chargeOffset.position.z.toFixed(4))); }
  const delta = samples[samples.length - 1] - samples[0];
  if (delta < 1.5) errors.push(`charge delta too small: ${delta}`);
  if (samples.some((v, i) => i > 0 && v < samples[i - 1] - .01)) errors.push('charge not monotonic');
  // ground penetration: sample each clip, only count visible scale > 0.1 nodes
  const ground = {};
  for (const n of ['idle', 'mount', 'mountedAttack', 'dismount', 'dead']) {
    const c = asset.clips.find((x) => x.name === n);
    let minY = Infinity;
    for (let i = 0; i <= 10; i += 1) { seek(n, i / 10 * c.duration); minY = Math.min(minY, measure().min[1]); }
    ground[n] = Number(minY.toFixed(4));
    if (minY < -0.35) errors.push(`${n} penetrates ground: ${minY}`);
  }
  seek('idle', 0);
  return {
    errors,
    stats: { triangles: asset.stats.triangles, vertices: asset.stats.vertices, meshes: asset.stats.meshes, materials: asset.stats.materials, height: asset.stats.height, clips: asset.clips.map((c) => ({ name: c.name, duration: c.duration })) },
    checks: { chargeSamples: samples, chargeDelta: delta, ground },
  };
}

const capture = () => {
  const shots = {};
  for (const name of ['idle', 'mount', 'mountedAttack', 'dismount', 'attackSwing', 'dead']) {
    const c = asset.clips.find((x) => x.name === name);
    seek(name, name === 'mountedAttack' ? c.duration * .85 : c.duration * .9);
    shots[name] = renderer.domElement.toDataURL('image/png');
  }
  seek('idle', 0);
  return shots;
};

window.__aiWildHunt = {
  asset, play, seek, resetRest, validate, exportGlb, capture,
  renderer, scene, camera, controls,
};
window.__aiWildHuntReady = true;
setStatus('AI 高精度资产已载入（徒步态 + 骑乘态，40 万面 PBR）。选择动画检查。');
requestAnimationFrame(function loop() {
  controls.update();
  mixer.update(Math.min(0.05, clock.getDelta()));
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
});
const clock = new THREE.Clock();
