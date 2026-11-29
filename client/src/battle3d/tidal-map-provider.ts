import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MapBridge, TidalMapState } from '../../../shared/src/map-state.js';
import { TABLE, createTidalMap, type MapDefinition, type RoomAnchor } from './layout.js';
import type { BattleMapProvider, MapScenery, MapSceneState } from './map-provider.js';
import { buildRoomView, releaseRoomObject, type RoomLabelControls, type RoomView } from './room-view.js';
import { cloneTidalPart, loadTidalKit } from './tidal-assets.js';

let tidalKit: THREE.Group | undefined;
let tidalKitReady: Promise<void> | undefined;

const TIDAL_SKY = 0x142b35;
const TIDAL_LABELS: Record<string, string> = {
  lighthouse: '灯塔核心',
  'dock-n': '北码头',
  'dock-ne': '东北码头',
  'dock-se': '东南码头',
  'dock-s': '南码头',
  'dock-sw': '西南码头',
  'dock-nw': '西北码头',
};

function tidalZoneLabel(id: string): string {
  if (TIDAL_LABELS[id]) return TIDAL_LABELS[id];
  const index = Number(id.match(/^dock-(\d+)$/)?.[1]);
  return Number.isInteger(index) && index > 6 ? `码头 ${index}` : id;
}

function toFloatGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  for (const name of ['position', 'normal', 'color']) {
    const attribute = geometry.getAttribute(name);
    if (!attribute) continue;
    const values = new Float32Array(attribute.count * attribute.itemSize);
    for (let index = 0; index < attribute.count; index++) {
      for (let component = 0; component < attribute.itemSize; component++) {
        values[index * attribute.itemSize + component] = attribute.getComponent(index, component);
      }
    }
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, attribute.itemSize));
  }
  return geometry;
}

function batchStaticRoom(room: Pick<RoomView, 'group'>): void {
  room.group.updateWorldMatrix(true, true);
  const inverse = room.group.matrixWorld.clone().invert();
  const batches = new Map<string, {
    material: THREE.MeshStandardMaterial;
    geometries: THREE.BufferGeometry[];
  }>();
  const originals: THREE.Mesh[] = [];

  room.group.traverse(node => {
    if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return;
    const material = node.material;
    if (!(material instanceof THREE.MeshStandardMaterial) || material.transparent
        || material.emissive.getHex() !== 0 || node.name === 'tidal-dock-deck') return;
    for (let parent: THREE.Object3D | null = node; parent && parent !== room.group; parent = parent.parent) {
      if (parent.name.startsWith('tidal-dynamic-') || parent.name === 'barrier') return;
    }
    const key = [material.roughness, material.metalness, material.flatShading, material.side].join(':');
    let batch = batches.get(key);
    if (!batch) {
      const mergedMaterial = material.clone();
      mergedMaterial.color.setHex(0xffffff);
      mergedMaterial.vertexColors = true;
      batch = { material: mergedMaterial, geometries: [] };
      batches.set(key, batch);
    }
    const relative = inverse.clone().multiply(node.matrixWorld);
    const count = node instanceof THREE.InstancedMesh ? node.count : 1;
    for (let index = 0; index < count; index++) {
      const geometry = toFloatGeometry(node.geometry);
      const transform = relative.clone();
      if (node instanceof THREE.InstancedMesh) {
        const instance = new THREE.Matrix4();
        node.getMatrixAt(index, instance);
        transform.multiply(instance);
      }
      geometry.applyMatrix4(transform);
      for (const attribute of Object.keys(geometry.attributes)) {
        if (attribute !== 'position' && attribute !== 'normal') geometry.deleteAttribute(attribute);
      }
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
      const position = geometry.getAttribute('position');
      const sourceColor = node.geometry.getAttribute('color');
      const colors = new Float32Array(position.count * 3);
      const tint = material.color;
      for (let vertex = 0; vertex < position.count; vertex++) {
        const offset = vertex * 3;
        colors[offset] = tint.r * (sourceColor ? sourceColor.getX(vertex) : 1);
        colors[offset + 1] = tint.g * (sourceColor ? sourceColor.getY(vertex) : 1);
        colors[offset + 2] = tint.b * (sourceColor ? sourceColor.getZ(vertex) : 1);
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      batch.geometries.push(geometry);
    }
    originals.push(node);
  });

  for (const original of originals) {
    original.removeFromParent();
    if (original instanceof THREE.InstancedMesh) original.dispose();
    original.geometry.dispose();
    if (!Array.isArray(original.material)) original.material.dispose();
  }
  for (const [key, batch] of batches) {
    const geometry = mergeGeometries(batch.geometries, false);
    for (const source of batch.geometries) source.dispose();
    if (!geometry) {
      batch.material.dispose();
      continue;
    }
    const mesh = new THREE.Mesh(geometry, batch.material);
    mesh.name = `tidal-static-batch-${key}`;
    room.group.add(mesh);
  }
}

function batchTidalWorld(root: THREE.Group): void {
  const previous = root.getObjectByName('tidal-world-static');
  if (previous) releaseRoomObject(previous);
  root.parent?.updateWorldMatrix(true, true);
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const candidates = new Set<THREE.Object3D>();
  root.traverse(node => { if (node.userData.tidalBatchStatic) candidates.add(node); });
  for (const child of root.parent?.children ?? []) {
    if (child === root) continue;
    child.traverse(node => { if (node.userData.tidalBatchStatic) candidates.add(node); });
  }
  const batches = new Map<string, {
    material: THREE.MeshStandardMaterial;
    geometries: THREE.BufferGeometry[];
  }>();
  const originals: THREE.Mesh[] = [];

  for (const candidate of candidates) {
    candidate.traverse(node => {
      if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return;
      const material = node.material;
      if (!(material instanceof THREE.MeshStandardMaterial) || material.transparent
          || node.name === 'tidal-bridge-deck') return;
      for (let parent: THREE.Object3D | null = node; parent && parent !== root; parent = parent.parent) {
        if (parent.name.startsWith('tidal-dynamic-') || parent.name === 'barrier'
            || parent.name === 'tidal-supply' || parent.name === 'tidal-core') return;
      }
      const key = [material.roughness, material.metalness, material.flatShading, material.side,
        material.emissive.getHex(), material.emissiveIntensity].join(':');
      let batch = batches.get(key);
      if (!batch) {
        const mergedMaterial = material.clone();
        mergedMaterial.color.setHex(0xffffff);
        mergedMaterial.vertexColors = true;
        batch = { material: mergedMaterial, geometries: [] };
        batches.set(key, batch);
      }
      const count = node instanceof THREE.InstancedMesh ? node.count : 1;
      for (let index = 0; index < count; index++) {
        const geometry = toFloatGeometry(node.geometry);
        const transform = inverse.clone().multiply(node.matrixWorld);
        if (node instanceof THREE.InstancedMesh) {
          const instance = new THREE.Matrix4();
          node.getMatrixAt(index, instance);
          transform.multiply(instance);
        }
        geometry.applyMatrix4(transform);
        for (const attribute of Object.keys(geometry.attributes)) {
          if (attribute !== 'position' && attribute !== 'normal') geometry.deleteAttribute(attribute);
        }
        if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
        const position = geometry.getAttribute('position');
        const sourceColor = node.geometry.getAttribute('color');
        const colors = new Float32Array(position.count * 3);
        for (let vertex = 0; vertex < position.count; vertex++) {
          const offset = vertex * 3;
          colors[offset] = material.color.r * (sourceColor ? sourceColor.getX(vertex) : 1);
          colors[offset + 1] = material.color.g * (sourceColor ? sourceColor.getY(vertex) : 1);
          colors[offset + 2] = material.color.b * (sourceColor ? sourceColor.getZ(vertex) : 1);
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        batch.geometries.push(geometry);
      }
      originals.push(node);
    });
  }

  for (const original of originals) {
    original.removeFromParent();
    if (original instanceof THREE.InstancedMesh) original.dispose();
    original.geometry.dispose();
    if (!Array.isArray(original.material)) original.material.dispose();
  }
  const batchRoot = new THREE.Group();
  batchRoot.name = 'tidal-world-static';
  for (const [key, batch] of batches) {
    const geometry = mergeGeometries(batch.geometries, false);
    for (const source of batch.geometries) source.dispose();
    if (!geometry) {
      batch.material.dispose();
      continue;
    }
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, batch.material);
    mesh.name = `tidal-world-batch-${key}`;
    batchRoot.add(mesh);
  }
  root.add(batchRoot);
}

function createTidalRoom(anchor: RoomAnchor, controls: RoomLabelControls): RoomView {
  const room = buildRoomView(anchor, controls, { foundation: 'quay', showTotem: false });
  room.group.userData.tidalBatchStatic = true;
  room.edgeMat.color.setHex(0x67d5d0);
  room.edgeMat.opacity = 0.52;
  const base = room.group.getObjectByName('room-base') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
  if (base) base.material.color.setHex(0x52666a);
  const top = room.group.getObjectByName('room-top') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
  if (top) top.material.color.setHex(0x756b5b);
  const icon = room.label.querySelector('.b3-rl-icon');
  const name = room.label.querySelector('.b3-rl-name');
  if (icon) icon.textContent = anchor.id === 'lighthouse' ? '◆' : '●';
  if (name) name.textContent = tidalZoneLabel(anchor.id);
  room.label.setAttribute('aria-label', `区域 ${tidalZoneLabel(anchor.id)}`);

  const template = tidalKit?.getObjectByName(anchor.id === 'lighthouse' ? 'LighthouseRoot' : 'DockRoot');
  const model = cloneTidalPart(template);
  if (model) {
    model.name = anchor.id === 'lighthouse' ? 'tidal-lighthouse' : 'tidal-dock-model';
    if (anchor.id === 'lighthouse') model.position.set(0, anchor.floor, -1.45);
    else {
      model.position.y = anchor.floor;
      const deck = model.getObjectByName('tidal-dock-deck');
      if (deck instanceof THREE.Mesh) {
        const ratio = anchor.radius * 0.91 / 2.3;
        deck.scale.set(ratio, 1, ratio);
      }
    }
    room.group.add(model);
  } else if (anchor.id === 'lighthouse') {
    const tower = new THREE.Group();
    tower.name = 'tidal-lighthouse';
    const stone = new THREE.MeshStandardMaterial({ color: 0x9aa7a5, roughness: 0.86 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x28434a, roughness: 0.72, metalness: 0.18 });
    const glow = new THREE.MeshStandardMaterial({
      color: 0xffd58a, emissive: 0xff9d3c, emissiveIntensity: 1.4, roughness: 0.25,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.72, 3.5, 12), stone);
    shaft.position.y = 1.75;
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.16, 12), dark);
    gallery.position.y = 3.5;
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.72, 12), glow);
    lantern.position.y = 3.92;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.76, 0.62, 12), dark);
    roof.position.y = 4.58;
    const clock = new THREE.Mesh(
      new THREE.CircleGeometry(0.31, 24),
      new THREE.MeshBasicMaterial({ color: 0xf3dfae }),
    );
    clock.position.set(0, 2.55, 0.505);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.23, 0.025), dark);
    hand.position.set(0, 2.63, 0.525);
    hand.rotation.z = -0.55;
    tower.add(shaft, gallery, lantern, roof, clock, hand);
    tower.position.set(0, anchor.floor, -1.85);
    room.group.add(tower);
  } else {
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(anchor.radius * 0.91, anchor.radius * 0.93, 0.09, 16),
      new THREE.MeshStandardMaterial({ color: 0x665346, roughness: 0.88 }),
    );
    deck.name = 'tidal-dock-deck';
    deck.position.y = anchor.floor + 0.015;
    room.group.add(deck);

    const planks = new THREE.InstancedMesh(
      new THREE.BoxGeometry(3.9, 0.018, 0.035),
      new THREE.MeshStandardMaterial({ color: 0x362f2b, roughness: 0.95 }),
      7,
    );
    const matrix = new THREE.Matrix4();
    for (let index = 0; index < planks.count; index++) {
      planks.setMatrixAt(index, matrix.makeTranslation(0, anchor.floor + 0.068, (index - 3) * 0.54));
    }
    planks.name = 'tidal-dock-planks';
    room.group.add(planks);

    const props = new THREE.Group();
    props.name = 'tidal-dock-props';
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x7b5d3f, roughness: 0.9 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x28434a, roughness: 0.62, metalness: 0.35 });
    for (const [x, z, scale] of [[-1.65, -1.45, 0.52], [1.55, -1.62, 0.42]] as const) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(scale, scale, scale), crateMat);
      crate.position.set(x, anchor.floor + scale / 2, z);
      crate.rotation.y = x * 0.2;
      props.add(crate);
    }
    for (const x of [-1.9, 1.9]) {
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.42, 8), metal);
      bollard.position.set(x, anchor.floor + 0.21, 0.95);
      props.add(bollard);
    }
    room.group.add(props);
  }
  batchStaticRoom(room);
  return room;
}

function createTidalBridge(link: MapBridge, layout: MapDefinition): THREE.Group {
  const group = new THREE.Group();
  group.name = `tidal-bridge-${link.id}`;
  group.userData.bridgeId = link.id;
  group.userData.tidalBatchStatic = true;
  const from = layout.rooms.get(link.from);
  const to = layout.rooms.get(link.to);
  if (!from || !to) return group;
  const start = new THREE.Vector3(from.center.x, 0, from.center.z);
  const end = new THREE.Vector3(to.center.x, 0, to.center.z);
  const direction = end.clone().sub(start).normalize();
  start.addScaledVector(direction, from.radius - 0.05);
  end.addScaledVector(direction, -to.radius + 0.05);
  const span = start.distanceTo(end);
  group.position.copy(start).lerp(end, 0.5);
  group.rotation.y = Math.atan2(direction.x, direction.z);

  const model = cloneTidalPart(tidalKit?.getObjectByName('BridgeRoot'));
  const importedDeck = model?.getObjectByName('tidal-bridge-deck');
  if (model && importedDeck instanceof THREE.Mesh) {
    model.scale.z = span;
    group.add(model);
    const deck = importedDeck.material.clone() as THREE.MeshStandardMaterial;
    importedDeck.material = deck;
    deck.color.setHex(link.kind === 'diagonal' ? 0x486b70 : 0x665346);
    deck.metalness = link.kind === 'diagonal' ? 0.22 : 0.04;
    const barrier = model.getObjectByName('tidal-bridge-barrier') ?? new THREE.Group();
    barrier.name = 'barrier';
    batchStaticRoom({ group: model as THREE.Group });
    group.userData.deck = importedDeck;
    group.userData.barrier = barrier;
    return group;
  }

  const deckMat = new THREE.MeshStandardMaterial({
    color: link.kind === 'diagonal' ? 0x486b70 : 0x665346,
    roughness: 0.78,
    metalness: link.kind === 'diagonal' ? 0.22 : 0.04,
  });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.22, span), deckMat);
  deck.position.y = 1.06;
  deck.name = 'deck';
  group.add(deck);

  const railMat = new THREE.MeshStandardMaterial({ color: 0x28434a, roughness: 0.66, metalness: 0.28 });
  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.055, 0.34, 0.055), railMat, Math.max(2, Math.ceil(span / 0.8)) * 2);
  const matrix = new THREE.Matrix4();
  let railIndex = 0;
  const rows = Math.max(2, Math.ceil(span / 0.8));
  for (let row = 0; row < rows; row++) {
    for (const side of [-0.58, 0.58]) {
      rails.setMatrixAt(railIndex++, matrix.makeTranslation(side, 1.31, span * ((row + 0.5) / rows - 0.5)));
    }
  }
  group.add(rails);

  const barrier = new THREE.Group();
  barrier.name = 'barrier';
  const barrierMat = new THREE.MeshStandardMaterial({ color: 0xb8544f, roughness: 0.7 });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.16, 0.12), barrierMat);
  bar.position.y = 1.48;
  barrier.add(bar);
  for (const x of [-0.58, 0.58]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 0.12), barrierMat);
    post.position.set(x, 1.2, 0);
    barrier.add(post);
  }
  barrier.visible = false;
  group.add(barrier);
  group.userData.deck = deck;
  group.userData.barrier = barrier;
  return group;
}

function linkAnchorId(state: MapSceneState, bridgeId: string): string {
  return state.mapTopology?.bridges.find(bridge => bridge.id === bridgeId)?.from ?? 'lighthouse';
}

function createSteamCloud(): THREE.Points {
  const positions: number[] = [];
  for (let index = 0; index < 24; index++) {
    const angle = index * 2.399963;
    const radius = 0.25 + (index % 7) * 0.16;
    positions.push(Math.cos(angle) * radius, 0.2 + (index % 9) * 0.17, Math.sin(angle) * radius);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const cloud = new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0xd7f0ef, size: 0.34, transparent: true, opacity: 0.5, depthWrite: false,
  }));
  cloud.name = 'tidal-steam';
  cloud.visible = false;
  return cloud;
}

function createTidalScenery(): MapScenery {
  const root = new THREE.Group();
  root.name = 'tidal-clocktower-scenery';
  root.add(new THREE.HemisphereLight(0x9fc7d3, 0x17262c, 1.65));
  const sun = new THREE.DirectionalLight(0xffd6a0, 2.15);
  sun.position.set(-8, 14, 9);
  const rim = new THREE.DirectionalLight(0x5fb7c9, 1.1);
  rim.position.set(10, 6, -12);
  root.add(sun, rim);

  const waterMaterial = new THREE.MeshStandardMaterial({ color: 0x0c303a, roughness: 0.32, metalness: 0.28 });
  waterMaterial.onBeforeCompile = shader => {
    shader.uniforms.uTidalTime = { value: 0 };
    waterMaterial.userData.shader = shader;
    shader.vertexShader = 'varying vec3 vTidalWorldPosition;\n' + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n vTidalWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    );
    shader.fragmentShader = 'uniform float uTidalTime;\nvarying vec3 vTidalWorldPosition;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       float tidalWave = sin(vTidalWorldPosition.x * 0.52 + uTidalTime * 0.34)
         * sin(vTidalWorldPosition.z * 0.41 - uTidalTime * 0.23);
       float tidalCrest = smoothstep(0.48, 0.92, tidalWave);
       diffuseColor.rgb *= 0.9 + tidalWave * 0.09;
       diffuseColor.rgb += vec3(0.018, 0.058, 0.064) * tidalCrest;`,
    );
  };
  waterMaterial.customProgramCacheKey = () => 'tidal-water-ripples';
  const water = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), waterMaterial);
  water.name = 'tidal-water';
  water.rotation.x = -Math.PI / 2;
  water.position.y = -2.7;
  root.add(water);

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x3d555b, roughness: 0.96, flatShading: true, vertexColors: true,
  });
  const rockSource = tidalKit?.getObjectByName('RockRoot')?.getObjectByName('Sea stack');
  const rockGeometry = rockSource instanceof THREE.Mesh ? rockSource.geometry.clone() : new THREE.IcosahedronGeometry(1, 1);
  const rocks = new THREE.InstancedMesh(rockGeometry, rockMat, 18);
  const rockTransform = new THREE.Object3D();
  for (let index = 0; index < rocks.count; index++) {
    const angle = (index / 18) * Math.PI * 2 + Math.sin(index * 4.7) * 0.16;
    const distance = 16 + index % 4 * 5.5;
    rockTransform.position.set(Math.sin(angle) * distance, -2.25, Math.cos(angle) * distance);
    rockTransform.scale.set(1.7 + index % 3 * 0.75, 2.5 + index % 4 * 0.48, 1.5 + index % 5 * 0.34);
    rockTransform.rotation.set(index * 0.31, angle, index * 0.17);
    rockTransform.updateMatrix();
    rocks.setMatrixAt(index, rockTransform.matrix);
  }
  rocks.name = 'tidal-rocks';
  root.add(rocks);

  const foam = new THREE.InstancedMesh(
    new THREE.TorusGeometry(1, 0.035, 3, 32),
    new THREE.MeshBasicMaterial({ color: 0x8fc5c7, transparent: true, opacity: 0.24, depthWrite: false }),
    24,
  );
  const foamTransform = new THREE.Object3D();
  for (let index = 0; index < foam.count; index++) {
    const angle = index * 2.399963;
    const distance = 12 + index % 6 * 4.8;
    foamTransform.position.set(Math.sin(angle) * distance, -2.61, Math.cos(angle) * distance);
    foamTransform.rotation.set(Math.PI / 2, 0, angle);
    foamTransform.scale.set(1.4 + index % 3 * 0.7, 0.55 + index % 2 * 0.25, 1);
    foamTransform.updateMatrix();
    foam.setMatrixAt(index, foamTransform.matrix);
  }
  foam.name = 'tidal-foam';
  root.add(foam);

  const beamPivot = new THREE.Group();
  beamPivot.name = 'tidal-beacon';
  beamPivot.position.y = 5.9;
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(2.4, 13, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffd58a, transparent: true, opacity: 0.075,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }),
  );
  // 圆锥几何顶点在本地 +Y·h/2：绕 Z 正转 90° 后顶点指向 -X，配合 position.x = h/2
  // 让锥尖（顶点）恰好落在 pivot 原点（塔顶灯位），锥底向外扩散——旋转 pivot 即扫光
  beam.rotation.z = Math.PI / 2;
  beam.position.x = 6.5;
  beamPivot.add(beam);
  root.add(beamPivot);

  const bridgeRoot = new THREE.Group();
  bridgeRoot.name = 'tidal-bridges';
  root.add(bridgeRoot);
  const markerRoot = new THREE.Group();
  markerRoot.name = 'tidal-markers';
  root.add(markerRoot);
  const eventRoot = new THREE.Group();
  eventRoot.name = 'tidal-events';
  eventRoot.renderOrder = 100;
  root.add(eventRoot);
  interface TidalPerformance {
    age: number;
    duration: number;
    update: (progress: number, dt: number) => void;
    dispose: () => void;
  }
  const performances: TidalPerformance[] = [];
  const addPerformance = (duration: number, update: TidalPerformance['update'], dispose = () => {}) => {
    performances.push({ age: 0, duration, update, dispose });
  };
  const ringBurst = (anchor: RoomAnchor, color: number, height = 0.15, count = 2) => {
    for (let index = 0; index < count; index++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.53, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(anchor.center.x, anchor.floor + height + index * 0.03, anchor.center.z);
      ring.name = 'tidal-event-ring';
      eventRoot.add(ring);
      addPerformance(2.6 + index * 0.3, progress => {
        const scale = 1 + progress * (anchor.radius * 2.2);
        ring.scale.setScalar(scale);
        ring.position.y += 0.003;
        (ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - (progress - 0.65) / 0.35) * 0.85;
      }, () => releaseRoomObject(ring));
      if (index === 0) {
        const shaft = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, anchor.radius * 0.8, 4.6, 16, 1, true),
          new THREE.MeshBasicMaterial({
            color, transparent: true, opacity: 0.42, depthTest: false, depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        shaft.position.set(anchor.center.x, anchor.floor + 2.3, anchor.center.z);
        shaft.name = 'tidal-event-beacon';
        shaft.renderOrder = 100;
        eventRoot.add(shaft);
        addPerformance(2.6, (progress, dt) => {
          shaft.scale.set(1 + progress * 0.8, 1, 1 + progress * 0.8);
          shaft.position.y += dt;
          (shaft.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - (progress - 0.8) / 0.2) * 0.9;
        }, () => releaseRoomObject(shaft));
      }
    }
  };
  const sparkBurst = (anchor: RoomAnchor, color: number, count = 18) => {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const velocities: THREE.Vector3[] = [];
    for (let index = 0; index < count; index++) {
      const angle = index * 2.399963;
      positions.set([anchor.center.x, anchor.floor + 0.35, anchor.center.z], index * 3);
      velocities.push(new THREE.Vector3(Math.cos(angle) * (0.8 + index % 3 * 0.3), 1.8 + index % 5 * 0.35, Math.sin(angle) * (0.8 + index % 4 * 0.25)));
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({
      color, size: 0.16, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false,
    }));
    points.name = 'tidal-event-sparks';
    eventRoot.add(points);
    addPerformance(2.2, (progress, dt) => {
      const attribute = geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let index = 0; index < count; index++) {
        velocities[index].y -= dt * 3.2;
        attribute.setXYZ(index, attribute.getX(index) + velocities[index].x * dt,
          attribute.getY(index) + velocities[index].y * dt, attribute.getZ(index) + velocities[index].z * dt);
      }
      attribute.needsUpdate = true;
      (points.material as THREE.PointsMaterial).opacity = Math.max(0, 0.95 - progress ** 3);
    }, () => releaseRoomObject(points));
  };
  let previous: TidalMapState | undefined;
  let supplyTravel: { from: THREE.Vector3; to: THREE.Vector3; age: number } | undefined;
  let coreTravel: { from: THREE.Vector3; to: THREE.Vector3; age: number } | undefined;
  const dangerDiscs = new Map<string, THREE.Mesh>();
  const steamClouds = new Map<string, THREE.Points>();
  let layoutKey = '';
  let elapsed = 0;

  const supply = cloneTidalPart(tidalKit?.getObjectByName('SupplyRoot')) as THREE.Group
    ?? new THREE.Group();
  supply.name = 'tidal-supply';
  if (!supply.getObjectByName('SupplyRoot') && !supply.children.length) {
    const supplyBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.5, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xd7a85b, emissive: 0x6d4314, emissiveIntensity: 0.45, roughness: 0.6 }),
    );
    supplyBox.position.y = 0.25;
    const supplyRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.035, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0.8 }),
    );
    supplyRing.name = 'tidal-supply-ring';
    supplyRing.rotation.x = Math.PI / 2;
    supplyRing.position.y = 0.04;
    supply.add(supplyBox, supplyRing);
  }
  supply.visible = false;
  markerRoot.add(supply);

  const coreModel = cloneTidalPart(tidalKit?.getObjectByName('CoreRoot'));
  const core = coreModel instanceof THREE.Group ? coreModel : new THREE.Group();
  core.name = 'tidal-core';
  if (!core.children.length) {
    core.add(new THREE.Mesh(
      new THREE.OctahedronGeometry(0.34),
      new THREE.MeshStandardMaterial({ color: 0xffd58a, emissive: 0xd97824, emissiveIntensity: 1.1, roughness: 0.24 }),
    ));
  }
  core.visible = false;
  markerRoot.add(core);

  function rebuildMarkers(layout: MapDefinition): void {
    for (const child of [...markerRoot.children]) {
      if (child !== supply && child !== core) releaseRoomObject(child);
    }
    markerRoot.clear();
    markerRoot.add(supply, core);
    dangerDiscs.clear();
    steamClouds.clear();
    for (const anchor of layout.rooms.values()) {
      const danger = new THREE.Mesh(
        new THREE.CylinderGeometry(anchor.radius * 0.88, anchor.radius * 0.88, 0.025, 32),
        new THREE.MeshBasicMaterial({ color: 0xd74f4f, transparent: true, opacity: 0.24, depthWrite: false }),
      );
      danger.position.set(anchor.center.x, anchor.floor + 0.075, anchor.center.z);
      danger.visible = false;
      danger.name = `tidal-danger-${anchor.id}`;
      markerRoot.add(danger);
      dangerDiscs.set(anchor.id, danger);
      const steam = createSteamCloud();
      steam.name = `tidal-steam-${anchor.id}`;
      steam.position.set(anchor.center.x, anchor.floor + 0.1, anchor.center.z);
      markerRoot.add(steam);
      steamClouds.set(anchor.id, steam);
      const vent = cloneTidalPart(tidalKit?.getObjectByName('VentRoot'));
      if (vent) {
        vent.name = `tidal-vent-${anchor.id}`;
        vent.userData.tidalBatchStatic = true;
        vent.position.set(anchor.center.x + anchor.radius * 0.58, anchor.floor + 0.1, anchor.center.z - anchor.radius * 0.5);
        markerRoot.add(vent);
      }
    }
    markerRoot.add(supply, core);
  }

  return {
    root,
    sync(state, layout) {
      const mapState = state.mapState;
      if (mapState?.kind !== 'tidal-clocktower' || !state.mapTopology) {
        return { fogColor: TIDAL_SKY, fogDistance: 38 };
      }
      const nextLayoutKey = JSON.stringify([...layout.rooms.values()].map(room => [room.id, room.center, room.radius]));
      if (nextLayoutKey !== layoutKey) {
        layoutKey = nextLayoutKey;
        for (const child of [...bridgeRoot.children]) releaseRoomObject(child);
        bridgeRoot.clear();
        for (const link of state.mapTopology.bridges) bridgeRoot.add(createTidalBridge(link, layout));
        rebuildMarkers(layout);
        batchTidalWorld(root);
      }
      for (const child of bridgeRoot.children) {
        const status = mapState.bridges.find(bridge => bridge.id === child.userData.bridgeId);
        const before = previous?.bridges.find(bridge => bridge.id === child.userData.bridgeId);
        const deck = child.userData.deck as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
        const barrier = child.userData.barrier as THREE.Group;
        const open = status?.open ?? true;
        barrier.visible = !open;
        if (before && before.open !== open) {
          barrier.position.y = open ? 0 : 0.65;
          const anchor = layout.rooms.get(linkAnchorId(state, child.userData.bridgeId)) ?? layout.rooms.values().next().value!;
          ringBurst(anchor, open ? 0x71e2cf : 0xe06c5c, 0.2);
          sparkBurst(anchor, open ? 0x8ff2d9 : 0xff9b72, 12);
          if (status?.surge || before.surge !== status?.surge) {
            const wave = new THREE.Mesh(
              new THREE.BoxGeometry(1.15, 0.06, 0.45),
              new THREE.MeshBasicMaterial({ color: 0x73fff0, transparent: true, opacity: 0.85, depthWrite: false }),
            );
            wave.position.set(child.position.x, 1.2, child.position.z);
            wave.rotation.y = child.rotation.y;
            wave.name = 'tidal-event-surge';
            eventRoot.add(wave);
            addPerformance(2.2, progress => {
              wave.position.y = 1.2 + Math.sin(progress * Math.PI) * 0.8;
              (wave.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.85;
            }, () => releaseRoomObject(wave));
          }
        }
        if (before && !before.repaired && status?.repaired) {
          const anchor = layout.rooms.get(linkAnchorId(state, child.userData.bridgeId))!;
          ringBurst(anchor, 0x8ff2d9, 0.2);
          sparkBurst(anchor, 0xb8ffe1, 22);
        }
        deck.material.color.setHex(!open ? 0x643b3b : status?.surge ? 0x3eaaa7 : 0x665346);
        deck.material.emissive.setHex(status?.surge ? 0x164f4d : 0x000000);
        deck.material.emissiveIntensity = status?.surge ? 0.65 : 0;
      }
      for (const [id, disc] of dangerDiscs) {
        const danger = mapState.dangerRooms.includes(id);
        if (danger && previous && !previous.dangerRooms.includes(id)) {
          const anchor = layout.rooms.get(id)!;
          ringBurst(anchor, 0xe55f5f, 0.12, 3);
          sparkBurst(anchor, 0x7ce8ee, 14);
        }
        disc.visible = danger;
      }
      for (const [id, cloud] of steamClouds) {
        const steam = mapState.steam?.room === id && !mapState.steam.vented;
        const before = !!previous && previous.steam?.room === id && !previous.steam.vented;
        if (steam && previous && !before) {
          const anchor = layout.rooms.get(id)!;
          cloud.userData.started = elapsed;
          ringBurst(anchor, 0xd7f0ef, 0.18);
          sparkBurst(anchor, 0xe8ffff, 20);
        }
        cloud.visible = steam;
      }
      const supplyRoom = layout.rooms.get(mapState.supply?.room ?? '');
      if (previous && mapState.supply?.room !== previous.supply?.room && supplyRoom) {
        ringBurst(supplyRoom, 0xffd58a, 0.18);
        sparkBurst(supplyRoom, 0xffdf8e, 20);
      }
      if (previous?.supply?.available && !mapState.supply?.available && previous.supply.room) {
        const anchor = layout.rooms.get(previous.supply.room);
        if (anchor) ringBurst(anchor, 0xffd58a, 0.18);
      }
      supply.visible = !!mapState.supply?.available && !!supplyRoom;
      if (supplyRoom) {
        const target = new THREE.Vector3(supplyRoom.center.x, supplyRoom.floor + 0.08, supplyRoom.center.z);
        if (previous && mapState.supply?.room !== previous.supply?.room && previous.supply?.available) {
          supplyTravel = { from: supply.position.clone(), to: target, age: 0 };
        } else supply.position.copy(target);
      }
      const coreRoom = layout.rooms.get(mapState.core?.room ?? '');
      if (previous && mapState.core?.room !== previous.core?.room && coreRoom) {
        const from = layout.rooms.get(previous.core?.room ?? '') ?? coreRoom;
        ringBurst(from, 0x6ff5e7, 0.18);
        ringBurst(coreRoom, 0x6ff5e7, 0.18);
        coreTravel = {
          from: new THREE.Vector3(from.center.x, from.floor + 1.65, from.center.z),
          to: new THREE.Vector3(coreRoom.center.x, coreRoom.floor + 1.65, coreRoom.center.z),
          age: 0,
        };
      }
      core.visible = !!coreRoom;
      if (coreRoom && !coreTravel) {
        core.position.set(coreRoom.center.x, coreRoom.floor + 1.65, coreRoom.center.z);
        core.userData.baseY = core.position.y;
      }
      previous = mapState;
      return { fogColor: TIDAL_SKY, fogDistance: 38 };
    },
    animate(dt, time, enabled) {
      elapsed += dt;
      water.position.y = -2.7 + Math.sin(time * 0.45) * 0.06;
      const waterShader = waterMaterial.userData.shader as { uniforms?: { uTidalTime?: { value: number } } } | undefined;
      if (waterShader?.uniforms?.uTidalTime) waterShader.uniforms.uTidalTime.value = time;
      beamPivot.rotation.y += dt * 0.22;
      core.rotation.y += dt * 1.1;
      const supplyRing = supply.getObjectByName('tidal-supply-ring');
      if (supplyRing) supplyRing.rotation.z += dt * 0.8;
      if (supplyTravel) {
        supplyTravel.age += dt;
        const progress = Math.min(1, supplyTravel.age / 1.15);
        supply.position.lerpVectors(supplyTravel.from, supplyTravel.to, progress);
        supply.position.y += Math.sin(progress * Math.PI) * 2.6;
        supply.rotation.y += dt * 7;
        if (progress >= 1) supplyTravel = undefined;
      }
      if (coreTravel) {
        coreTravel.age += dt;
        const progress = Math.min(1, coreTravel.age / 1.35);
        core.position.lerpVectors(coreTravel.from, coreTravel.to, progress);
        core.position.y += Math.sin(progress * Math.PI) * 3.2;
        if (progress >= 1) {
          core.userData.baseY = coreTravel.to.y;
          coreTravel = undefined;
        }
      }
      if (!coreTravel) core.position.y = Number(core.userData.baseY ?? core.position.y) + Math.sin(time * 2.2) * 0.08;
      for (const child of bridgeRoot.children) {
        const barrier = child.userData.barrier as THREE.Group | undefined;
        if (barrier?.visible && barrier.position.y > 0) barrier.position.y = Math.max(0, barrier.position.y - dt * 2.8);
      }
      for (const disc of dangerDiscs.values()) {
        if (!disc.visible) continue;
        const pulse = 1 + Math.sin(time * 3.2) * 0.025;
        disc.scale.set(pulse, 1, pulse);
        (disc.material as THREE.MeshBasicMaterial).opacity = 0.2 + Math.sin(time * 3.2) * 0.07;
      }
      for (const cloud of steamClouds.values()) {
        if (!cloud.visible) continue;
        const age = elapsed - Number(cloud.userData.started ?? elapsed);
        const swell = Math.min(1, age * 2.2);
        cloud.scale.setScalar(swell * (1 + Math.sin(time * 4) * 0.08));
        cloud.position.y += dt * 0.32;
        (cloud.material as THREE.PointsMaterial).opacity = Math.min(0.62, age * 0.5);
        cloud.rotation.y += dt * 0.35;
      }
      for (let index = performances.length - 1; index >= 0; index--) {
        const performance = performances[index];
        performance.age += dt;
        const progress = Math.min(1, performance.age / performance.duration);
        performance.update(progress, enabled ? dt : 0);
        if (progress >= 1) {
          performance.dispose();
          performances.splice(index, 1);
        }
      }
      if (!enabled) return;
    },
  };
}

export const tidalMapProvider: BattleMapProvider = {
  sky: TIDAL_SKY,
  ready: tidalKitReady ??= loadTidalKit().then(kit => { tidalKit = kit; }),
  createLayout: state => createTidalMap(state.roomIds),
  createRoom: createTidalRoom,
  createScenery: createTidalScenery,
};
