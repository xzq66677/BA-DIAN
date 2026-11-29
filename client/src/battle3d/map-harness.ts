import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TABLE, createRuinsMap, defaultPose, orbitPose, type RoomAnchor } from './layout.js';
import { buildBridge, createRuinsEnvironment } from './ruins.js';
import { buildRoomView, releaseRoomObject, replaceRoomStatic, type RoomView } from './room-view.js';
import { RUINS_MAP_BRIDGE_LENGTH, RuinsMapAssets, type RuinsMapPlacement } from './map-assets.js';

const host = document.getElementById('app')!;
const info = document.getElementById('info')!;
const params = new URLSearchParams(location.search);
const roomCount = Math.max(1, Math.min(10, Number(params.get('rooms')) || 4));
const view = params.get('view') ?? 'overview';
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
host.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f1724);
scene.fog = new THREE.Fog(0x0f1724, 30, 76);
const camera = new THREE.PerspectiveCamera(53, 1.5, 0.1, 180);
const environment = createRuinsEnvironment();
const assets = new RuinsMapAssets();
const overlay = document.createElement('div');
overlay.style.position = 'fixed';
overlay.style.inset = '0';
overlay.style.pointerEvents = 'none';
host.append(overlay);
scene.add(environment.root);
const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnvironment = new RoomEnvironment();
const envTexture = pmrem.fromScene(roomEnvironment, 0.04).texture;
scene.environment = envTexture;
scene.environmentIntensity = 0.42;
roomEnvironment.dispose();
pmrem.dispose();

const rooms = new Map<string, RoomView>();
const bridges: THREE.Group[] = [];
let mapBatch: THREE.Group | null = null;
let map = createRuinsMap([]);
let frameMs = 0;
let lastFrame = 0;
let ready = false;

function bridgePlacement(
  anchor: RoomAnchor,
  destination: { x: number; z: number },
  destinationRadius: number,
): Pick<RuinsMapPlacement, 'position' | 'rotationY' | 'scale'> {
  const origin = new THREE.Vector3(anchor.center.x, 0, anchor.center.z);
  const target = new THREE.Vector3(destination.x, 0, destination.z);
  const direction = target.clone().sub(origin).normalize();
  const start = origin.addScaledVector(direction, anchor.radius - 0.14);
  const end = target.addScaledVector(direction, -destinationRadius + 0.12);
  const position = start.clone().lerp(end, 0.5);
  return {
    position: [position.x, position.y, position.z],
    rotationY: Math.atan2(direction.x, direction.z),
    scale: [1, 1, start.distanceTo(end) / RUINS_MAP_BRIDGE_LENGTH],
  };
}

function makeBridge(anchor: RoomAnchor,
  destination: { x: number; z: number }, destinationRadius: number): THREE.Group {
  return assets.state === 'ready' ? new THREE.Group() : buildBridge(anchor, destination, destinationRadius);
}

function rebuild(count: number): void {
  if (mapBatch) {
    releaseRoomObject(mapBatch);
    mapBatch = null;
  }
  for (const room of rooms.values()) {
    releaseRoomObject(room.group);
    room.label.remove();
  }
  bridges.splice(0).forEach(releaseRoomObject);
  rooms.clear();
  map = createRuinsMap(Array.from({ length: count }, (_, index) => `R${index + 1}`));
  const anchors = [...map.rooms.values()];
  for (const anchor of anchors) {
    const staticRoot = assets.state === 'ready' ? new THREE.Group() : undefined;
    const room = buildRoomView(anchor, { canPick: () => false, pick: () => {}, hover: () => {} }, {}, staticRoot);
    scene.add(room.group);
    overlay.append(room.label);
    rooms.set(room.rid, room);
    const radius = Math.hypot(anchor.center.x, anchor.center.z);
    let destination = { x: 0, z: 0 };
    let destinationRadius: number = TABLE.coreRadius;
    if (radius > 12 && anchors.length > 10) {
      const nearest = anchors
        .filter(other => Math.hypot(other.center.x, other.center.z) < radius - 3)
        .sort((a, b) => Math.hypot(a.center.x - anchor.center.x, a.center.z - anchor.center.z)
          - Math.hypot(b.center.x - anchor.center.x, b.center.z - anchor.center.z))[0];
      if (nearest) {
        destination = nearest.center;
        destinationRadius = nearest.radius;
        room.group.rotation.y = Math.atan2(destination.x - anchor.center.x, destination.z - anchor.center.z);
      }
    }
    const bridge = makeBridge(anchor, destination, destinationRadius);
    room.bridge = bridge;
    bridges.push(bridge);
    scene.add(bridge);
  }
  if (assets.state === 'ready') applyBatchedStatic();
  resize();
}

function applyBatchedStatic(): void {
  const placements: RuinsMapPlacement[] = [
    { module: 'background', position: [0, 0, 0] },
    { module: 'core-static', position: [0, 0.46, 0] },
  ];
  const anchors = [...map.rooms.values()];
  for (const anchor of anchors) {
    const room = rooms.get(anchor.id);
    if (!room) continue;
    const radius = Math.hypot(anchor.center.x, anchor.center.z);
    let destination = { x: 0, z: 0 };
    let destinationRadius: number = TABLE.coreRadius;
    if (radius > 12 && anchors.length > 10) {
      const nearest = anchors
        .filter(other => Math.hypot(other.center.x, other.center.z) < radius - 3)
        .sort((a, b) => Math.hypot(a.center.x - anchor.center.x, a.center.z - anchor.center.z)
          - Math.hypot(b.center.x - anchor.center.x, b.center.z - anchor.center.z))[0];
      if (nearest) {
        destination = nearest.center;
        destinationRadius = nearest.radius;
        room.group.rotation.y = Math.atan2(destination.x - anchor.center.x, destination.z - anchor.center.z);
      }
    }
    placements.push({
      module: assets.roomModule(room.rid),
      position: [anchor.center.x, 0, anchor.center.z],
      rotationY: room.group.rotation.y,
      roomId: room.rid,
    });
    placements.push({ module: 'bridge', ...bridgePlacement(anchor, destination, destinationRadius) });
  }
  const batch = assets.createBatchedMap(placements);
  if (!batch) return;
  if (mapBatch) releaseRoomObject(mapBatch);
  for (const anchor of anchors) {
    const room = rooms.get(anchor.id);
    if (room) replaceRoomStatic(room, new THREE.Group());
  }
  mapBatch = batch;
  scene.add(mapBatch);
}

function applyAssets(): void {
  releaseRoomObject(environment.background);
  environment.background = new THREE.Group();
  environment.root.add(environment.background);
  for (const child of [...environment.core.children]) {
    if (child !== environment.relic) releaseRoomObject(child);
  }
  rebuild(roomCount);
  const reference = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0xd8b04a, roughness: 0.75 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.75, 4, 8), material);
  body.position.y = 0.78;
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), material);
  head.position.y = 1.48;
  reference.add(body, head);
  reference.position.set(0, TABLE.roomHeight + 0.1, 0);
  reference.name = 'scale-reference';
  scene.add(reference);
}

function resize(): void {
  const width = host.clientWidth;
  const height = host.clientHeight;
  camera.aspect = width / height;
  const pose = defaultPose(camera.aspect, map.rooms.size || 4);
  camera.fov = pose.fov;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  if (view === 'room' && map.rooms.size) {
    const anchor = [...map.rooms.values()][0];
    camera.position.set(anchor.center.x + 5.8, 6.4, anchor.center.z + 7.6);
    camera.lookAt(anchor.center.x, 1.1, anchor.center.z);
  } else if (view === 'core') {
    camera.position.set(7.5, 6.8, 9.5);
    camera.lookAt(0, 0.7, 0);
  } else {
    const frame = orbitPose(pose, 0, 0.68, 1);
    camera.position.set(frame.x, frame.y, frame.z);
    camera.lookAt(pose.look.x, 1.1, pose.look.z);
  }
}

function gpuRenderer(): string {
  const gl = renderer.getContext();
  const extension = gl.getExtension('WEBGL_debug_renderer_info');
  return extension ? String(gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)) : 'unknown';
}

function diagnostics() {
  let materials = new Set<THREE.Material>();
  scene.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const list = Array.isArray(node.material) ? node.material : [node.material];
    list.forEach(material => materials.add(material));
  });
  return {
    ready,
    asset: assets.diagnostics(),
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    materials: materials.size,
    frameMs,
    rooms: rooms.size,
    bridges: bridges.length,
    batchedGroups: mapBatch?.children.length ?? 0,
    batchedInstances: mapBatch?.userData.instanceCount ?? 0,
    viewport: { width: host.clientWidth, height: host.clientHeight, dpr: devicePixelRatio },
    gpu: gpuRenderer(),
    softwareRendered: /swiftshader|llvmpipe|software/i.test(gpuRenderer()),
  };
}

function loop(now: number): void {
  requestAnimationFrame(loop);
  frameMs = lastFrame ? frameMs * 0.9 + Math.max(0, now - lastFrame) * 0.1 : 16.7;
  lastFrame = now;
  environment.relic.rotation.y += 0.008;
  environment.relic.position.y = 1.56 + Math.sin(now * 0.0014) * 0.12;
  renderer.render(scene, camera);
  info.textContent = `悬浮遗迹 GLB 验收\nasset=${assets.state} rooms=${rooms.size}\ncalls=${renderer.info.render.calls} tris=${renderer.info.render.triangles}\nmaterials=${diagnostics().materials} frame=${frameMs.toFixed(1)}ms`;
}

const probe = {
  diagnostics,
  rebuild,
};
(window as unknown as { __mapHarness?: typeof probe }).__mapHarness = probe;
addEventListener('resize', resize);
rebuild(roomCount);
resize();
requestAnimationFrame(loop);
void assets.load().then(() => {
  applyAssets();
  ready = true;
  host.dataset.ready = 'true';
  host.dataset.mapAsset = 'glb';
}).catch((error: unknown) => {
  ready = true;
  host.dataset.ready = 'true';
  host.dataset.mapAsset = 'fallback';
  info.textContent += `\nGLB 回退：${error instanceof Error ? error.message : String(error)}`;
});
