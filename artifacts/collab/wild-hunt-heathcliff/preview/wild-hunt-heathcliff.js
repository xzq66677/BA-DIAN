import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const E = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));

function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function canvasTexture(color, seed, size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const image = context.createImageData(size, size);
  const random = randomSource(seed);
  const base = new THREE.Color(color).convertLinearToSRGB();
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      const grain = (random() - 0.5) * 22;
      const wave = Math.sin(x * 0.23 + y * 0.11) * 3.2;
      image.data[index] = Math.max(0, Math.min(255, base.r * 255 + grain + wave));
      image.data[index + 1] = Math.max(0, Math.min(255, base.g * 255 + grain + wave));
      image.data[index + 2] = Math.max(0, Math.min(255, base.b * 255 + grain + wave));
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.anisotropy = 4;
  return texture;
}

function pbrMaterial(name, color, options = {}) {
  const seed = options.seed ?? 1;
  return new THREE.MeshStandardMaterial({
    name,
    color: 0xffffff,
    map: canvasTexture(color, seed),
    roughness: options.roughness ?? 0.78,
    metalness: options.metalness ?? 0,
    emissive: new THREE.Color(options.emissive ?? '#000000'),
    emissiveIntensity: options.emissiveIntensity ?? 0,
  });
}

function createMaterials() {
  return {
    coat: pbrMaterial('hunt_coat_leather', '#2b211e', { seed: 3, roughness: 0.87 }),
    coatDark: pbrMaterial('coat_shadow_panel', '#191312', { seed: 5, roughness: 0.9 }),
    cloth: pbrMaterial('ash_scarf_cloth', '#72655b', { seed: 7, roughness: 0.96 }),
    skin: pbrMaterial('pale_hunter_skin', '#c2b2a3', { seed: 11, roughness: 0.85 }),
    skinShade: pbrMaterial('hollow_cheek_shade', '#8d7a6f', { seed: 13, roughness: 0.94 }),
    hair: pbrMaterial('messy_ink_hair', '#1d1615', { seed: 17, roughness: 0.93 }),
    hairHi: pbrMaterial('hair_strand_highlight', '#352622', { seed: 19, roughness: 0.88 }),
    iron: pbrMaterial('blackened_iron', '#40474b', { seed: 23, roughness: 0.33, metalness: 0.84 }),
    ironDark: pbrMaterial('dark_buckle_iron', '#24292d', { seed: 25, roughness: 0.42, metalness: 0.72 }),
    glass: pbrMaterial('shard_glass', '#a8ced2', { seed: 29, roughness: 0.16, metalness: 0.28, emissive: '#1a3b40', emissiveIntensity: 0.7 }),
    emberEye: new THREE.MeshStandardMaterial({ name: 'hunter_single_ember_eye', color: '#e01208', emissive: '#ff1400', emissiveIntensity: 2.3, roughness: 0.24 }),
    eyeSocket: new THREE.MeshStandardMaterial({ name: 'eye_socket_char', color: '#180c0b', roughness: 0.98 }),
    scar: new THREE.MeshStandardMaterial({ name: 'old_scar_tissue', color: '#7a2a29', roughness: 0.92 }),
    bramble: new THREE.MeshStandardMaterial({ name: 'crimson_bramble', color: '#7d1216', emissive: '#bd1b0e', emissiveIntensity: 1.25, roughness: 0.62 }),
    brambleDark: new THREE.MeshStandardMaterial({ name: 'bramble_shadow', color: '#48080d', emissive: '#6e0a08', emissiveIntensity: .8, roughness: 0.78 }),
    horseHide: pbrMaterial('dullahan_hide', '#241e1d', { seed: 41, roughness: 0.92 }),
    horseHideHi: pbrMaterial('dullahan_hide_highlight', '#3a302e', { seed: 43, roughness: 0.88 }),
    mane: pbrMaterial('dullahan_mane', '#110d0d', { seed: 47, roughness: 0.97 }),
    ember: new THREE.MeshStandardMaterial({ name: 'ember_hoof', color: '#ff6a20', emissive: '#ff3806', emissiveIntensity: 2.6, roughness: 0.4 }),
    bridle: pbrMaterial('bridle_leather', '#3d231d', { seed: 53, roughness: 0.84 }),
  };
}

function quaternionTrack(name, times, quaternions) {
  return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, quaternions.flatMap((quaternion) => quaternion.toArray()));
}
function vectorTrack(name, times, vectors) {
  return new THREE.VectorKeyframeTrack(`${name}.position`, times, vectors.flatMap((vector) => vector.toArray()));
}

export function createWildHuntHeathcliff() {
  const materials = createMaterials();
  const assetRoot = new THREE.Group();
  assetRoot.name = 'WildHuntHeathcliff';
  assetRoot.userData = {
    visualId: 'wild-hunt-heathcliff-v2',
    suggestedCharId: 'wild-hunt-heathcliff',
    upAxis: '+Y',
    forwardAxis: '+Z',
    units: 'meters',
    author: 'HungerG local procedural asset pipeline',
    license: 'project-internal procedural source',
    externalCredentialsUsed: false,
    displacementNote: 'ChargeOffset.position.z 供 presenter 读取并施加到视觉挂载点；不烘入角色根运动',
    revisionNote: 'v2: 右手清晰握剑（剑刃朝下、手指包柄、玻璃碎片嵌剑身）；独眼强化；整体精细度提升',
  };

  const chargeOffset = new THREE.Group();
  chargeOffset.name = 'ChargeOffset';
  assetRoot.add(chargeOffset);

  const bones = [];
  const boneMap = new Map();
  const addBone = (name, parent, position, scale = 1) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.copy(position);
    bone.scale.setScalar(scale);
    parent.add(bone);
    bones.push(bone);
    boneMap.set(name, bone);
    return bone;
  };

  // ---- Rider skeleton ----
  const Root = addBone('Root', chargeOffset, V(0, 0, 0));
  const Pelvis = addBone('Pelvis', Root, V(0, 0.82, 0));
  const Spine = addBone('Spine', Pelvis, V(0, 0.18, 0));
  const Chest = addBone('Chest', Spine, V(0, 0.22, 0));
  const Neck = addBone('Neck', Chest, V(0, 0.24, 0));
  const Head = addBone('Head', Neck, V(0, 0.13, 0));
  const EyeSocket = addBone('EyeSocket', Head, V(-0.058, 0.022, 0.095));
  const CoveredEye = addBone('CoveredEye', Head, V(0.056, 0.02, 0.092));
  const HairFringe = addBone('HairFringe', Head, V(0.02, 0.075, 0.105));
  const Jaw = addBone('Jaw', Head, V(0, -0.085, 0.04));
  const BrambleRoot = addBone('BrambleRoot', Chest, V(0, 0.10, -0.19));
  const ChainRoot = addBone('ChainRoot', Chest, V(-0.02, 0.02, 0.16));
  const UpperArmL = addBone('UpperArmL', Chest, V(-0.30, 0.16, 0));
  const ForearmL = addBone('ForearmL', UpperArmL, V(0, -0.28, 0));
  const HandL = addBone('HandL', ForearmL, V(0, -0.25, 0));
  const UpperArmR = addBone('UpperArmR', Chest, V(0.30, 0.16, 0));
  const ForearmR = addBone('ForearmR', UpperArmR, V(0, -0.28, 0));
  const HandR = addBone('HandR', ForearmR, V(0, -0.25, 0));
  const Sword = addBone('Sword', HandR, V(0, -0.05, 0.01));
  // sword rest tilt: blade slants forward so the tip never clips the ground
  const SwordTilt = addBone('SwordTilt', Sword, V(0, 0, 0));
  SwordTilt.quaternion.copy(E(-1.0, 0, 0));
  const CoatTailL = addBone('CoatTailL', Pelvis, V(-0.16, -0.06, -0.10));
  const CoatTailR = addBone('CoatTailR', Pelvis, V(0.16, -0.06, -0.10));
  const CoatFrontL = addBone('CoatFrontL', Pelvis, V(-0.15, -0.05, 0.13));
  const CoatFrontR = addBone('CoatFrontR', Pelvis, V(0.15, -0.05, 0.13));
  const ThighL = addBone('ThighL', Pelvis, V(-0.14, -0.05, 0));
  const ShinL = addBone('ShinL', ThighL, V(0, -0.36, 0));
  const FootL = addBone('FootL', ShinL, V(0, -0.34, 0.03));
  const ThighR = addBone('ThighR', Pelvis, V(0.14, -0.05, 0));
  const ShinR = addBone('ShinR', ThighR, V(0, -0.36, 0));
  const FootR = addBone('FootR', ShinR, V(0, -0.34, 0.03));

  // ---- Dullahan spectral horse skeleton ----
  const HorseRoot = addBone('HorseRoot', chargeOffset, V(0.96, 0, -0.08));
  const HorseBody = addBone('HorseBody', HorseRoot, V(0, 1.04, 0));
  const HorseNeck = addBone('HorseNeck', HorseBody, V(0, 0.16, 0.44));
  const HorseHead = addBone('HorseHead', HorseNeck, V(0, 0.22, 0.20));
  const HorseEye = addBone('HorseEye', HorseHead, V(0.09, 0.035, 0.055));
  const HorseTail = addBone('HorseTail', HorseBody, V(0, 0.09, -0.52));
  const Saddle = addBone('Saddle', HorseBody, V(0, 0.17, 0.02));
  const HorseLegFL = addBone('HorseLegFL', HorseBody, V(0.20, -0.16, 0.36));
  const HorseHoofFL = addBone('HorseHoofFL', HorseLegFL, V(0, -0.44, 0));
  const HorseLegFR = addBone('HorseLegFR', HorseBody, V(-0.20, -0.16, 0.36));
  const HorseHoofFR = addBone('HorseHoofFR', HorseLegFR, V(0, -0.44, 0));
  const HorseLegHL = addBone('HorseLegHL', HorseBody, V(0.20, -0.16, -0.34));
  const HorseHoofHL = addBone('HorseHoofHL', HorseLegHL, V(0, -0.44, 0));
  const HorseLegHR = addBone('HorseLegHR', HorseBody, V(-0.20, -0.16, -0.34));
  const HorseHoofHR = addBone('HorseHoofHR', HorseLegHR, V(0, -0.44, 0));

  const parts = [];
  const part = (bone, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${bone.name}_part_${parts.length}`;
    mesh.position.set(...position);
    mesh.rotation.set(...rotation);
    mesh.scale.set(...scale);
    bone.add(mesh);
    parts.push({ mesh, boneName: bone.name });
    return mesh;
  };
  const box = (w, h, d, radius = 0.012) => new RoundedBoxGeometry(w, h, d, 3, radius);
  const cyl = (rTop, rBottom, h, seg = 12) => new THREE.CylinderGeometry(rTop, rBottom, h, seg);
  const sphere = (r, seg = 16) => new THREE.SphereGeometry(r, seg, Math.max(8, seg - 4));
  const cone = (r, h, seg = 8) => new THREE.ConeGeometry(r, h, seg);
  const octa = (r) => new THREE.OctahedronGeometry(r, 0);

  // ===== RIDER: torso, layered coat =====
  part(Pelvis, box(0.38, 0.26, 0.26), materials.coat, [0, 0.02, 0]);
  part(Spine, box(0.40, 0.26, 0.26), materials.coat, [0, 0.10, 0]);
  part(Chest, box(0.48, 0.38, 0.28), materials.coat, [0, 0.06, 0]);
  part(Chest, box(0.32, 0.28, 0.29), materials.cloth, [0, 0.09, 0.012]);
  part(Chest, box(0.22, 0.10, 0.02), materials.coatDark, [0, 0.20, 0.148]);
  // high collar
  part(Chest, box(0.18, 0.24, 0.055, .02), materials.coat, [-0.19, 0.26, 0.07], [-0.14, 0, -0.20]);
  part(Chest, box(0.18, 0.24, 0.055, .02), materials.coat, [0.19, 0.26, 0.07], [-0.14, 0, 0.20]);
  part(Chest, box(0.13, 0.16, 0.04, .012), materials.coatDark, [-0.19, 0.26, 0.10], [-0.14, 0, -0.20]);
  part(Chest, box(0.13, 0.16, 0.04, .012), materials.coatDark, [0.19, 0.26, 0.10], [-0.14, 0, 0.20]);
  // lapels
  part(Chest, box(0.065, 0.34, 0.035, .01), materials.coatDark, [-0.11, 0.07, 0.152], [0, 0, 0.24]);
  part(Chest, box(0.065, 0.34, 0.035, .01), materials.coatDark, [0.11, 0.07, 0.152], [0, 0, -0.24]);
  // straps and buckles
  part(Chest, box(0.05, 0.34, 0.03, .008), materials.ironDark, [-0.07, 0.05, 0.16], [0, 0, 0.60]);
  part(Chest, box(0.05, 0.30, 0.03, .008), materials.ironDark, [0.09, 0.04, 0.16], [0, 0, -0.46]);
  part(Chest, box(0.06, 0.06, 0.035, .008), materials.iron, [-0.13, 0.09, 0.17]);
  part(Chest, box(0.06, 0.06, 0.035, .008), materials.iron, [0.14, 0.06, 0.17]);
  part(Chest, box(0.045, 0.045, 0.03, .006), materials.iron, [-0.05, -0.01, 0.16]);
  part(Chest, box(0.045, 0.045, 0.03, .006), materials.iron, [0.11, -0.02, 0.16]);
  // belt + buckle
  part(Pelvis, box(0.42, 0.07, 0.29, .012), materials.ironDark, [0, -0.045, 0]);
  part(Pelvis, box(0.09, 0.075, 0.035, .008), materials.iron, [0, -0.045, 0.155]);
  part(Pelvis, box(0.05, 0.05, 0.02, .005), materials.coatDark, [0, -0.045, 0.176]);
  for (let i = 0; i < 2; i += 1) part(Pelvis, box(0.035, 0.08, 0.02, .005), materials.iron, [-0.16 + i * 0.32, -0.045, 0.15]);
  // shoulder pads
  part(Chest, sphere(0.13), materials.coat, [-0.34, 0.17, 0], [0, 0, 0], [1.0, 0.62, 1.05]);
  part(Chest, sphere(0.13), materials.coat, [0.34, 0.17, 0], [0, 0, 0], [1.0, 0.62, 1.05]);
  part(Chest, box(0.10, 0.02, 0.14, .005), materials.ironDark, [-0.34, 0.25, 0]);
  part(Chest, box(0.10, 0.02, 0.14, .005), materials.ironDark, [0.34, 0.25, 0]);

  // coat tails & front panels (animated)
  part(CoatTailL, box(0.22, 0.66, 0.11, .015), materials.coat, [0, -0.33, -0.02], [0.05, 0, 0.07]);
  part(CoatTailR, box(0.22, 0.66, 0.11, .015), materials.coat, [0, -0.33, -0.02], [0.05, 0, -0.07]);
  part(CoatTailL, box(0.16, 0.50, 0.045, .01), materials.coatDark, [0.01, -0.28, 0.05], [0.05, 0, 0.07]);
  part(CoatTailR, box(0.16, 0.50, 0.045, .01), materials.coatDark, [-0.01, -0.28, 0.05], [0.05, 0, -0.07]);
  part(CoatFrontL, box(0.17, 0.56, 0.06, .012), materials.coat, [0, -0.28, 0], [0.04, 0, 0.05]);
  part(CoatFrontR, box(0.17, 0.56, 0.06, .012), materials.coat, [0, -0.28, 0], [0.04, 0, -0.05]);

  // ===== FACE: gaunt pale face with ONE glowing eye =====
  part(Head, sphere(0.14, 20), materials.skin, [0, 0.01, 0], [0, 0, 0], [0.90, 1.14, 0.86]);
  part(Head, sphere(0.095, 16), materials.skinShade, [-0.085, -0.055, 0.055], [0, 0, 0], [.72, 1.0, .62]);
  part(Head, sphere(0.095, 16), materials.skinShade, [0.085, -0.055, 0.055], [0, 0, 0], [.72, 1.0, .62]);
  part(Jaw, box(0.15, 0.11, 0.13, .03), materials.skin, [0, -0.02, 0.01]);
  part(Jaw, box(0.085, 0.014, 0.016, .006), materials.scar, [0, 0.012, 0.076]);
  part(Head, cone(0.038, 0.09, 8), materials.skin, [0, -0.005, 0.125], [Math.PI / 2, 0, 0]);
  part(Head, box(0.10, 0.014, 0.014, .004), materials.hairHi, [-0.038, 0.055, 0.106], [0, 0, 0.08]);
  part(Head, box(0.10, 0.014, 0.014, .004), materials.hairHi, [0.080, 0.055, 0.10], [0, 0, -0.10]);

  // single ember eye (left), dark socket around it
  part(EyeSocket, sphere(0.045, 14), materials.eyeSocket, [0, 0, 0], [0, 0, 0], [1.25, .78, .42]);
  part(EyeSocket, sphere(0.031, 14), materials.emberEye, [0, 0, 0.018]);
  part(EyeSocket, new THREE.TorusGeometry(0.031, 0.007, 6, 14), materials.bramble, [0, 0, 0.022]);
  part(EyeSocket, sphere(0.011, 10), materials.eyeSocket, [-0.004, 0, 0.047]);
  part(EyeSocket, box(0.13, 0.016, 0.012, .004), materials.scar, [0, 0.038, 0.008], [0, 0, -0.06]);
  // covered eye (right): closed lid + vertical scar + hair curtain
  part(CoveredEye, sphere(0.038, 12), materials.skinShade, [0, 0, 0], [0, 0, 0], [1.1, .42, .4]);
  part(CoveredEye, box(0.018, 0.115, 0.014, .004), materials.scar, [0.005, -0.01, 0.012], [0, 0, 0.12]);
  part(CoveredEye, box(0.11, 0.012, 0.012, .004), materials.scar, [0, 0.03, 0.012], [0, 0, -0.16]);
  // hair mass + layered fringe covering the right eye
  part(Head, sphere(0.145, 18), materials.hair, [0, 0.085, -0.015], [0, 0, 0], [1.05, .82, 1.0]);
  part(HairFringe, sphere(0.095, 14), materials.hair, [0.05, 0.02, 0.0], [0, 0, -0.18], [1.1, .9, .82]);
  for (let index = 0; index < 5; index += 1) {
    part(HairFringe, box(0.055, 0.10 + index * 0.018, 0.022, .008), index % 2 ? materials.hairHi : materials.hair,
      [0.02 + index * 0.018, 0.05 - index * 0.028, 0.075], [0.12, 0, -0.14 - index * 0.04]);
  }
  const hairRandom = randomSource(0x5eed);
  for (let index = 0; index < 14; index += 1) {
    const angle = (index / 14) * TAU + hairRandom() * 0.35;
    const radius = 0.11 + hairRandom() * 0.06;
    const height = 0.11 + hairRandom() * 0.15;
    const material = index % 3 === 0 ? materials.hairHi : materials.hair;
    part(Head, cone(0.05 + hairRandom() * 0.026, height, 7), material,
      [Math.cos(angle) * radius, 0.12 + hairRandom() * 0.06, Math.sin(angle) * radius - 0.01],
      [Math.sin(angle) * 0.62, 0, -Math.cos(angle) * 0.62]);
  }
  // long side locks framing face (right side heavier -> hides eye)
  for (let index = 0; index < 5; index += 1) {
    part(Head, cone(0.035, 0.18 + index * 0.03, 7), index % 2 ? materials.hairHi : materials.hair,
      [0.14 + index * 0.006, 0.02 - index * 0.045, 0.03], [0.16, 0, -0.10]);
  }
  for (let index = 0; index < 3; index += 1) {
    part(Head, cone(0.03, 0.16 + index * 0.02, 7), materials.hair,
      [-0.15, 0.06 - index * 0.05, 0.02], [0.16, 0, 0.12]);
  }
  part(Neck, cyl(0.078, 0.09, 0.16, 12), materials.cloth, [0, 0.02, 0]);
  part(Neck, cyl(0.088, 0.088, 0.05, 12), materials.coatDark, [0, -0.04, 0]);

  // ===== Bramble cloak: behind torso only, never over the sword hand =====
  const brambleRandom = randomSource(0xb1a6);
  part(BrambleRoot, sphere(0.19, 14), materials.brambleDark, [0, 0, -0.04], [0, 0, 0], [1.1, 1.0, .55]);
  for (let index = 0; index < 18; index += 1) {
    const angle = (index / 18) * TAU;
    const rad = 0.14 + brambleRandom() * 0.16;
    const len = 0.26 + brambleRandom() * 0.38;
    const material = index % 3 === 0 ? materials.brambleDark : materials.bramble;
    part(BrambleRoot, cone(0.028 + brambleRandom() * 0.02, len, 6), material,
      [Math.cos(angle) * rad, (brambleRandom() - 0.5) * 0.34, -Math.sin(angle) * rad * 0.55 - 0.06],
      [Math.sin(angle) * 1.2, 0, -Math.cos(angle) * 1.2]);
  }
  for (let index = 0; index < 7; index += 1) {
    part(BrambleRoot, cone(0.022, 0.20 + brambleRandom() * 0.20, 5), materials.bramble,
      [(brambleRandom() - 0.5) * 0.26, 0.18 + brambleRandom() * 0.12, -0.04 - brambleRandom() * 0.10],
      [-0.5 + brambleRandom() * 1.0, 0, (brambleRandom() - 0.5) * 1.4]);
  }

  // hanging chain across chest (small torus links)
  for (let index = 0; index < 9; index += 1) {
    const t = index / 8;
    part(ChainRoot, new THREE.TorusGeometry(0.017, 0.005, 5, 9), materials.iron,
      [-0.16 + t * 0.28, 0.04 - Math.sin(t * Math.PI) * 0.14, 0.012], [0, Math.PI / 2, t * 0.5]);
  }

  // ===== ARMS: detailed sleeves =====
  part(UpperArmL, cyl(0.083, 0.072, 0.31, 12), materials.coat, [0, -0.15, 0]);
  part(UpperArmL, cyl(0.087, 0.087, 0.06, 12), materials.coatDark, [0, -0.04, 0]);
  part(ForearmL, cyl(0.068, 0.058, 0.28, 12), materials.coat, [0, -0.14, 0]);
  part(ForearmL, cyl(0.072, 0.072, 0.05, 12), materials.ironDark, [0, -0.24, 0]);
  part(HandL, sphere(0.06, 12), materials.skin, [0, 0, 0], [0, 0, 0], [.92, 1.1, .82]);
  part(UpperArmR, cyl(0.083, 0.072, 0.31, 12), materials.coat, [0, -0.15, 0]);
  part(UpperArmR, cyl(0.087, 0.087, 0.06, 12), materials.coatDark, [0, -0.04, 0]);
  part(ForearmR, cyl(0.068, 0.058, 0.28, 12), materials.coat, [0, -0.14, 0]);
  part(ForearmR, cyl(0.072, 0.072, 0.05, 12), materials.ironDark, [0, -0.24, 0]);

  // RIGHT HAND: palm + fingers clearly wrapped around the sword grip (no spikes on hand)
  part(HandR, sphere(0.062, 14), materials.skin, [0, -0.015, 0], [0, 0, 0], [1.0, 1.15, .85]);
  part(HandR, box(0.075, 0.045, 0.05, .012), materials.ironDark, [0, 0.045, 0]);
  // four fingers curling over the grip from the front
  for (let index = 0; index < 4; index += 1) {
    const x = -0.036 + index * 0.024;
    part(HandR, cyl(0.011, 0.010, 0.062, 8), materials.skin,
      [x, -0.028, 0.036], [0.55, 0, 0]);
    part(HandR, sphere(0.012, 8), materials.skin, [x, -0.052, 0.052]);
  }
  // thumb across the grip
  part(HandR, cyl(0.013, 0.011, 0.05, 8), materials.skin, [-0.052, -0.018, 0.008], [0, 0, 1.05]);

  // ===== SWORD: held downward in right hand; glass shards INSET into blade =====
  // grip continues through the fist
  part(SwordTilt, cyl(0.019, 0.019, 0.17, 10), materials.ironDark, [0, 0.025, 0]);
  for (let index = 0; index < 5; index += 1) {
    part(SwordTilt, cyl(0.0205, 0.0205, 0.008, 10), materials.iron, [0, -0.02 + index * 0.028, 0]);
  }
  // pommel above fist
  part(SwordTilt, sphere(0.032, 12), materials.iron, [0, 0.118, 0]);
  // crossguard below fist
  part(SwordTilt, box(0.24, 0.032, 0.052, .01), materials.iron, [0, -0.065, 0]);
  part(SwordTilt, sphere(0.027, 10), materials.iron, [-0.122, -0.065, 0]);
  part(SwordTilt, sphere(0.027, 10), materials.iron, [0.122, -0.065, 0]);
  // blade extends DOWNWARD from the guard
  part(SwordTilt, box(0.062, 0.86, 0.018, .006), materials.iron, [0, -0.51, 0]);
  part(SwordTilt, box(0.046, 0.72, 0.024, .005), materials.glass, [0, -0.50, 0.003]);
  part(SwordTilt, cone(0.031, 0.14, 4), materials.iron, [0, -1.01, 0], [Math.PI, 0, 0]);
  // inset glass crystals along the blade: flat and close to the blade face, NOT spikes on the hand
  for (let index = 0; index < 8; index += 1) {
    const side = index % 2 === 0 ? 1 : -1;
    const material = index % 3 === 0 ? materials.glass : materials.iron;
    part(SwordTilt, octa(0.020 + (index % 3) * 0.004), material,
      [side * 0.018, -0.22 - index * 0.095, 0.010], [0, 0, side * 0.35], [.62, 1.35, .34]);
  }

  // ===== LEGS & BOOTS =====
  part(ThighL, cyl(0.09, 0.078, 0.39, 12), materials.coat, [0, -0.18, 0]);
  part(ThighL, box(0.16, 0.10, 0.16, .015), materials.coatDark, [0, -0.05, 0]);
  part(ShinL, cyl(0.076, 0.064, 0.37, 12), materials.coat, [0, -0.18, 0]);
  part(ShinL, cyl(0.078, 0.078, 0.04, 12), materials.ironDark, [0, -0.33, 0]);
  part(FootL, box(0.14, 0.13, 0.26, .018), materials.ironDark, [0, -0.02, 0.055]);
  part(FootL, box(0.15, 0.045, 0.27, .012), materials.iron, [0, -0.08, 0.055]);
  part(ThighR, cyl(0.09, 0.078, 0.39, 12), materials.coat, [0, -0.18, 0]);
  part(ThighR, box(0.16, 0.10, 0.16, .015), materials.coatDark, [0, -0.05, 0]);
  part(ShinR, cyl(0.076, 0.064, 0.37, 12), materials.coat, [0, -0.18, 0]);
  part(ShinR, cyl(0.078, 0.078, 0.04, 12), materials.ironDark, [0, -0.33, 0]);
  part(FootR, box(0.14, 0.13, 0.26, .018), materials.ironDark, [0, -0.02, 0.055]);
  part(FootR, box(0.15, 0.045, 0.27, .012), materials.iron, [0, -0.08, 0.055]);

  // ===== DULLAHAN HORSE: detailed head, mane, tack =====
  part(HorseBody, box(0.52, 0.52, 1.12, .10), materials.horseHide);
  part(HorseBody, sphere(0.30, 16), materials.horseHideHi, [0, 0.02, 0.42], [0, 0, 0], [1.0, 1.0, 1.05]);
  part(HorseBody, sphere(0.31, 16), materials.horseHide, [0, 0.02, -0.40], [0, 0, 0], [1.05, 1.0, 1.0]);
  part(HorseBody, box(0.44, 0.22, 0.40, .06), materials.horseHideHi, [0, 0.18, 0.02]);
  // ribs / skeletal ridges
  for (let index = 0; index < 4; index += 1) {
    part(HorseBody, box(0.54, 0.025, 0.035, .008), materials.horseHideHi, [0, 0.02, -0.18 + index * 0.14]);
  }
  // neck (tapered) and throat
  part(HorseNeck, cyl(0.175, 0.25, 0.54, 12), materials.horseHide, [0, 0.10, 0.06], [0.62, 0, 0]);
  part(HorseNeck, cyl(0.14, 0.14, 0.30, 12), materials.horseHideHi, [0, -0.01, 0.16], [0.62, 0, 0]);
  // head: long cheek, muzzle, nostrils, ears
  part(HorseHead, box(0.24, 0.26, 0.44, .05), materials.horseHide, [0, -0.02, 0.14], [0.16, 0, 0]);
  part(HorseHead, box(0.19, 0.17, 0.20, .035), materials.horseHideHi, [0, -0.11, 0.35]);
  part(HorseHead, sphere(0.035, 10), materials.eyeSocket, [0.075, -0.08, 0.44]);
  part(HorseHead, sphere(0.035, 10), materials.eyeSocket, [-0.075, -0.08, 0.44]);
  part(HorseHead, cone(0.06, 0.20, 7), materials.mane, [0.10, 0.19, -0.03], [-0.12, 0, 0.10]);
  part(HorseHead, cone(0.06, 0.20, 7), materials.mane, [-0.10, 0.19, -0.03], [-0.12, 0, -0.10]);
  part(HorseEye, sphere(0.040, 12), materials.emberEye);
  part(HorseEye, box(0.09, 0.014, 0.012, .004), materials.scar, [0, 0.04, 0], [0, 0, -0.08]);
  // bridle straps
  part(HorseHead, box(0.26, 0.022, 0.025, .006), materials.bridle, [0, 0.05, 0.24], [0.16, 0, 0]);
  part(HorseHead, box(0.022, 0.22, 0.025, .006), materials.bridle, [0.115, -0.02, 0.22], [0.16, 0, 0]);
  part(HorseHead, box(0.022, 0.22, 0.025, .006), materials.bridle, [-0.115, -0.02, 0.22], [0.16, 0, 0]);
  part(HorseNeck, box(0.025, 0.42, 0.025, .006), materials.bridle, [0.15, 0.10, 0.20], [0.62, 0, 0]);
  // layered mane along neck
  for (let index = 0; index < 10; index += 1) {
    const t = index / 9;
    part(HorseNeck, cone(0.048, 0.20 + index * 0.008, 6), materials.mane,
      [0, 0.26 + t * 0.30, -0.02 - t * 0.34], [-0.62, 0, 0]);
    if (index % 3 === 0) part(HorseNeck, cone(0.035, 0.14, 5), materials.horseHideHi,
      [0.06, 0.26 + t * 0.30, -0.02 - t * 0.34], [-0.62, 0, 0.3]);
  }
  // tail
  part(HorseTail, cone(0.11, 0.66, 8), materials.mane, [0, -0.10, -0.14], [0.95, 0, 0]);
  for (let index = 0; index < 3; index += 1) {
    part(HorseTail, cone(0.05, 0.44, 6), materials.horseHideHi,
      [(index - 1) * 0.055, -0.18, -0.10], [0.95, 0, (index - 1) * 0.18]);
  }
  // saddle + stirrups + blanket
  part(Saddle, box(0.44, 0.10, 0.48, .03), materials.ironDark, [0, 0.02, 0]);
  part(Saddle, box(0.50, 0.045, 0.54, .02), materials.bridle, [0, -0.03, 0]);
  part(Saddle, box(0.11, 0.22, 0.46, .02), materials.coat, [0, 0.14, 0]);
  part(Saddle, box(0.11, 0.22, 0.46, .02), materials.coatDark, [0, 0.13, 0]);
  for (const side of [-1, 1]) {
    part(Saddle, box(0.022, 0.26, 0.022, .005), materials.iron, [side * 0.26, -0.13, 0.02]);
    part(Saddle, new THREE.TorusGeometry(0.055, 0.008, 6, 12), materials.iron, [side * 0.26, -0.26, 0.02], [0, Math.PI / 2, 0]);
  }
  // horse legs with joints and ember hooves
  const horseLegs = [[HorseLegFL, HorseHoofFL], [HorseLegFR, HorseHoofFR], [HorseLegHL, HorseHoofHL], [HorseLegHR, HorseHoofHR]];
  horseLegs.forEach(([upper, lower]) => {
    part(upper, cyl(0.09, 0.07, 0.46, 10), materials.horseHide, [0, -0.22, 0]);
    part(upper, sphere(0.078, 12), materials.horseHideHi, [0, -0.44, 0]);
    part(lower, cyl(0.058, 0.048, 0.44, 10), materials.horseHide, [0, -0.22, 0]);
    part(lower, cyl(0.075, 0.075, 0.04, 10), materials.ember, [0, -0.34, 0]);
    part(lower, box(0.15, 0.10, 0.19, .015), materials.ember, [0, -0.39, 0.035]);
    part(lower, box(0.16, 0.025, 0.20, .008), materials.ironDark, [0, -0.44, 0.035]);
  });

  // ===== bake parts into skinned meshes =====
  assetRoot.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const boneIndices = new Map(bones.map((bone, index) => [bone.name, index]));
  const geometryGroups = new Map();
  for (const item of parts) {
    let geometry = item.mesh.geometry.clone();
    for (const attribute of Object.keys(geometry.attributes)) {
      if (!['position', 'normal', 'uv'].includes(attribute)) geometry.deleteAttribute(attribute);
    }
    if (!geometry.attributes.uv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2));
    geometry.applyMatrix4(item.mesh.matrixWorld);
    geometry = mergeVertices(geometry, 1e-4);
    if (!geometryGroups.has(item.mesh.material)) geometryGroups.set(item.mesh.material, []);
    geometryGroups.get(item.mesh.material).push({ geometry, boneName: item.boneName });
    item.mesh.removeFromParent();
  }

  let triangles = 0;
  let vertices = 0;
  for (const [material, entries] of geometryGroups) {
    const geometries = entries.map((entry) => {
      const geometry = entry.geometry.clone();
      const count = geometry.attributes.position.count;
      const skinIndices = new Uint16Array(count * 4);
      const skinWeights = new Float32Array(count * 4);
      const boneIndex = boneIndices.get(entry.boneName);
      for (let index = 0; index < count; index += 1) {
        skinIndices[index * 4] = boneIndex;
        skinWeights[index * 4] = 1;
      }
      geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
      geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
      return geometry;
    });
    const merged = mergeGeometries(geometries, false);
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const mesh = new THREE.SkinnedMesh(merged, material);
    mesh.name = `WildHunt_${material.name}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    assetRoot.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    triangles += merged.index ? merged.index.count / 3 : merged.attributes.position.count / 3;
    vertices += merged.attributes.position.count;
    geometries.forEach((geometry) => geometry.dispose());
    entries.forEach((entry) => entry.geometry.dispose());
  }

  assetRoot.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(assetRoot, true);
  const restPose = new Map();
  for (const bone of bones) restPose.set(bone.name, { position: bone.position.clone(), quaternion: bone.quaternion.clone(), scale: bone.scale.clone() });
  restPose.set('ChargeOffset', { position: chargeOffset.position.clone(), quaternion: chargeOffset.quaternion.clone(), scale: chargeOffset.scale.clone() });
  const clips = createClips({ boneMap, restPose });

  return {
    root: assetRoot,
    skeleton,
    bones,
    clips,
    chargeOffset,
    materials: Object.values(materials),
    restPose,
    stats: {
      meshes: geometryGroups.size,
      materials: geometryGroups.size,
      bones: bones.length,
      triangles,
      vertices,
      height: bounds.max.y - bounds.min.y,
      width: bounds.max.x - bounds.min.x,
      depth: bounds.max.z - bounds.min.z,
      footY: bounds.min.y,
      clips: clips.map((clip) => ({ name: clip.name, duration: clip.duration, tracks: clip.tracks.length })),
    },
  };
}

function createClips({ boneMap, restPose }) {
  const clips = [];
  const q = (name, times, quats) => quaternionTrack(name, times, quats);
  const v = (name, times, vecs) => vectorTrack(name, times, vecs);
  const restP = (name) => restPose.get(name).position.clone();
  void boneMap;

  // idle
  {
    const times = [0, 1, 2, 3, 4];
    clips.push(new THREE.AnimationClip('idle', 4, [
      q('Chest', times, [E(0, 0, 0), E(0.02, 0.01, 0), E(0, 0, 0), E(-0.02, -0.01, 0), E(0, 0, 0)]),
      q('Head', times, [E(0, 0, 0), E(-0.02, 0.03, 0), E(0, 0, 0), E(0.01, -0.03, 0), E(0, 0, 0)]),
      q('BrambleRoot', times, [E(0, 0, 0), E(0.03, 0, 0.02), E(0, 0, 0), E(-0.03, 0, -0.02), E(0, 0, 0)]),
      q('HorseBody', times, [E(0, 0, 0), E(0.012, 0, 0), E(0, 0, 0), E(-0.012, 0, 0), E(0, 0, 0)]),
      q('HorseTail', times, [E(0, 0, 0), E(0.06, 0.04, 0), E(0, 0, 0), E(-0.06, -0.04, 0), E(0, 0, 0)]),
      q('HorseHead', times, [E(0, 0, 0), E(0.02, 0, 0), E(0, 0, 0), E(-0.02, 0, 0), E(0, 0, 0)]),
    ]));
  }

  // walk
  {
    const times = [0, 0.25, 0.5, 0.75, 1];
    clips.push(new THREE.AnimationClip('walk', 1, [
      q('ThighL', times, [E(0.42, 0, 0), E(0, 0, 0), E(-0.42, 0, 0), E(0, 0, 0), E(0.42, 0, 0)]),
      q('ShinL', times, [E(0.18, 0, 0), E(0.42, 0, 0), E(0.16, 0, 0), E(0.42, 0, 0), E(0.18, 0, 0)]),
      q('ThighR', times, [E(-0.42, 0, 0), E(0, 0, 0), E(0.42, 0, 0), E(0, 0, 0), E(-0.42, 0, 0)]),
      q('ShinR', times, [E(0.16, 0, 0), E(0.42, 0, 0), E(0.18, 0, 0), E(0.42, 0, 0), E(0.16, 0, 0)]),
      q('UpperArmL', times, [E(-0.30, 0, 0), E(0, 0, 0), E(0.30, 0, 0), E(0, 0, 0), E(-0.30, 0, 0)]),
      q('UpperArmR', times, [E(0.30, 0, 0), E(0, 0, 0), E(-0.30, 0, 0), E(0, 0, 0), E(0.30, 0, 0)]),
      q('HorseLegFL', times, [E(0.34, 0, 0), E(0, 0, 0), E(-0.34, 0, 0), E(0, 0, 0), E(0.34, 0, 0)]),
      q('HorseLegFR', times, [E(-0.34, 0, 0), E(0, 0, 0), E(0.34, 0, 0), E(0, 0, 0), E(-0.34, 0, 0)]),
      q('HorseLegHL', times, [E(-0.30, 0, 0), E(0, 0, 0), E(0.30, 0, 0), E(0, 0, 0), E(-0.30, 0, 0)]),
      q('HorseLegHR', times, [E(0.30, 0, 0), E(0, 0, 0), E(-0.30, 0, 0), E(0, 0, 0), E(0.30, 0, 0)]),
      v('Root', times, [V(0, 0, 0), V(0, 0.018, 0), V(0, 0, 0), V(0, 0.018, 0), V(0, 0, 0)]),
    ]));
  }

  // mount
  {
    const times = [0, 0.35, 0.75, 1.15, 1.6];
    const riderRest = restP('Root');
    clips.push(new THREE.AnimationClip('mount', 1.6, [
      v('Root', times, [riderRest.clone(), V(0.40, 0.02, -0.02), V(0.78, 0.32, -0.05), V(0.96, 0.56, 0.03), V(0.96, 0.48, 0.04)]),
      q('ThighL', times, [E(0, 0, 0), E(0.42, 0, 0), E(0.95, 0, 0.22), E(0.72, 0, 0.36), E(0.58, 0, 0.34)]),
      q('ShinL', times, [E(0, 0, 0), E(0.40, 0, 0), E(1.05, 0, 0), E(1.32, 0, 0), E(1.28, 0, 0)]),
      q('ThighR', times, [E(0, 0, 0), E(0.20, 0, 0), E(0.70, 0, -0.18), E(0.62, 0, -0.36), E(0.56, 0, -0.34)]),
      q('ShinR', times, [E(0, 0, 0), E(0.28, 0, 0), E(0.90, 0, 0), E(1.26, 0, 0), E(1.24, 0, 0)]),
      q('UpperArmL', times, [E(0, 0, 0), E(-0.28, 0, 0), E(-0.62, 0, 0.10), E(-0.78, 0, 0.08), E(-0.66, 0, 0.06)]),
      q('UpperArmR', times, [E(0, 0, 0), E(0.22, 0, 0), E(-0.48, 0, -0.10), E(-0.72, 0, -0.08), E(-0.62, 0, -0.06)]),
      q('ForearmR', times, [E(0, 0, 0), E(-0.10, 0, 0), E(-0.34, 0, 0), E(-0.42, 0, 0), E(-0.36, 0, 0)]),
      q('Sword', times, [E(0, 0, 0), E(-0.08, 0, 0), E(-0.24, 0, 0), E(-0.30, 0, 0), E(-0.26, 0, 0)]),
      q('Spine', times, [E(0, 0, 0), E(0.05, 0, 0), E(0.16, 0, 0), E(0.10, 0, 0), E(0.05, 0, 0)]),
      q('HorseBody', times, [E(0, 0, 0), E(0.01, 0, 0), E(-0.03, 0, 0), E(0.02, 0, 0), E(0, 0, 0)]),
      q('CoatTailL', times, [E(0, 0, 0), E(0.08, 0, 0), E(0.24, 0, 0), E(0.18, 0, 0), E(0.12, 0, 0)]),
      q('CoatTailR', times, [E(0, 0, 0), E(0.08, 0, 0), E(0.24, 0, 0), E(0.18, 0, 0), E(0.12, 0, 0)]),
    ]));
  }

  // dismount
  {
    const times = [0, 0.30, 0.65, 1.05, 1.5];
    clips.push(new THREE.AnimationClip('dismount', 1.5, [
      v('Root', times, [V(0.96, 0.48, 0.04), V(0.96, 0.62, 0.02), V(0.72, 0.38, 0.06), V(0.38, 0.06, 0.05), V(0, 0, 0)]),
      q('ThighL', times, [E(0.58, 0, 0.34), E(0.82, 0, 0.30), E(0.98, 0, 0.18), E(0.40, 0, 0.04), E(0, 0, 0)]),
      q('ShinL', times, [E(1.28, 0, 0), E(1.18, 0, 0), E(0.86, 0, 0), E(0.30, 0, 0), E(0, 0, 0)]),
      q('ThighR', times, [E(0.56, 0, -0.34), E(0.74, 0, -0.28), E(0.42, 0, -0.10), E(0.12, 0, -0.02), E(0, 0, 0)]),
      q('ShinR', times, [E(1.24, 0, 0), E(1.10, 0, 0), E(0.78, 0, 0), E(0.26, 0, 0), E(0, 0, 0)]),
      q('UpperArmL', times, [E(-0.66, 0, 0.06), E(-0.72, 0, 0.06), E(-0.48, 0, 0), E(-0.14, 0, 0), E(0, 0, 0)]),
      q('UpperArmR', times, [E(-0.62, 0, -0.06), E(-0.68, 0, -0.06), E(-0.40, 0, 0), E(0.10, 0, 0), E(0, 0, 0)]),
      q('ForearmR', times, [E(-0.36, 0, 0), E(-0.40, 0, 0), E(-0.24, 0, 0), E(-0.06, 0, 0), E(0, 0, 0)]),
      q('Sword', times, [E(-0.26, 0, 0), E(-0.30, 0, 0), E(-0.18, 0, 0), E(-0.04, 0, 0), E(0, 0, 0)]),
      q('Spine', times, [E(0.05, 0, 0), E(0.14, 0, 0), E(0.18, 0, 0), E(0.06, 0, 0), E(0, 0, 0)]),
      q('CoatTailL', times, [E(0.12, 0, 0), E(0.22, 0, 0), E(0.20, 0, 0), E(0.06, 0, 0), E(0, 0, 0)]),
      q('CoatTailR', times, [E(0.12, 0, 0), E(0.22, 0, 0), E(0.20, 0, 0), E(0.06, 0, 0), E(0, 0, 0)]),
    ]));
  }

  // mountedAttack: monotonic forward displacement
  {
    const times = [0, 0.24, 0.52, 0.78, 1.06, 1.4];
    clips.push(new THREE.AnimationClip('mountedAttack', 1.4, [
      v('ChargeOffset', times, [V(0, 0, 0), V(0, 0, 0.06), V(0, 0.05, 0.72), V(0, 0.06, 1.62), V(0, 0.03, 2.32), V(0, 0, 2.55)]),
      v('Root', times, [V(0.96, 0.48, 0.04), V(0.96, 0.50, 0.02), V(0.96, 0.47, 0.06), V(0.96, 0.46, 0.08), V(0.96, 0.48, 0.06), V(0.96, 0.48, 0.04)]),
      q('HorseLegFL', times, [E(0.30, 0, 0), E(-0.42, 0, 0), E(0.36, 0, 0), E(-0.40, 0, 0), E(0.28, 0, 0), E(0.10, 0, 0)]),
      q('HorseLegFR', times, [E(-0.34, 0, 0), E(0.34, 0, 0), E(-0.40, 0, 0), E(0.32, 0, 0), E(-0.26, 0, 0), E(-0.08, 0, 0)]),
      q('HorseLegHL', times, [E(-0.30, 0, 0), E(0.28, 0, 0), E(-0.36, 0, 0), E(0.34, 0, 0), E(-0.24, 0, 0), E(-0.06, 0, 0)]),
      q('HorseLegHR', times, [E(0.32, 0, 0), E(-0.38, 0, 0), E(0.34, 0, 0), E(-0.32, 0, 0), E(0.24, 0, 0), E(0.06, 0, 0)]),
      q('HorseBody', times, [E(0, 0, 0), E(-0.06, 0, 0), E(0.10, 0, 0), E(-0.04, 0, 0), E(0.08, 0, 0), E(0, 0, 0)]),
      q('HorseNeck', times, [E(0, 0, 0), E(-0.12, 0, 0), E(0.10, 0, 0), E(-0.14, 0, 0), E(0.12, 0, 0), E(0, 0, 0)]),
      q('HorseTail', times, [E(0, 0, 0), E(-0.20, 0.08, 0), E(0.18, -0.06, 0), E(-0.18, 0.06, 0), E(0.14, 0, 0), E(0, 0, 0)]),
      q('UpperArmR', times, [E(0.05, 0, 0), E(-0.55, 0, -0.08), E(-1.42, 0, -0.14), E(-0.92, 0, -0.10), E(-0.20, 0, -0.04), E(0.05, 0, 0)]),
      q('ForearmR', times, [E(-0.06, 0, 0), E(-0.52, 0, 0), E(-0.14, 0, 0), E(-0.24, 0, 0), E(-0.10, 0, 0), E(-0.06, 0, 0)]),
      q('Sword', times, [E(0, 0, 0), E(-0.22, 0, 0), E(0.42, 0, 0), E(0.72, 0, 0), E(0.10, 0, 0), E(0, 0, 0)]),
      q('UpperArmL', times, [E(-0.66, 0, 0.06), E(-0.78, 0, 0.10), E(-0.54, 0, 0.08), E(-0.72, 0, 0.06), E(-0.60, 0, 0.06), E(-0.66, 0, 0.06)]),
      q('Spine', times, [E(0.05, 0, 0), E(-0.10, 0, 0), E(0.22, 0, 0), E(0.16, 0, 0), E(0.02, 0, 0), E(0.05, 0, 0)]),
      q('BrambleRoot', times, [E(0, 0, 0), E(0.10, 0, 0.04), E(0.24, 0, 0.08), E(0.18, 0, 0.06), E(0.08, 0, 0.02), E(0, 0, 0)]),
      q('CoatTailL', times, [E(0.12, 0, 0), E(0.30, 0, 0), E(0.42, 0, 0), E(0.34, 0, 0), E(0.20, 0, 0), E(0.12, 0, 0)]),
      q('CoatTailR', times, [E(0.12, 0, 0), E(0.30, 0, 0), E(0.42, 0, 0), E(0.34, 0, 0), E(0.20, 0, 0), E(0.12, 0, 0)]),
    ]));
  }

  // attackSwing (on foot, sword held downward -> overhead slash)
  {
    const times = [0, 0.22, 0.48, 0.74, 1];
    clips.push(new THREE.AnimationClip('attackSwing', 1, [
      q('UpperArmR', times, [E(0.05, 0, 0), E(-0.85, 0, -0.10), E(-1.55, 0, -0.14), E(-0.40, 0, -0.06), E(0.05, 0, 0)]),
      q('ForearmR', times, [E(-0.06, 0, 0), E(-0.70, 0, 0), E(-0.14, 0, 0), E(-0.26, 0, 0), E(-0.06, 0, 0)]),
      q('Sword', times, [E(0, 0, 0), E(-0.28, 0, 0), E(0.40, 0, 0), E(0.62, 0, 0), E(0, 0, 0)]),
      q('Spine', times, [E(0, 0, 0), E(-0.10, -0.06, 0), E(0.20, 0.08, 0), E(0.08, 0, 0), E(0, 0, 0)]),
      q('UpperArmL', times, [E(0, 0, 0), E(-0.24, 0, 0), E(0.20, 0, 0), E(0.06, 0, 0), E(0, 0, 0)]),
      q('BrambleRoot', times, [E(0, 0, 0), E(0.06, 0, 0), E(0.18, 0, 0.04), E(0.06, 0, 0), E(0, 0, 0)]),
    ]));
  }

  // flinch
  {
    const times = [0, 0.16, 0.38, 0.7];
    clips.push(new THREE.AnimationClip('flinch', 0.7, [
      q('Chest', times, [E(0, 0, 0), E(-0.24, 0, 0), E(-0.10, 0, 0), E(0, 0, 0)]),
      q('Head', times, [E(0, 0, 0), E(-0.30, 0.06, 0), E(-0.12, 0, 0), E(0, 0, 0)]),
      q('UpperArmL', times, [E(0, 0, 0), E(0.34, 0, 0.14), E(0.12, 0, 0.04), E(0, 0, 0)]),
      q('UpperArmR', times, [E(0.05, 0, 0), E(0.32, 0, -0.12), E(0.12, 0, -0.04), E(0.05, 0, 0)]),
      v('Root', times, [V(0, 0, 0), V(0, 0, -0.06), V(0, 0, -0.02), V(0, 0, 0)]),
    ]));
  }

  // dead: shallower fall to avoid ground penetration
  {
    const times = [0, 0.35, 0.8, 1.4];
    clips.push(new THREE.AnimationClip('dead', 1.4, [
      v('Root', times, [V(0, 0, 0), V(-0.08, -0.05, 0), V(-0.18, -0.11, 0.02), V(-0.20, -0.13, 0.02)]),
      q('Root', times, [E(0, 0, 0), E(0, 0, 0.28), E(0, 0, 1.05), E(0, 0, 1.24)]),
      q('Head', times, [E(0, 0, 0), E(0.20, 0, 0), E(0.36, 0.10, 0), E(0.40, 0.12, 0)]),
      q('UpperArmL', times, [E(0, 0, 0), E(0.46, 0, 0.28), E(0.82, 0, 0.38), E(0.92, 0, 0.40)]),
      q('UpperArmR', times, [E(0.05, 0, 0), E(0.42, 0, -0.24), E(0.78, 0, -0.36), E(0.88, 0, -0.38)]),
      q('BrambleRoot', times, [E(0, 0, 0), E(0.16, 0, 0.06), E(0.36, 0, 0.12), E(0.42, 0, 0.14)]),
      q('HorseBody', times, [E(0, 0, 0), E(-0.10, 0, 0), E(-0.20, 0, 0.08), E(-0.24, 0, 0.10)]),
      v('HorseRoot', times, [V(0.96, 0, -0.08), V(0.96, 0.03, -0.08), V(0.96, -0.08, -0.08), V(0.96, -0.10, -0.08)]),
    ]));
  }

  // reviveRise
  {
    const times = [0, 0.42, 0.95, 1.4];
    clips.push(new THREE.AnimationClip('reviveRise', 1.4, [
      v('Root', times, [V(-0.20, -0.13, 0.02), V(-0.16, -0.08, 0.01), V(-0.04, -0.02, 0), V(0, 0, 0)]),
      q('Root', times, [E(0, 0, 1.24), E(0, 0, 0.78), E(0, 0, 0.14), E(0, 0, 0)]),
      q('Head', times, [E(0.40, 0.12, 0), E(0.24, 0.04, 0), E(0.06, 0, 0), E(0, 0, 0)]),
      q('UpperArmL', times, [E(0.92, 0, 0.40), E(0.64, 0, 0.24), E(0.18, 0, 0.06), E(0, 0, 0)]),
      q('UpperArmR', times, [E(0.88, 0, -0.38), E(0.60, 0, -0.22), E(0.16, 0, -0.06), E(0.05, 0, 0)]),
      q('BrambleRoot', times, [E(0.42, 0, 0.14), E(0.26, 0, 0.08), E(0.06, 0, 0.02), E(0, 0, 0)]),
      q('HorseBody', times, [E(-0.24, 0, 0.10), E(-0.16, 0, 0.06), E(-0.03, 0, 0), E(0, 0, 0)]),
      v('HorseRoot', times, [V(0.96, -0.10, -0.08), V(0.96, -0.04, -0.08), V(0.96, 0, -0.08), V(0.96, 0, -0.08)]),
    ]));
  }

  // cheer
  {
    const times = [0, 0.3, 0.62, 0.9, 1.2];
    clips.push(new THREE.AnimationClip('cheer', 1.2, [
      q('UpperArmL', times, [E(0, 0, 0), E(-1.78, 0, 0.24), E(-2.08, 0, 0.30), E(-1.68, 0, 0.22), E(0, 0, 0)]),
      q('UpperArmR', times, [E(0.05, 0, 0), E(-1.72, 0, -0.22), E(-2.02, 0, -0.28), E(-1.62, 0, -0.20), E(0.05, 0, 0)]),
      q('Head', times, [E(0, 0, 0), E(-0.24, 0, 0), E(-0.34, 0, 0), E(-0.14, 0, 0), E(0, 0, 0)]),
      q('BrambleRoot', times, [E(0, 0, 0), E(0.12, 0, 0.04), E(0.22, 0, 0.08), E(0.10, 0, 0.02), E(0, 0, 0)]),
      q('HorseHead', times, [E(0, 0, 0), E(-0.20, 0, 0), E(-0.30, 0, 0), E(-0.12, 0, 0), E(0, 0, 0)]),
    ]));
  }

  return clips;
}
