import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const clamp = (value) => Math.max(0, Math.min(1, value));
const ease = (value) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const q = (rotation) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation));

function randomSource(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

function canvasTexture(color, seed, size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const image = context.createImageData(size, size);
  const random = randomSource(seed);
  const base = new THREE.Color(color).convertLinearToSRGB();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const index = (y * size + x) * 4;
    const grain = (random() - .5) * 24;
    const weave = ((x % 4 === 0 ? -5 : 0) + (y % 4 === 0 ? 4 : 0));
    image.data[index] = Math.max(0, Math.min(255, base.r * 255 + grain + weave));
    image.data[index + 1] = Math.max(0, Math.min(255, base.g * 255 + grain + weave));
    image.data[index + 2] = Math.max(0, Math.min(255, base.b * 255 + grain + weave));
    image.data[index + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.anisotropy = 4;
  return texture;
}

function scalarTexture(kind, seed, size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const image = context.createImageData(size, size);
  const random = randomSource(seed);
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const index = (y * size + x) * 4;
    const grain = random();
    heights[y * size + x] = grain;
    const value = kind === 'roughness' ? 145 + grain * 95 : 205 + grain * 50;
    image.data[index] = image.data[index + 1] = image.data[index + 2] = value;
    image.data[index + 3] = 255;
  }
  if (kind === 'normal') for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const left = heights[y * size + (x + size - 1) % size];
    const right = heights[y * size + (x + 1) % size];
    const up = heights[((y + size - 1) % size) * size + x];
    const down = heights[((y + 1) % size) * size + x];
    const normal = V((left - right) * 1.6, (up - down) * 1.6, 1).normalize();
    const index = (y * size + x) * 4;
    image.data[index] = (normal.x * .5 + .5) * 255;
    image.data[index + 1] = (normal.y * .5 + .5) * 255;
    image.data[index + 2] = (normal.z * .5 + .5) * 255;
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.anisotropy = 4;
  return texture;
}

function pbrMaterial(name, color, options = {}) {
  const seed = options.seed ?? 1;
  return new THREE.MeshPhysicalMaterial({
    name,
    color: 0xffffff,
    map: canvasTexture(color, seed),
    roughness: options.roughness ?? .8,
    roughnessMap: scalarTexture('roughness', seed + 17),
    metalness: options.metalness ?? 0,
    metalnessMap: scalarTexture('metalness', seed + 31),
    normalMap: scalarTexture('normal', seed + 47),
    normalScale: new THREE.Vector2(options.normal ?? .22, options.normal ?? .22),
    clearcoat: options.clearcoat ?? 0,
    clearcoatRoughness: .6,
  });
}

function createMaterials() {
  return {
    coat: pbrMaterial('weathered_teal_coat', '#28514d', { seed: 5, roughness: .92, normal: .3 }),
    coatDark: pbrMaterial('coal_green_trousers', '#233834', { seed: 9, roughness: .94, normal: .26 }),
    lining: pbrMaterial('oxblood_lining', '#6d3036', { seed: 13, roughness: .9, normal: .24 }),
    patch: pbrMaterial('mustard_mending', '#a07b3f', { seed: 17, roughness: .94, normal: .3 }),
    skin: pbrMaterial('sallow_skin', '#b9956f', { seed: 21, roughness: .78, normal: .18 }),
    hair: pbrMaterial('greasy_black_hair', '#171b1b', { seed: 25, roughness: .72, normal: .24, clearcoat: .12 }),
    leather: pbrMaterial('cracked_leather', '#3b2b25', { seed: 29, roughness: .82, normal: .34 }),
    brass: pbrMaterial('tarnished_brass', '#8d713f', { seed: 33, roughness: .48, metalness: .72, normal: .2 }),
    iron: pbrMaterial('black_iron', '#303536', { seed: 37, roughness: .55, metalness: .65, normal: .24 }),
    bone: pbrMaterial('dirty_linen', '#c2b28f', { seed: 41, roughness: .95, normal: .28 }),
    ink: pbrMaterial('mouth_and_eyes', '#171313', { seed: 45, roughness: .9, normal: .08 }),
    white: pbrMaterial('eye_white', '#d8cfb6', { seed: 49, roughness: .58, normal: .06 }),
  };
}

function plateGeometry(points, depth = .012) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let index = 1; index < points.length; index++) shape.lineTo(points[index][0], points[index][1]);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: .0025, bevelThickness: .0025, bevelSegments: 1, curveSegments: 6 });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

function taperedTube(points, radii, segments = 22, sides = 9) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(segments, false);
  const positions = [], uvs = [], indices = [];
  for (let row = 0; row <= segments; row++) {
    const t = row / segments;
    const center = curve.getPointAt(t);
    const scaled = t * (radii.length - 1);
    const index = Math.min(radii.length - 2, Math.floor(scaled));
    const radius = THREE.MathUtils.lerp(radii[index], radii[index + 1], scaled - index);
    for (let side = 0; side <= sides; side++) {
      const angle = side / sides * TAU;
      const point = center.clone().addScaledVector(frames.normals[row], Math.cos(angle) * radius).addScaledVector(frames.binormals[row], Math.sin(angle) * radius);
      positions.push(point.x, point.y, point.z);
      uvs.push(side / sides, t);
    }
  }
  for (let row = 0; row < segments; row++) for (let side = 0; side < sides; side++) {
    const a = row * (sides + 1) + side, b = a + sides + 1;
    indices.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function limbGeometry(points, radiusStops, segments = 36, sides = 12) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(segments, false);
  const split = points[0].distanceTo(points[1]) / curve.getLength();
  const positions = [], uvs = [], weights = [], indices = [];
  for (let row = 0; row <= segments; row++) {
    const t = row / segments, center = curve.getPointAt(t);
    let radius = radiusStops[radiusStops.length - 1][1];
    for (let index = 0; index < radiusStops.length - 1; index++) {
      const [startT, startRadius] = radiusStops[index], [endT, endRadius] = radiusStops[index + 1];
      if (t >= startT && t <= endT) { radius = THREE.MathUtils.lerp(startRadius, endRadius, (t - startT) / Math.max(.00001, endT - startT)); break; }
    }
    const firstBlend = t < split ? t / split : 1, secondBlend = t > split ? (t - split) / (1 - split) : 0;
    const chainWeights = t <= split ? [1 - ease(firstBlend), ease(firstBlend), 0] : [0, 1 - ease(secondBlend), ease(secondBlend)];
    for (let side = 0; side <= sides; side++) {
      const angle = side / sides * TAU;
      const point = center.clone().addScaledVector(frames.normals[row], Math.cos(angle) * radius).addScaledVector(frames.binormals[row], Math.sin(angle) * radius);
      positions.push(point.x, point.y, point.z);
      uvs.push(side / sides, t);
      weights.push(...chainWeights);
    }
  }
  for (let row = 0; row < segments; row++) for (let side = 0; side < sides; side++) {
    const a = row * (sides + 1) + side, b = a + sides + 1;
    indices.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('chainWeights', new THREE.Float32BufferAttribute(weights, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const quaternionTrack = (name, times, values) => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values.flatMap((value) => value.toArray()));
const vectorTrack = (name, times, values) => new THREE.VectorKeyframeTrack(`${name}.position`, times, values.flatMap((value) => value.toArray()));
const scaleTrack = (name, times, values) => new THREE.VectorKeyframeTrack(`${name}.scale`, times, values.flatMap((value) => [value, value, value]));

function reverseClip(clip) {
  const tracks = clip.tracks.map((track) => {
    const stride = track.values.length / track.times.length;
    const times = [...track.times].reverse().map((time) => clip.duration - time);
    const values = [];
    for (let index = track.values.length - stride; index >= 0; index -= stride) values.push(...track.values.slice(index, index + stride));
    return new track.constructor(track.name, times, values);
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

function solveArm(upper, forearm, hand, target, bendDirection, restPose, handWorld = new THREE.Quaternion()) {
  const shoulder = upper.getWorldPosition(new THREE.Vector3());
  const parentRest = upper.parent.getWorldQuaternion(new THREE.Quaternion());
  const upperLength = forearm.position.length(), lowerLength = hand.position.length();
  const toTarget = target.clone().sub(shoulder);
  const distance = Math.min(toTarget.length(), upperLength + lowerLength - .00001);
  const direction = toTarget.normalize(), reachable = shoulder.clone().addScaledVector(direction, distance);
  const along = (upperLength * upperLength - lowerLength * lowerLength + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, upperLength * upperLength - along * along));
  const bend = bendDirection.clone().addScaledVector(direction, -bendDirection.dot(direction)).normalize();
  const elbow = shoulder.clone().addScaledVector(direction, along).addScaledVector(bend, height);
  const upperDirection = elbow.clone().sub(shoulder).normalize(), lowerDirection = reachable.clone().sub(elbow).normalize();
  const upperRest = restPose.get(upper.name), lowerRest = restPose.get(forearm.name);
  const upperBaseWorld = parentRest.clone().multiply(upperRest.quaternion);
  const upperOffset = forearm.position.clone().applyQuaternion(upperBaseWorld).normalize();
  const upperWorld = new THREE.Quaternion().setFromUnitVectors(upperOffset, upperDirection).multiply(upperBaseWorld);
  const upperLocal = parentRest.clone().invert().multiply(upperWorld);
  const lowerBaseWorld = upperWorld.clone().multiply(lowerRest.quaternion);
  const lowerOffset = hand.position.clone().applyQuaternion(lowerBaseWorld).normalize();
  const lowerWorld = new THREE.Quaternion().setFromUnitVectors(lowerOffset, lowerDirection).multiply(lowerBaseWorld);
  return { upper: upperLocal, forearm: upperWorld.clone().invert().multiply(lowerWorld), hand: lowerWorld.clone().invert().multiply(handWorld), target: reachable };
}

function buildSkinnedMeshes(root, bones, entries) {
  const boneIndices = new Map(bones.map((bone, index) => [bone.name, index]));
  const groups = new Map();
  for (const entry of entries) {
    const key = entry.material.uuid;
    if (!groups.has(key)) groups.set(key, { material: entry.material, items: [] });
    groups.get(key).items.push(entry);
  }
  const skeleton = new THREE.Skeleton(bones);
  let triangles = 0, vertices = 0;
  for (const { material, items } of groups.values()) {
    const geometries = items.map((item) => {
      const geometry = item.geometry.clone(), count = geometry.attributes.position.count;
      const skinIndices = new Uint8Array(count * 4), skinWeights = new Uint8Array(count * 4);
      if (item.chain) {
        const chain = item.chain.map((name) => boneIndices.get(name)), source = geometry.attributes.chainWeights;
        for (let index = 0; index < count; index++) {
          const weights = [source.getX(index), source.getY(index), source.getZ(index)];
          const rounded = weights.map((weight) => Math.round(weight * 255));
          rounded[rounded.indexOf(Math.max(...rounded))] += 255 - rounded.reduce((sum, weight) => sum + weight, 0);
          for (let slot = 0; slot < 3; slot++) { skinIndices[index * 4 + slot] = chain[slot]; skinWeights[index * 4 + slot] = rounded[slot]; }
        }
      } else {
        const boneIndex = boneIndices.get(item.bone);
        skinIndices.fill(boneIndex);
        for (let index = 0; index < count; index++) skinWeights[index * 4] = 255;
      }
      geometry.deleteAttribute('chainWeights');
      geometry.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skinIndices, 4));
      geometry.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(skinWeights, 4, true));
      return geometry;
    });
    const geometry = mergeGeometries(geometries, false);
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = `DajiankeV2_${material.name}`;
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    root.add(mesh); mesh.bind(skeleton, new THREE.Matrix4());
    triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3;
    vertices += geometry.attributes.position.count;
    geometries.forEach((item) => item.dispose());
    items.forEach((item) => item.geometry.dispose());
  }
  return { skeleton, triangles, vertices, meshes: groups.size };
}

export function createDajiankeV2() {
  const materials = createMaterials();
  const root = new THREE.Group(); root.name = 'DajiankeV2';
  root.userData = { visualId: 'dajianke-v2', suggestedCharId: 'dajianke', upAxis: '+Y', forwardAxis: '+Z', units: 'meters', externalCredentialsUsed: false };
  const bones = [], boneMap = new Map();
  const addBone = (name, parent, position) => {
    const bone = new THREE.Bone(); bone.name = name; bone.position.copy(position); parent.add(bone); bones.push(bone); boneMap.set(name, bone); return bone;
  };
  const Root = addBone('Root', root, V(0, .02, 0));
  const Pelvis = addBone('Pelvis', Root, V(0, .92, 0));
  const Spine = addBone('Spine', Pelvis, V(0, .16, 0));
  const Chest = addBone('Chest', Spine, V(0, .23, 0));
  const Neck = addBone('Neck', Chest, V(0, .22, .045));
  const Head = addBone('Head', Neck, V(0, .13, .055));
  const UpperArmL = addBone('UpperArmL', Chest, V(-.27, .13, 0));
  const ForearmL = addBone('ForearmL', UpperArmL, V(0, -.31, 0));
  const HandL = addBone('HandL', ForearmL, V(0, -.28, 0));
  const UpperArmR = addBone('UpperArmR', Chest, V(.27, .13, 0));
  const ForearmR = addBone('ForearmR', UpperArmR, V(0, -.36, 0));
  const HandR = addBone('HandR', ForearmR, V(0, -.34, 0));
  const FingerTip = addBone('FingerTip', HandR, V(.035, -.29, .04));
  const ThighL = addBone('ThighL', Pelvis, V(-.12, -.04, 0));
  const ShinL = addBone('ShinL', ThighL, V(0, -.40, 0));
  const FootL = addBone('FootL', ShinL, V(0, -.40, 0));
  const ThighR = addBone('ThighR', Pelvis, V(.12, -.04, 0));
  const ShinR = addBone('ShinR', ThighR, V(0, -.40, 0));
  const FootR = addBone('FootR', ShinR, V(0, -.40, 0));
  const CoatTailL = addBone('CoatTailL', Pelvis, V(-.11, -.02, -.12));
  const CoatTailR = addBone('CoatTailR', Pelvis, V(.11, -.02, -.12));
  const CollarL = addBone('CollarL', Chest, V(-.11, .16, .015));
  const CollarR = addBone('CollarR', Chest, V(.11, .16, .015));
  const HaloPivot = addBone('HaloPivot', Chest, V(0, .12, -.22));

  root.updateMatrixWorld(true);
  const initialRest = new Map(bones.map((bone) => [bone.name, { position: bone.position.clone(), quaternion: bone.quaternion.clone(), scale: bone.scale.clone() }]));
  const leftGrip = solveArm(UpperArmL, ForearmL, HandL, V(-.15, 1.04, .31), V(-.8, -.35, .55), initialRest);
  const rightGrip = solveArm(UpperArmR, ForearmR, HandR, V(.34, .75, .16), V(.8, -.25, .45), initialRest);
  for (const [bone, pose] of [[UpperArmL, leftGrip], [ForearmL, leftGrip], [HandL, leftGrip], [UpperArmR, rightGrip], [ForearmR, rightGrip], [HandR, rightGrip]]) bone.quaternion.copy(bone.name.startsWith('Upper') ? pose.upper : bone.name.startsWith('Fore') ? pose.forearm : pose.hand);
  Spine.rotation.x = .11; Chest.rotation.x = .08; Neck.rotation.x = -.12; Head.rotation.x = -.08; Head.rotation.z = -.055;
  CollarL.rotation.set(-.08, -.25, -.22); CollarR.rotation.set(-.08, .25, .22);
  const restHaloQuaternion = q([.16, 0, -.12]); HaloPivot.quaternion.copy(restHaloQuaternion);
  root.updateMatrixWorld(true);
  const restLeft = HandL.getWorldPosition(new THREE.Vector3()), restRight = HandR.getWorldPosition(new THREE.Vector3());

  const entries = [];
  const part = (bone, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) => {
    const mesh = new THREE.Mesh(geometry, material); mesh.position.set(...position); mesh.rotation.set(...rotation); mesh.scale.set(...scale); bone.add(mesh); entries.push({ mesh, bone: bone.name, material, geometry: geometry.clone() }); return mesh;
  };
  const tube = (bone, points, radii, material, segments = 20, sides = 9) => part(bone, taperedTube(points, radii, segments, sides), material);
  const chain = (names, points, radii, material) => entries.push({ geometry: limbGeometry(points, radii.map((radius, index) => [index / (radii.length - 1), radius]), 36, 12), material, chain: names });
  const rounded = (width, height, depth, radius = .02) => new RoundedBoxGeometry(width, height, depth, 2, radius);
  const sphere = (radius = 1) => new THREE.SphereGeometry(radius, 18, 12);

  part(Pelvis, sphere(), materials.coatDark, [0, -.02, 0], [0, 0, 0], [.22, .16, .15]);
  part(Pelvis, new THREE.CylinderGeometry(.225, .215, .085, 14), materials.leather, [0, .055, 0], [0, 0, -.04], [1, 1, .72]);
  part(Pelvis, rounded(.09, .07, .03, .008), materials.brass, [0, .055, .17]);
  part(Pelvis, rounded(.05, .038, .012, .004), materials.leather, [0, .055, .19]);
  const torsoProfile = [new THREE.Vector2(.17, -.12), new THREE.Vector2(.21, -.02), new THREE.Vector2(.19, .13), new THREE.Vector2(.235, .25), new THREE.Vector2(.20, .31)];
  part(Spine, new THREE.LatheGeometry(torsoProfile, 18), materials.coat, [0, 0, 0], [0, 0, 0], [1, 1, .72]);
  part(Chest, sphere(), materials.coat, [0, .03, .015], [.08, 0, 0], [.255, .205, .17]);
  part(Chest, plateGeometry([[-.075, .16], [.06, .12], [.10, -.10], [-.02, -.17], [-.09, -.06]], .014), materials.lining, [0, .02, .158], [0, 0, -.12]);
  part(Chest, plateGeometry([[-.08, .04], [.03, .08], [.07, -.04], [-.01, -.09]], .008), materials.patch, [.13, -.08, .145], [0, .25, .18]);
  for (const offset of [-.08, 0, .08]) part(Chest, new THREE.CylinderGeometry(.009, .009, .025, 7), materials.brass, [offset, .14 - Math.abs(offset), .177], [Math.PI / 2, 0, 0]);
  part(Neck, new THREE.CylinderGeometry(.061, .073, .20, 12), materials.skin, [0, -.01, .015], [-.12, 0, 0]);

  part(Head, sphere(), materials.skin, [0, .12, .015], [0, 0, 0], [.168, .225, .158]);
  part(Head, sphere(), materials.skin, [0, -.015, .055], [0, 0, 0], [.125, .105, .115]);
  part(Head, sphere(), materials.skin, [0, -.075, .095], [0, 0, 0], [.085, .052, .075]);
  for (const side of [-1, 1]) {
    part(Head, sphere(.04), materials.skin, [side * .095, .075, .12], [0, 0, 0], [1.25, .72, .65]);
    part(Head, sphere(.033), materials.skin, [side * .168, .12, .005], [0, 0, 0], [.5, 1.25, .7]);
    part(Head, sphere(.026), materials.white, [side * .062, .155, .148], [0, 0, side * .10], [1, side > 0 ? .35 : .52, .3]);
    part(Head, sphere(.010), materials.ink, [side * .058, .154, .169], [0, 0, 0], [.8, 1, .35]);
  }
  tube(Head, [V(-.11, .195, .145), V(-.055, .21, .167), V(-.015, .20, .164)], [.016, .020, .012], materials.hair, 10, 7);
  tube(Head, [V(.018, .20, .164), V(.065, .225, .16), V(.115, .215, .14)], [.012, .019, .014], materials.hair, 10, 7);
  tube(Head, [V(0, .18, .145), V(0, .09, .225), V(0, .015, .285), V(0, -.015, .31)], [.032, .029, .024, .018], materials.skin, 18, 10);
  part(Head, sphere(.022), materials.skin, [0, -.012, .306], [0, 0, 0], [1.2, .8, 1]);
  tube(Head, [V(-.068, .015, .153), V(-.02, -.005, .176), V(.035, -.012, .174), V(.075, .02, .148)], [.009, .012, .010, .007], materials.ink, 14, 7);
  part(Head, rounded(.025, .034, .014, .004), materials.brass, [.038, -.012, .184], [0, 0, -.08]);
  part(Head, new THREE.SphereGeometry(.178, 22, 12, 0, TAU, 0, Math.PI * .48), materials.hair, [0, .19, -.01], [0, 0, 0], [.94, 1.08, .92]);
  tube(Head, [V(-.02, .29, -.02), V(-.09, .38, -.06), V(-.16, .41, -.10)], [.045, .030, .004], materials.hair, 12, 8);
  tube(Head, [V(.02, .29, -.02), V(.10, .37, -.08), V(.18, .36, -.14)], [.042, .026, .004], materials.hair, 12, 8);
  tube(Head, [V(0, .28, -.06), V(.015, .35, -.14), V(-.015, .39, -.20)], [.04, .024, .003], materials.hair, 12, 8);

  part(CollarL, plateGeometry([[0, .08], [-.16, .20], [-.24, .05], [-.17, -.23], [-.02, -.12]], .018), materials.coat, [0, 0, 0], [0, -.15, 0]);
  part(CollarL, plateGeometry([[-.02, .05], [-.15, .15], [-.20, .04], [-.14, -.17], [-.03, -.09]], .008), materials.lining, [0, 0, .014], [0, -.15, 0]);
  part(CollarR, plateGeometry([[0, .08], [.16, .20], [.24, .05], [.17, -.23], [.02, -.12]], .018), materials.coat, [0, 0, 0], [0, .15, 0]);
  part(CollarR, plateGeometry([[.02, .05], [.15, .15], [.20, .04], [.14, -.17], [.03, -.09]], .008), materials.lining, [0, 0, .014], [0, .15, 0]);

  for (const side of [-1, 1]) {
    const upper = side < 0 ? UpperArmL : UpperArmR, forearm = side < 0 ? ForearmL : ForearmR, hand = side < 0 ? HandL : HandR;
    chain([upper.name, forearm.name, hand.name], [upper.getWorldPosition(new THREE.Vector3()), forearm.getWorldPosition(new THREE.Vector3()), hand.getWorldPosition(new THREE.Vector3())], side < 0 ? [.086, .074, .053] : [.076, .062, .048], materials.coat);
    part(upper, sphere(), materials.coat, [0, -.03, 0], [0, 0, 0], [.095, .11, .095]);
    part(forearm, new THREE.CylinderGeometry(.062, .058, .07, 10), side < 0 ? materials.patch : materials.lining, [0, -.225, 0], [0, 0, side * .04]);
    part(hand, sphere(), materials.skin, [0, -.035, .005], [0, 0, 0], side < 0 ? [.068, .09, .052] : [.062, .105, .05]);
    for (let index = 0; index < 4; index++) tube(hand, [V((index - 1.5) * .018, -.07, .01), V((index - 1.5) * .021, -.13 - (side > 0 && index === 1 ? .06 : 0), .018)], [.010, .006], materials.skin, 5, 6);
  }
  tube(HandR, [V(.025, -.08, .015), V(.04, -.18, .025), V(.035, -.29, .04)], [.016, .012, .004], materials.skin, 10, 7);
  part(HandL, new THREE.CylinderGeometry(.032, .032, .24, 10), materials.bone, [0, -.08, .055], [0, 0, Math.PI / 2]);
  for (const offset of [-.09, .09]) part(HandL, new THREE.TorusGeometry(.034, .006, 5, 12), materials.leather, [offset, -.08, .055], [0, Math.PI / 2, 0]);

  for (const side of [-1, 1]) {
    const thigh = side < 0 ? ThighL : ThighR, shin = side < 0 ? ShinL : ShinR, foot = side < 0 ? FootL : FootR;
    chain([thigh.name, shin.name, foot.name], [thigh.getWorldPosition(new THREE.Vector3()), shin.getWorldPosition(new THREE.Vector3()), foot.getWorldPosition(new THREE.Vector3())], [.105, .083, .062], side < 0 ? materials.coatDark : materials.lining);
    part(shin, new THREE.CylinderGeometry(.078, .072, .16, 10), side < 0 ? materials.bone : materials.leather, [0, -.30, 0], [0, 0, side * .03]);
    for (const offset of [-.34, -.29]) part(shin, new THREE.TorusGeometry(.076, .007, 5, 14), side < 0 ? materials.leather : materials.bone, [0, offset, 0], [Math.PI / 2, 0, 0], [1, 1, .9]);
    part(foot, sphere(), materials.leather, [0, -.03, .075], [0, 0, 0], side < 0 ? [.09, .065, .17] : [.10, .07, .18]);
    if (side > 0) tube(foot, [V(0, -.025, .13), V(0, -.02, .23), V(0, .035, .27)], [.045, .032, .006], materials.leather, 10, 8);
    else part(foot, rounded(.19, .025, .32, .01), materials.iron, [0, -.068, .075]);
  }

  part(CoatTailL, plateGeometry([[-.12, .02], [.09, .01], [.12, -.40], [.03, -.34], [-.02, -.49], [-.08, -.37], [-.15, -.44]], .016), materials.coat, [0, 0, 0], [.10, -.08, -.04]);
  part(CoatTailL, plateGeometry([[-.09, -.01], [.06, -.01], [.08, -.34], [.01, -.30], [-.02, -.42], [-.06, -.33], [-.11, -.38]], .007), materials.lining, [0, 0, .017], [.10, -.08, -.04]);
  part(CoatTailR, plateGeometry([[-.09, .02], [.12, .01], [.16, -.36], [.08, -.31], [.04, -.46], [-.03, -.34], [-.11, -.42]], .016), materials.coat, [0, 0, 0], [.12, .08, .05]);
  part(CoatTailR, plateGeometry([[-.055, -.02], [.085, -.02], [.11, -.31], [.055, -.27], [.02, -.39], [-.02, -.30], [-.07, -.36]], .007), materials.lining, [0, 0, .017], [.12, .08, .05]);
  part(CoatTailL, plateGeometry([[-.07, -.15], [-.01, -.13], [.015, -.23], [-.055, -.25]], .006), materials.patch, [0, 0, .026], [.10, -.08, -.04]);
  part(CoatTailR, plateGeometry([[.02, -.08], [.09, -.07], [.11, -.17], [.035, -.19]], .006), materials.patch, [0, 0, .026], [.12, .08, .05]);

  let haloPrevious = null;
  for (let index = 0; index <= 11; index++) {
    const angle = .24 + (TAU - .48) * index / 11;
    const radius = .31 + Math.sin(index * 2.3) * .018;
    const point = V(Math.sin(angle) * radius, Math.cos(angle) * radius, 0);
    if (haloPrevious) {
      const mesh = part(HaloPivot, new THREE.CylinderGeometry(index % 4 === 0 ? .022 : .014, index % 4 === 0 ? .022 : .014, point.distanceTo(haloPrevious), 7), index % 3 === 0 ? materials.iron : materials.brass, haloPrevious.clone().add(point).multiplyScalar(.5).toArray());
      mesh.quaternion.setFromUnitVectors(UP, point.clone().sub(haloPrevious).normalize());
    }
    if (index % 3 === 0) part(HaloPivot, new THREE.ConeGeometry(.028, .10, 5), materials.brass, point.clone().multiplyScalar(1.13).toArray(), [0, 0, -angle]);
    haloPrevious = point;
  }
  for (const [angle, length] of [[.7, .16], [2.6, .12], [4.5, .18]]) {
    const anchor = V(Math.sin(angle) * .30, Math.cos(angle) * .30, 0);
    tube(HaloPivot, [anchor, anchor.clone().add(V(0, -.04, .01)), anchor.clone().add(V(.015, -length, .015))], [.005, .004, .003], materials.iron, 6, 5);
    part(HaloPivot, plateGeometry([[-.035, 0], [.035, 0], [.028, -.09], [-.025, -.075]], .006), indexTagMaterial(angle, materials), anchor.clone().add(V(.015, -length, .015)).toArray(), [0, 0, .08 * Math.sin(angle)]);
  }

  root.updateMatrixWorld(true);
  for (const entry of entries) {
    let geometry = entry.geometry ?? entry.mesh.geometry.clone();
    for (const attribute of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv', 'chainWeights'].includes(attribute)) geometry.deleteAttribute(attribute);
    if (!geometry.attributes.uv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2));
    if (!entry.chain) geometry.applyMatrix4(entry.mesh.matrixWorld);
    const indexed = mergeVertices(geometry, 1e-5); geometry.dispose(); entry.geometry = indexed; entry.mesh?.removeFromParent();
  }
  const built = buildSkinnedMeshes(root, bones, entries);
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root, true);
  const restPose = new Map(bones.map((bone) => [bone.name, { position: bone.position.clone(), quaternion: bone.quaternion.clone(), scale: bone.scale.clone() }]));
  const clips = createClips({ root, boneMap, restPose, restHaloQuaternion, restLeft, restRight });
  return {
    root, skeleton: built.skeleton, bones, clips, materials: Object.values(materials), restPose,
    stats: { meshes: built.meshes, materials: Object.keys(materials).length, bones: bones.length, triangles: built.triangles, vertices: built.vertices, height: bounds.max.y - bounds.min.y, width: bounds.max.x - bounds.min.x, depth: bounds.max.z - bounds.min.z, footY: bounds.min.y, clips: clips.map((clip) => ({ name: clip.name, duration: clip.duration, tracks: clip.tracks.length })) },
  };
}

function indexTagMaterial(angle, materials) { return Math.sin(angle) > 0 ? materials.lining : materials.bone; }

function createClips(context) {
  const { root, boneMap, restPose, restHaloQuaternion, restLeft, restRight } = context;
  const clips = [];
  const armTracks = (keys) => {
    const pose = (side, key, index) => {
      if (index === 0 || index === keys.length - 1) return { upper: restPose.get(`UpperArm${side}`).quaternion.clone(), forearm: restPose.get(`Forearm${side}`).quaternion.clone(), hand: restPose.get(`Hand${side}`).quaternion.clone(), target: key[side === 'L' ? 'left' : 'right'].clone() };
      return solveArm(boneMap.get(`UpperArm${side}`), boneMap.get(`Forearm${side}`), boneMap.get(`Hand${side}`), key[side === 'L' ? 'left' : 'right'], V(side === 'L' ? -.8 : .8, -.3, .5), restPose);
    };
    const times = keys.map((key) => key.time);
    for (let index = 0; index < keys.length; index++) { keys[index].left = pose('L', keys[index], index).target; keys[index].right = pose('R', keys[index], index).target; }
    return [
      quaternionTrack('UpperArmL', times, keys.map((key, index) => pose('L', key, index).upper)), quaternionTrack('ForearmL', times, keys.map((key, index) => pose('L', key, index).forearm)), quaternionTrack('HandL', times, keys.map((key, index) => pose('L', key, index).hand)),
      quaternionTrack('UpperArmR', times, keys.map((key, index) => pose('R', key, index).upper)), quaternionTrack('ForearmR', times, keys.map((key, index) => pose('R', key, index).forearm)), quaternionTrack('HandR', times, keys.map((key, index) => pose('R', key, index).hand)),
    ];
  };
  const halo = (times, speed = 1, scales = null) => [
    quaternionTrack('HaloPivot', times, times.map((time) => restHaloQuaternion.clone().multiply(q([0, time * speed, 0])))),
    ...(scales ? [scaleTrack('HaloPivot', times, scales)] : []),
  ];
  const idleTimes = [0, 1, 2, 3, 4];
  const idleKeys = idleTimes.map((time, index) => ({ time, left: restLeft.clone().add(V(0, index === 0 || index === 4 ? 0 : Math.sin(index / 4 * TAU) * .01, 0)), right: restRight.clone().add(V(0, index === 0 || index === 4 ? 0 : Math.sin(index / 4 * TAU) * .012, 0)) }));
  clips.push(new THREE.AnimationClip('idle', 4, [
    ...armTracks(idleKeys), ...halo(idleTimes, .8),
    vectorTrack('Spine', idleTimes, idleTimes.map((time, index) => V(0, restPose.get('Spine').position.y + (index === 0 || index === 4 ? 0 : Math.sin(index / 4 * TAU) * .009), 0))),
    quaternionTrack('Head', idleTimes, idleTimes.map((time, index) => index === 0 || index === 4 ? restPose.get('Head').quaternion.clone() : q([-.08 + Math.sin(index * 1.7) * .025, Math.sin(index / 4 * TAU) * .09, -.055 + Math.sin(index) * .015]))),
    quaternionTrack('CoatTailL', idleTimes, idleTimes.map((time, index) => q([Math.sin(index / 4 * TAU * 2) * .035, 0, Math.sin(index / 4 * TAU) * .025]))),
    quaternionTrack('CoatTailR', idleTimes, idleTimes.map((time, index) => q([Math.cos(index / 4 * TAU * 2) * .03, 0, Math.cos(index / 4 * TAU) * .02]))),
  ]));

  const walkTimes = Array.from({ length: 9 }, (_, index) => index / 8), stride = walkTimes.map((time) => Math.sin(time * TAU));
  const walkKeys = walkTimes.map((time, index) => ({ time, left: restLeft.clone().add(V(stride[index] * .06, Math.abs(Math.cos(time * TAU)) * .02, -stride[index] * .05)), right: restRight.clone().add(V(-stride[index] * .08, Math.abs(Math.sin(time * TAU)) * .025, stride[index] * .07)) }));
  clips.push(new THREE.AnimationClip('walk', 1, [
    ...armTracks(walkKeys), ...halo(walkTimes, 1.6),
    quaternionTrack('ThighL', walkTimes, stride.map((value) => q([value * .30, 0, -.03]))), quaternionTrack('ThighR', walkTimes, stride.map((value) => q([-value * .40, 0, .03]))),
    quaternionTrack('ShinL', walkTimes, stride.map((value) => q([Math.max(0, -value) * .40, 0, 0]))), quaternionTrack('ShinR', walkTimes, stride.map((value) => q([Math.max(0, value) * .55, 0, 0]))),
    quaternionTrack('FootL', walkTimes, stride.map((value) => q([-value * .12, 0, 0]))), quaternionTrack('FootR', walkTimes, stride.map((value) => q([value * .16, 0, 0]))),
    vectorTrack('Pelvis', walkTimes, walkTimes.map((time) => V(0, restPose.get('Pelvis').position.y + Math.abs(Math.sin(time * TAU)) * .018, 0))),
    quaternionTrack('Spine', walkTimes, stride.map((value) => q([.11, value * .04, value * .025]))),
    quaternionTrack('CoatTailL', walkTimes, walkTimes.map((time) => q([.05 + Math.sin(time * TAU) * .08, 0, Math.sin(time * TAU) * .05]))),
    quaternionTrack('CoatTailR', walkTimes, walkTimes.map((time) => q([.05 - Math.sin(time * TAU) * .08, 0, -Math.sin(time * TAU) * .05]))),
  ]));

  const swingTimes = [0, .35, .70, 1.05, 1.40, 1.80, 2.20];
  const swingKeys = [
    { time: 0, left: restLeft.clone(), right: restRight.clone() },
    { time: .35, left: V(-.18, 1.10, .24), right: V(.40, 1.02, -.02) },
    { time: .70, left: V(-.22, 1.18, .20), right: V(.48, 1.28, -.04) },
    { time: 1.05, left: V(-.28, 1.20, .30), right: V(.43, 1.18, .42) },
    { time: 1.40, left: V(-.32, 1.12, .38), right: V(.34, 1.06, .72) },
    { time: 1.80, left: V(-.22, 1.08, .34), right: V(.38, .92, .50) },
    { time: 2.20, left: restLeft.clone(), right: restRight.clone() },
  ];
  clips.push(new THREE.AnimationClip('swing', 2.2, [
    ...armTracks(swingKeys), ...halo(swingTimes, 1.4, [1, 1, 1.05, 1.2, 1.28, 1.1, 1]),
    quaternionTrack('Spine', swingTimes, swingKeys.map((key, index) => q(index < 3 ? [.16, -.10, -.03] : index < 5 ? [.24, .12, .03] : [.11, 0, 0]))),
    quaternionTrack('Chest', swingTimes, swingKeys.map((key, index) => q(index < 3 ? [.10, -.08, 0] : index < 5 ? [.14, .10, 0] : [.08, 0, 0]))),
    quaternionTrack('Head', swingTimes, swingKeys.map((key, index) => q(index < 3 ? [-.20, -.18, -.08] : index < 5 ? [.02, .15, .04] : [-.08, 0, -.055]))),
    quaternionTrack('CollarL', swingTimes, swingKeys.map((key, index) => q([-.08 - (index >= 3 && index <= 5 ? .12 : 0), -.25, -.22]))),
    quaternionTrack('CollarR', swingTimes, swingKeys.map((key, index) => q([-.08 - (index >= 3 && index <= 5 ? .12 : 0), .25, .22]))),
    quaternionTrack('CoatTailL', swingTimes, swingKeys.map((key, index) => q([-.08 + index * .02, 0, Math.sin(index) * .05]))),
    quaternionTrack('CoatTailR', swingTimes, swingKeys.map((key, index) => q([-.08 + index * .02, 0, -Math.sin(index) * .05]))),
  ]));

  const castTimes = [0, .45, 1.0, 1.55, 2.1, 2.7];
  const castKeys = [
    { time: 0, left: restLeft.clone(), right: restRight.clone() },
    { time: .45, left: V(-.52, 1.22, .20), right: V(.50, 1.04, .18) },
    { time: 1.0, left: V(-.68, 1.42, .25), right: V(.66, 1.30, .22) },
    { time: 1.55, left: V(-.70, 1.46, .28), right: V(.68, 1.34, .24) },
    { time: 2.1, left: V(-.54, 1.26, .22), right: V(.52, 1.08, .20) },
    { time: 2.7, left: restLeft.clone(), right: restRight.clone() },
  ];
  clips.push(new THREE.AnimationClip('cast', 2.7, [
    ...armTracks(castKeys), ...halo(castTimes, 3.2, [1, 1.25, 1.55, 1.7, 1.25, 1]),
    quaternionTrack('Spine', castTimes, castKeys.map((key, index) => q(index > 0 && index < 5 ? [.02, 0, 0] : [.11, 0, 0]))),
    quaternionTrack('Head', castTimes, castKeys.map((key, index) => q(index > 0 && index < 5 ? [-.28, 0, -.02] : [-.08, 0, -.055]))),
    quaternionTrack('CoatTailL', castTimes, castKeys.map((key, index) => q([Math.sin(index) * .10, 0, -.08]))),
    quaternionTrack('CoatTailR', castTimes, castKeys.map((key, index) => q([Math.cos(index) * .10, 0, .08]))),
  ]));

  const flinchTimes = [0, .12, .30, .75];
  const flinchKeys = [{ time: 0, left: restLeft.clone(), right: restRight.clone() }, { time: .12, left: restLeft.clone().add(V(-.08, -.04, -.08)), right: restRight.clone().add(V(.10, -.02, -.10)) }, { time: .30, left: restLeft.clone().add(V(-.03, -.01, -.03)), right: restRight.clone().add(V(.04, -.01, -.04)) }, { time: .75, left: restLeft.clone(), right: restRight.clone() }];
  clips.push(new THREE.AnimationClip('flinch', .75, [
    ...armTracks(flinchKeys), ...halo(flinchTimes, 2.4),
    quaternionTrack('Head', flinchTimes, [restPose.get('Head').quaternion.clone(), q([.18, -.25, -.16]), q([-.02, .08, .04]), restPose.get('Head').quaternion.clone()]),
    vectorTrack('Pelvis', flinchTimes, [V(0, restPose.get('Pelvis').position.y, 0), V(0, restPose.get('Pelvis').position.y - .05, -.03), V(0, restPose.get('Pelvis').position.y - .015, -.01), V(0, restPose.get('Pelvis').position.y, 0)]),
    quaternionTrack('CoatTailL', flinchTimes, [q([0, 0, 0]), q([-.20, 0, -.10]), q([.05, 0, .03]), q([0, 0, 0])]),
  ]));

  const deathTimes = [0, .0875, .25, .475, .725, .975, 1.25], progress = deathTimes.map((time) => time / 1.25);
  const dead = new THREE.AnimationClip('dead', 1.25, [
    vectorTrack('Root', deathTimes, progress.map((value) => V(0, restPose.get('Root').position.y + .36 * ease(value), 0))),
    quaternionTrack('Root', deathTimes, progress.map((value) => q([0, 0, -1.48 * ease(value)]))),
    quaternionTrack('Head', deathTimes, progress.map((value) => q([-.08 - .12 * Math.sin(value * Math.PI), 0, -.055]))),
    quaternionTrack('CoatTailL', deathTimes, progress.map((value) => q([.18 * Math.sin(value * Math.PI), 0, -.08]))),
    quaternionTrack('CoatTailR', deathTimes, progress.map((value) => q([.18 * Math.sin(value * Math.PI), 0, .08]))),
    quaternionTrack('HaloPivot', deathTimes, progress.map((value) => restHaloQuaternion.clone().multiply(q([0, 2.4 + value * .8, 0])))),
  ]);
  clips.push(dead); const revive = reverseClip(dead); revive.name = 'reviveRise'; clips.push(revive);

  const victoryTimes = [0, .45, 1.0, 1.65, 2.15, 2.8];
  const victoryKeys = [
    { time: 0, left: restLeft.clone(), right: restRight.clone() },
    { time: .45, left: V(-.25, 1.14, .26), right: V(.38, 1.34, .18) },
    { time: 1.0, left: V(-.34, 1.24, .22), right: V(.42, 1.78, .12) },
    { time: 1.65, left: V(-.36, 1.28, .24), right: V(.44, 1.86, .10) },
    { time: 2.15, left: V(-.28, 1.16, .25), right: V(.40, 1.55, .16) },
    { time: 2.8, left: restLeft.clone(), right: restRight.clone() },
  ];
  clips.push(new THREE.AnimationClip('victory', 2.8, [
    ...armTracks(victoryKeys), ...halo(victoryTimes, 1.2),
    quaternionTrack('Spine', victoryTimes, victoryKeys.map((key, index) => q(index > 0 && index < 5 ? [.02, 0, 0] : [.11, 0, 0]))),
    quaternionTrack('Head', victoryTimes, victoryKeys.map((key, index) => q(index > 0 && index < 5 ? [-.25, -.08, -.02] : [-.08, 0, -.055]))),
    quaternionTrack('CoatTailL', victoryTimes, victoryKeys.map((key, index) => q([Math.sin(index) * .08, 0, -.04]))),
    quaternionTrack('CoatTailR', victoryTimes, victoryKeys.map((key, index) => q([Math.cos(index) * .08, 0, .04]))),
  ]));
  return clips;
}
