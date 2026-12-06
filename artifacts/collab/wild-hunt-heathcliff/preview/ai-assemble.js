import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Assemble the two AI-generated high-detail meshes (foot + mounted) into a single
// node hierarchy with node-level animation clips. AI meshes are static single
// meshes, so animation is driven at the transform level: state switching between
// foot/mounted forms plus root translation for the mounted charge. This preserves
// the full 400k-face PBR detail the user asked for.

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export async function createAiWildHunt() {
  const loader = new GLTFLoader();
  const [footGlb, mountedGlb] = await Promise.all([
    loader.loadAsync('/ai-foot-compressed.glb'),
    loader.loadAsync('/ai-mounted-compressed.glb'),
  ]);

  const root = new THREE.Group();
  root.name = 'WildHuntHeathcliff';

  const chargeOffset = new THREE.Group();
  chargeOffset.name = 'ChargeOffset';
  root.add(chargeOffset);

  // --- foot form (upright, facing +Z) ---
  const foot = new THREE.Group();
  foot.name = 'FootForm';
  const footScene = footGlb.scene;
  // normalize: floor at y=0, height ~1.85 m, centered on x/z
  const footBox = new THREE.Box3().setFromObject(footScene);
  const footSize = footBox.getSize(new THREE.Vector3());
  const footScale = 1.85 / footSize.y;
  footScene.scale.setScalar(footScale);
  footScene.position.set(-footBox.getCenter(new THREE.Vector3()).x * footScale, -footBox.min.y * footScale, -footBox.getCenter(new THREE.Vector3()).z * footScale);
  foot.add(footScene);
  chargeOffset.add(foot);

  // --- mounted form (charging pose facing -X; rotate +90° about Y to face +Z) ---
  const mounted = new THREE.Group();
  mounted.name = 'MountedForm';
  const mountedScene = mountedGlb.scene;
  const mountedBox = new THREE.Box3().setFromObject(mountedScene);
  const mountedSize = mountedBox.getSize(new THREE.Vector3());
  const mountedScale = 2.1 / Math.max(mountedSize.x, mountedSize.y);
  // rotation pivot: rotate content so it faces +Z
  mountedScene.rotation.y = Math.PI / 2;
  mountedScene.updateMatrixWorld(true);
  const rotatedBox = new THREE.Box3().setFromObject(mountedScene);
  const rotatedCenter = rotatedBox.getCenter(new THREE.Vector3());
  mountedScene.scale.setScalar(mountedScale);
  mountedScene.position.set(-rotatedCenter.x * mountedScale, -rotatedBox.min.y * mountedScale, -rotatedCenter.z * mountedScale);
  mounted.add(mountedScene);
  chargeOffset.add(mounted);

  // start in foot state: both visible, mounted collapsed to near-zero scale.
  // Animation clips control visible form via scale tracks (glTF has no visible track).
  mounted.scale.set(0.001, 0.001, 0.001);

  // materials keep original PBR maps
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
    }
  });

  const tracksFor = (target, prop, times, values) => new THREE.VectorKeyframeTrack(`${target.name}.${prop}`, times, values.flatMap((v) => v.toArray ? v.toArray() : v));
  const clip = (name, duration, tracks) => new THREE.AnimationClip(name, duration, tracks);

  const clips = [
    clip('idle', 3.2, [
      tracksFor(foot, 'scale', [0, 3.2], [V(1, 1, 1), V(1, 1, 1)]),
      tracksFor(mounted, 'scale', [0, 3.2], [V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001)]),
      tracksFor(foot, 'position', [0, 0.8, 1.6, 2.4, 3.2], [V(0, 0, 0), V(0, 0.018, 0), V(0, 0, 0), V(0, 0.012, 0), V(0, 0, 0)]),
      tracksFor(foot, 'rotation', [0, 0.8, 1.6, 2.4, 3.2], [V(0, 0, 0), V(0, 0.012, 0), V(0, 0, 0), V(0, -0.01, 0), V(0, 0, 0)]),
    ]),
    clip('walk', 1.4, [
      tracksFor(foot, 'scale', [0, 1.4], [V(1, 1, 1), V(1, 1, 1)]),
      tracksFor(mounted, 'scale', [0, 1.4], [V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001)]),
      tracksFor(foot, 'position', [0, 0.35, 0.7, 1.05, 1.4], [V(0, 0, 0), V(0, 0.05, 0), V(0, 0, 0), V(0, 0.05, 0), V(0, 0, 0)]),
      tracksFor(foot, 'rotation', [0, 0.35, 0.7, 1.05, 1.4], [V(0, 0, 0), V(0, 0.04, 0), V(0, 0, 0), V(0, -0.04, 0), V(0, 0, 0)]),
    ]),
    clip('mount', 1.7, [
      // foot form rises and turns, then swaps to mounted form on saddle
      tracksFor(foot, 'position', [0, 0.5, 1.0, 1.7], [V(0, 0, 0), V(0, 0.55, 0), V(0, 0.9, -0.35), V(0, 1.1, -0.7)]),
      tracksFor(foot, 'scale', [0, 0.9, 1.0, 1.7], [V(1, 1, 1), V(1, 1, 1), V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001)]),
      tracksFor(mounted, 'scale', [0, 0.9, 1.0, 1.7], [V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001), V(1, 1, 1), V(1, 1, 1)]),
      tracksFor(mounted, 'position', [0, 1.0, 1.7], [V(0, 0.45, 0), V(0, 0.18, 0), V(0, 0, 0)]),
    ]),
    clip('dismount', 1.6, [
      tracksFor(mounted, 'scale', [0, 0.7, 0.8, 1.6], [V(1, 1, 1), V(1, 1, 1), V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001)]),
      tracksFor(mounted, 'position', [0, 0.7, 1.6], [V(0, 0, 0), V(0, 0.2, 0), V(0, 0.45, 0)]),
      tracksFor(foot, 'scale', [0, 0.7, 0.8, 1.6], [V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001), V(1, 1, 1), V(1, 1, 1)]),
      tracksFor(foot, 'position', [0, 0.8, 1.6], [V(0, 1.1, -0.7), V(0, 0.45, -0.25), V(0, 0, 0)]),
    ]),
    clip('mountedAttack', 1.5, [
      tracksFor(mounted, 'scale', [0, 1.5], [V(1, 1, 1), V(1, 1, 1)]),
      tracksFor(foot, 'scale', [0, 1.5], [V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001)]),
      tracksFor(chargeOffset, 'position', [0, 0.2, 0.6, 1.0, 1.3, 1.5], [V(0, 0, 0), V(0, 0, 0.18), V(0, 0.04, 0.72), V(0, 0.05, 1.52), V(0, 0.03, 2.32), V(0, 0, 2.55)]),
      tracksFor(mounted, 'rotation', [0, 0.2, 0.6, 1.0, 1.5], [V(0, 0, 0), V(-0.03, 0, 0), V(0.05, 0, 0), V(0.02, 0, 0), V(0, 0, 0)]),
    ]),
    clip('attackSwing', 1.0, [
      tracksFor(mounted, 'scale', [0, 1.0], [V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001)]),
      tracksFor(foot, 'rotation', [0, 0.25, 0.5, 0.8, 1.0], [V(0, 0, 0), V(0, -0.12, 0), V(0.05, 0.1, 0), V(-0.04, 0, 0), V(0, 0, 0)]),
      tracksFor(foot, 'scale', [0, 1.0], [V(1, 1, 1), V(1, 1, 1)]),
    ]),
    clip('flinch', 0.7, [
      tracksFor(mounted, 'scale', [0, 0.7], [V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001)]),
      tracksFor(foot, 'position', [0, 0.15, 0.4, 0.7], [V(0, 0, 0), V(0, 0.02, -0.12), V(0, 0, -0.06), V(0, 0, 0)]),
      tracksFor(foot, 'scale', [0, 0.7], [V(1, 1, 1), V(1, 1, 1)]),
    ]),
    clip('dead', 1.6, [
      tracksFor(mounted, 'scale', [0, 1.6], [V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001)]),
      tracksFor(foot, 'rotation', [0, 0.5, 1.6], [V(0, 0, 0), V(0.5, 0.2, 0.1), V(1.35, 0.25, 0.1)]),
      tracksFor(foot, 'position', [0, 0.5, 1.6], [V(0, 0, 0), V(0, 0.05, 0), V(0, 0.32, 0)]),
      tracksFor(foot, 'scale', [0, 1.6], [V(1, 1, 1), V(1, 1, 1)]),
    ]),
    clip('reviveRise', 1.6, [
      tracksFor(mounted, 'scale', [0, 1.6], [V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001)]),
      tracksFor(foot, 'rotation', [0, 0.8, 1.6], [V(1.35, 0.25, 0.1), V(0.4, 0.1, 0.05), V(0, 0, 0)]),
      tracksFor(foot, 'position', [0, 0.8, 1.6], [V(0, 0.32, 0), V(0, 0.1, 0), V(0, 0, 0)]),
      tracksFor(foot, 'scale', [0, 1.6], [V(1, 1, 1), V(1, 1, 1)]),
    ]),
    clip('cheer', 1.4, [
      tracksFor(mounted, 'scale', [0, 1.4], [V(0.001, 0.001, 0.001), V(0.001, 0.001, 0.001)]),
      tracksFor(foot, 'position', [0, 0.4, 0.9, 1.4], [V(0, 0, 0), V(0, 0.18, 0), V(0, 0.12, 0), V(0, 0, 0)]),
      tracksFor(foot, 'scale', [0, 1.4], [V(1, 1, 1), V(1, 1, 1)]),
    ]),
  ];

  // Expose references for validation/evidence
  const restPose = new Map();
  for (const node of [foot, mounted, chargeOffset]) {
    restPose.set(node.name, { position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone(), visible: node.visible });
  }

  const stats = { triangles: 0, vertices: 0, meshes: 0, materials: new Set(), height: 1.85 };
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    stats.meshes += 1;
    const geo = obj.geometry;
    stats.triangles += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    stats.vertices += geo.attributes.position.count;
    for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) stats.materials.add(m);
  });
  stats.materials = stats.materials.size;

  return { root, clips, foot, mounted, chargeOffset, restPose, stats, models: { footGlb, mountedGlb } };
}
