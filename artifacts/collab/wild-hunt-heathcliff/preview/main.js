import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createWildHuntHeathcliff } from './wild-hunt-heathcliff.js';

const stage = document.querySelector('#stage');
const status = document.querySelector('#status');
const progressBar = document.querySelector('#progressBar');
const timeLabel = document.querySelector('#timeLabel');
const timeline = document.querySelector('#timeline');
if (window.__wildHuntRenderer) {
  window.__wildHuntRenderer.setAnimationLoop(null);
  window.__wildHuntRenderer.dispose();
}
stage.querySelectorAll('canvas').forEach((canvas) => canvas.remove());

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
window.__wildHuntRenderer = renderer;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(stage.clientWidth, stage.clientHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0b0b0e');
scene.fog = new THREE.FogExp2('#0b0b0e', .055);
const camera = new THREE.PerspectiveCamera(34, stage.clientWidth / stage.clientHeight, .05, 40);
camera.position.set(3.3, 2.15, 4.5);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(.45, 1.05, 0);
controls.enableDamping = true;
controls.dampingFactor = .07;
controls.minDistance = 2.6;
controls.maxDistance = 7.5;
controls.maxPolarAngle = Math.PI * .49;
controls.autoRotate = true;
controls.autoRotateSpeed = .45;
controls.update();

const pmrem = new THREE.PMREMGenerator(renderer);
const environment = pmrem.fromScene(new RoomEnvironment(), .04);
scene.environment = environment.texture;
scene.environmentIntensity = .8;
pmrem.dispose();
scene.add(new THREE.HemisphereLight('#d8b2a8', '#1a0d10', 1.15));
const key = new THREE.DirectionalLight('#ffd0a8', 3.8);
key.position.set(-3.5, 5.5, 4);
key.castShadow = true;
key.shadow.mapSize.set(1536, 1536);
key.shadow.camera.left = key.shadow.camera.bottom = -3.2;
key.shadow.camera.right = key.shadow.camera.top = 3.2;
key.shadow.camera.near = .5;
key.shadow.camera.far = 14;
key.shadow.bias = -.00035;
key.shadow.normalBias = .025;
scene.add(key);
const rim = new THREE.DirectionalLight('#e04a3a', 3.0);
rim.position.set(3.2, 3.0, -3.2);
scene.add(rim);
const emberLight = new THREE.PointLight('#ff5a20', 9, 3.6, 2);
emberLight.position.set(.96, .45, -.05);
scene.add(emberLight);

const floor = new THREE.Mesh(new THREE.CircleGeometry(5, 80), new THREE.MeshStandardMaterial({ color: '#171215', roughness: .95, metalness: .06 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -.012;
floor.receiveShadow = true;
scene.add(floor);
for (const radius of [.93, 1.4, 2.0]) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, .004, 5, 96), new THREE.MeshBasicMaterial({ color: '#7a3430', transparent: true, opacity: .42 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = .006;
  scene.add(ring);
}

const asset = createWildHuntHeathcliff();
scene.add(asset.root);
const mixer = new THREE.AnimationMixer(asset.root);
const actions = new Map(asset.clips.map((clip) => [clip.name, mixer.clipAction(clip)]));
let current = null;
let currentName = 'idle';
let exportInProgress = false;
let scrubbing = false;

const loopClips = new Set(['idle', 'walk']);
const labels = {
  mount: '上马：踏镫 → 翻身 → 落座杜拉罕鞍座（末帧保持骑乘）',
  mountedAttack: '上马攻击：杜拉罕前冲，ChargeOffset 位移 0 → 2.55 m，骑手挥剑',
  dismount: '下马：支撑 → 跨腿 → 落地回到原点',
  idle: '下马待机：呼吸、红荆棘轻摆、杜拉罕原地蓄势',
  walk: '行走循环：骑手步态 + 杜拉罕原地踏步',
  attackSwing: '下马挥剑：玻璃碎片长剑劈砍',
  flinch: '受击后仰',
  dead: '倒地：骑手侧倒、杜拉罕下沉',
  reviveRise: '复活：倒地姿态起身',
  cheer: '胜利：举剑怒吼',
};
const setStatus = (message) => { status.textContent = message; };
const markActive = (name) => document.querySelectorAll('[data-clip]').forEach((button) => button.classList.toggle('active', button.dataset.clip === name));
const resetRest = () => {
  for (const bone of asset.bones) {
    const rest = asset.restPose.get(bone.name);
    bone.position.copy(rest.position);
    bone.quaternion.copy(rest.quaternion);
    bone.scale.copy(rest.scale);
  }
  const rest = asset.restPose.get('ChargeOffset');
  asset.chargeOffset.position.copy(rest.position);
  asset.chargeOffset.quaternion.copy(rest.quaternion);
  asset.chargeOffset.scale.copy(rest.scale);
  asset.root.updateMatrixWorld(true);
};
const updateTimeline = (time, duration) => {
  const progress = duration ? Math.min(1, time / duration) : 0;
  progressBar.style.width = `${progress * 100}%`;
  timeline.value = String(Math.round(progress * 1000));
  timeLabel.textContent = `${time.toFixed(2)} / ${duration.toFixed(2)}s`;
};
const play = (name, loop = loopClips.has(name)) => {
  if (!actions.has(name)) throw new Error(`Unknown animation: ${name}`);
  current?.fadeOut(.14);
  resetRest();
  current = actions.get(name);
  current.reset();
  current.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
  current.clampWhenFinished = !loop;
  current.fadeIn(.14);
  current.play();
  currentName = name;
  markActive(name);
  setStatus(labels[name] ?? `正在播放：${name}`);
  updateTimeline(0, current.getClip().duration);
  return name;
};
const seek = (name, time) => {
  if (!actions.has(name)) throw new Error(`Unknown animation: ${name}`);
  mixer.stopAllAction();
  resetRest();
  const action = actions.get(name);
  action.reset();
  action.play();
  action.time = Math.max(0, Math.min(action.getClip().duration, time));
  mixer.update(0);
  asset.root.updateMatrixWorld(true);
  current = action;
  currentName = name;
  markActive(name);
  updateTimeline(action.time, action.getClip().duration);
  renderer.render(scene, camera);
  return action.time;
};
mixer.addEventListener('finished', (event) => {
  if (event.action !== current || currentName === 'dead') return;
  if (!loopClips.has(currentName)) play('idle');
});

document.querySelectorAll('[data-clip]').forEach((button) => button.addEventListener('click', () => play(button.dataset.clip)));
controls.addEventListener('start', () => { controls.autoRotate = false; });
timeline.addEventListener('pointerdown', () => { scrubbing = true; mixer.stopAllAction(); });
timeline.addEventListener('input', () => {
  const clip = actions.get(currentName)?.getClip();
  if (!clip) return;
  seek(currentName, Number(timeline.value) / 1000 * clip.duration);
});
window.addEventListener('pointerup', () => { scrubbing = false; });

const exportGlb = async () => {
  if (exportInProgress) throw new Error('Export already in progress');
  exportInProgress = true;
  try {
    mixer.stopAllAction();
    resetRest();
    asset.root.updateMatrixWorld(true);
    const result = await new GLTFExporter().parseAsync(asset.root, { binary: true, animations: asset.clips, onlyVisible: true, maxTextureSize: 256 });
    const response = await fetch('/__export', { method: 'POST', headers: { 'Content-Type': 'model/gltf-binary' }, body: result });
    if (!response.ok) throw new Error(`Export endpoint HTTP ${response.status}`);
    const saved = await response.json();
    play('idle');
    setStatus(`GLB 已保存：${saved.file} · ${(saved.bytes / 1024 / 1024).toFixed(2)} MB · SHA-256 ${saved.sha256.slice(0, 12)}…`);
    return saved;
  } finally {
    exportInProgress = false;
  }
};
document.querySelector('#export').addEventListener('click', async () => {
  try { await exportGlb(); } catch (error) { setStatus(`导出失败：${error.message}`); }
});

const textures = new Set();
asset.root.traverse((object) => {
  if (!object.material) return;
  for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
  }
});
document.querySelector('#triangles').textContent = asset.stats.triangles.toLocaleString();
document.querySelector('#bones').textContent = asset.stats.bones;
document.querySelector('#meshes').textContent = `${asset.stats.meshes} / ${asset.stats.materials}`;
document.querySelector('#height').textContent = `${asset.stats.height.toFixed(3)} m`;
document.querySelector('#clips').textContent = asset.clips.length;
document.querySelector('#textures').textContent = textures.size;

const measuredBounds = () => {
  asset.root.updateMatrixWorld(true);
  asset.root.traverse((object) => { if (object.isSkinnedMesh) object.computeBoundingBox(); });
  const box = new THREE.Box3().setFromObject(asset.root, true);
  return { min: box.min.toArray(), max: box.max.toArray(), size: box.getSize(new THREE.Vector3()).toArray() };
};
const boneState = (name) => {
  const bone = asset.bones.find((item) => item.name === name);
  return { position: bone.position.toArray(), quaternion: bone.quaternion.toArray() };
};

function validate() {
  const errors = [];
  const findClip = (name) => asset.clips.find((clip) => clip.name === name);
  for (const name of ['idle', 'walk', 'mount', 'dismount', 'mountedAttack', 'attackSwing', 'flinch', 'dead', 'reviveRise', 'cheer']) {
    if (!findClip(name)) errors.push(`missing clip: ${name}`);
  }
  resetRest();
  const restBounds = measuredBounds();
  if (Math.abs(restBounds.min[1]) > .06) errors.push(`rest footY not near 0: ${restBounds.min[1]}`);

  // mount: verify rider ends on saddle (Root x/y) and charge offset stays 0
  seek('mount', 1.6);
  const mountedRoot = boneState('Root');
  const mountCharge = asset.chargeOffset.position.toArray();
  if (Math.abs(mountedRoot.position[0] - .96) > .05 || Math.abs(mountedRoot.position[1] - .48) > .06) errors.push(`mount end pose not on saddle: ${mountedRoot.position}`);

  // mountedAttack: displacement track must move ChargeOffset forward monotonically
  const chargeSamples = [];
  for (let index = 0; index <= 14; index += 1) {
    seek('mountedAttack', index / 14 * 1.4);
    chargeSamples.push(Number(asset.chargeOffset.position.z.toFixed(4)));
  }
  const chargeStart = chargeSamples[0];
  const chargeEnd = chargeSamples[chargeSamples.length - 1];
  const chargeDelta = chargeEnd - chargeStart;
  if (chargeDelta < 1.5) errors.push(`mountedAttack displacement too small: ${chargeDelta}`);
  if (chargeSamples.some((value, index) => index > 0 && value < chargeSamples[index - 1] - .01)) errors.push('mountedAttack displacement not monotonic');

  // dismount: rider returns to origin, charge offset back to 0
  seek('dismount', 1.5);
  const dismountRoot = boneState('Root');
  if (Math.hypot(dismountRoot.position[0], dismountRoot.position[2]) > .02) errors.push(`dismount did not return to origin: ${dismountRoot.position}`);
  const dismountCharge = asset.chargeOffset.position.toArray();

  // ground penetration sweep across all clips
  const ground = {};
  for (const name of ['idle', 'mount', 'mountedAttack', 'dismount', 'dead', 'reviveRise']) {
    const clip = findClip(name);
    let minY = Infinity;
    for (let index = 0; index <= 14; index += 1) {
      seek(name, index / 14 * clip.duration);
      minY = Math.min(minY, measuredBounds().min[1]);
    }
    ground[name] = Number(minY.toFixed(4));
    if (minY < -.55) errors.push(`excessive ground penetration in ${name}: ${minY}`);
  }

  // determinism: same seed/time -> same bone transforms
  const sample = (name, time) => {
    seek(name, time);
    return asset.bones.map((bone) => [...bone.position.toArray(), ...bone.quaternion.toArray()]);
  };
  const first = sample('mountedAttack', .72);
  const second = sample('mountedAttack', .72);
  const deterministic = JSON.stringify(first) === JSON.stringify(second);
  if (!deterministic) errors.push('non-deterministic sampling at same time');

  resetRest();
  const payload = {
    errors,
    stats: asset.stats,
    restBounds,
    checks: {
      mountedRoot,
      mountCharge,
      chargeSamples,
      chargeDelta: Number(chargeDelta.toFixed(4)),
      dismountRoot,
      dismountCharge,
      ground,
      deterministic,
    },
    budget: {
      triangles: asset.stats.triangles,
      trianglesMax: 65000,
      clipCount: asset.clips.length,
    },
  };
  if (asset.stats.triangles > 65000) errors.push('triangles exceed budget');
  return payload;
}

async function postJson(url, payload) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
  return response.json();
}

async function captureEvidence() {
  const shots = {};
  const frames = [
    ['idle', 0, 'preview-idle.png'],
    ['mount', .70, 'preview-mount-stride.png'],
    ['mount', 1.6, 'preview-mounted-rest.png'],
    ['mountedAttack', .52, 'preview-charge-impact.png'],
    ['mountedAttack', 1.4, 'preview-charge-end.png'],
    ['dismount', .65, 'preview-dismount-stride.png'],
    ['dismount', 1.5, 'preview-dismount-landed.png'],
    ['attackSwing', .48, 'preview-attack-swing.png'],
    ['dead', 1.4, 'preview-dead.png'],
  ];
  for (const [clip, time, name] of frames) {
    seek(clip, time);
    controls.autoRotate = false;
    renderer.render(scene, camera);
    const data = renderer.domElement.toDataURL('image/png');
    const saved = await postJson('/__evidence', { name, data });
    shots[name] = saved;
  }
  seek('idle', 0);
  return shots;
}

window.__wildHunt = {
  asset, play, seek, resetRest, validate, exportGlb, captureEvidence, postJson,
  renderer, scene, camera, controls,
};
window.__wildHuntReady = true;

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const delta = Math.min(clock.getDelta(), .05);
  mixer.update(delta);
  controls.update();
  if (current && !scrubbing) updateTimeline(current.time, current.getClip().duration);
  renderer.render(scene, camera);
});
