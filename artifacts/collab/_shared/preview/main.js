import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const stage = document.querySelector('#stage');
const status = document.querySelector('#status');
const actions = document.querySelector('#actions');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#12100d');
scene.fog = new THREE.FogExp2('#12100d', 0.055);
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 40);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
stage.append(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.75, 0);
controls.enablePan = false;
controls.minDistance = 2;
controls.maxDistance = 7;
controls.maxPolarAngle = Math.PI / 2 - 0.03;

scene.add(new THREE.HemisphereLight('#ffe6bd', '#2a2119', 1.8));
const key = new THREE.DirectionalLight('#ffe2ad', 3.2);
key.position.set(-3, 5, 4);
key.castShadow = true;
scene.add(key);
const rim = new THREE.DirectionalLight('#8fc8ff', 2.4);
rim.position.set(3, 3, -3);
scene.add(rim);
const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.MeshStandardMaterial({ color: '#211d17', roughness: 0.92 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
for (const radius of [0.8, 1.2, 1.7]) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.006, 5, 90), new THREE.MeshBasicMaterial({ color: radius === 0.8 ? '#c9a04c' : '#4a3d29' }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.006;
  scene.add(ring);
}

const modelUrl = document.body.dataset.model;
let mixer;
let current;
const clips = new Map();
function play(name) {
  const clip = clips.get(name);
  if (!clip || !mixer) return;
  current?.fadeOut(0.18);
  current = mixer.clipAction(clip).reset().fadeIn(0.18).play();
  current.setLoop(name === 'idle' || name === 'walk' || name === 'victory' ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
  for (const button of actions.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.clip === name));
}

new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(modelUrl).then(gltf => {
  gltf.scene.traverse(node => {
    if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; }
  });
  scene.add(gltf.scene);
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const center = box.getCenter(new THREE.Vector3());
  controls.target.set(center.x, Math.max(0.7, center.y * 0.9), center.z);
  camera.position.set(center.x + 2.4, center.y + 1.2, center.z + 3.2);
  controls.update();
  mixer = new THREE.AnimationMixer(gltf.scene);
  for (const clip of gltf.animations) {
    clips.set(clip.name, clip);
    const button = document.createElement('button');
    button.textContent = clip.name;
    button.dataset.clip = clip.name;
    button.addEventListener('click', () => play(clip.name));
    actions.append(button);
  }
  play(clips.has('idle') ? 'idle' : gltf.animations[0]?.name);
  status.textContent = `${gltf.animations.length} 段动作 · 点击播放`;
  window.__preview = { ready: true, clips: [...clips.keys()], play };
}).catch(error => {
  status.textContent = `加载失败：${error.message}`;
  console.error(error);
});

function resize() {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta());
  mixer?.update(dt);
  controls.update();
  renderer.render(scene, camera);
});
