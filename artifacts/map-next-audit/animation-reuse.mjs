import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const out = 'artifacts/map-next-audit';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 760 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', error => errors.push(String(error)));
await page.goto('http://127.0.0.1:5189/', { waitUntil: 'domcontentloaded' });

const result = await page.evaluate(async () => {
  const THREE = await import('/node_modules/three/build/three.module.js');
  const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
  const { retargetClip } = await import('/node_modules/three/examples/jsm/utils/SkeletonUtils.js');
  const loader = new GLTFLoader();
  const bagun = await loader.loadAsync('/artifacts/collab/bagun/model/bagun.glb');
  const ivan = await loader.loadAsync('/artifacts/collab/ivan-girl/model/ivan-girl.glb');

  const info = gltf => {
    const bones = [];
    let mesh = null;
    gltf.scene.traverse(object => {
      if (object.isBone) bones.push(object);
      if (!mesh && object.isSkinnedMesh) mesh = object;
    });
    return { bones, mesh, skeleton: mesh?.skeleton };
  };
  const bagunInfo = info(bagun);
  const ivanInfo = info(ivan);
  const shared = bagunInfo.bones.filter(bone => ivanInfo.bones.some(other => other.name === bone.name)).map(bone => bone.name);
  const depth = bone => {
    let value = 0;
    for (let current = bone.parent; current; current = current.parent) value++;
    return value;
  };
  const sharedParentFirst = [...shared].sort((a, b) => {
    const aBone = bagunInfo.bones.find(bone => bone.name === a);
    const bBone = bagunInfo.bones.find(bone => bone.name === b);
    return depth(aBone) - depth(bBone);
  });
  const captureRest = (gltf, skeleton) => {
    gltf.scene.updateMatrixWorld(true);
    return new Map(skeleton.bones.map(bone => [bone.name, {
      position: bone.position.clone(),
      quaternion: bone.quaternion.clone(),
      scale: bone.scale.clone(),
      worldQuaternion: bone.getWorldQuaternion(new THREE.Quaternion()),
      worldPosition: bone.getWorldPosition(new THREE.Vector3()),
    }]));
  };
  const reset = (skeleton, saved) => {
    for (const bone of skeleton.bones) {
      const pose = saved.get(bone.name);
      bone.position.copy(pose.position);
      bone.quaternion.copy(pose.quaternion);
      bone.scale.copy(pose.scale);
    }
  };
  const standardDiagnostic = (source, target, sourceInfo, targetInfo) => {
    const sourceProxy = new THREE.Group();
    sourceProxy.add(source.scene);
    sourceProxy.skeleton = sourceInfo.skeleton;
    const targetProxy = new THREE.Group();
    targetProxy.add(target.scene);
    targetProxy.skeleton = targetInfo.skeleton;
    const clip = source.animations.find(animation => animation.name === 'walk');
    const converted = retargetClip(targetProxy, sourceProxy, clip, { hip: 'Pelvis', names: {} });
    const mixer = new THREE.AnimationMixer(targetProxy);
    const action = mixer.clipAction(converted);
    const bone = targetInfo.skeleton.bones.find(item => item.name === 'ThighL');
    const samples = [];
    for (const ratio of [0, .25, .5, .75]) {
      action.reset().play();
      action.time = ratio * converted.duration;
      mixer.update(0);
      samples.push(bone.quaternion.toArray());
    }
    sourceProxy.remove(source.scene);
    targetProxy.remove(target.scene);
    mixer.stopAllAction();
    return {
      trackCount: converted.tracks.length,
      thighSamples: samples,
      thighSampleTravel: Math.max(...samples.flatMap(sample => sample.map((value, index) => Math.abs(value - samples[0][index])))),
    };
  };
  const utilityDiagnostics = {
    bagunToIvan: standardDiagnostic(bagun, ivan, bagunInfo, ivanInfo),
    ivanToBagun: standardDiagnostic(ivan, bagun, ivanInfo, bagunInfo),
  };

  const results = [];
  const shots = {};
  const cases = [
    ['bagun-walk-to-ivan', bagun, ivan, bagunInfo, ivanInfo],
    ['ivan-walk-to-bagun', ivan, bagun, ivanInfo, bagunInfo],
  ];

  for (const [label, source, target, sourceInfo, targetInfo] of cases) {
    const clip = source.animations.find(animation => animation.name === 'walk');
    const sourceMixer = new THREE.AnimationMixer(source.scene);
    const sourceAction = sourceMixer.clipAction(clip);
    const sourceRest = captureRest(source, sourceInfo.skeleton);
    const targetRest = captureRest(target, targetInfo.skeleton);
    const sourceHeight = new THREE.Box3().setFromObject(source.scene).getSize(new THREE.Vector3()).y;
    const targetHeight = new THREE.Box3().setFromObject(target.scene).getSize(new THREE.Vector3()).y;
    let maxPosition = 0;
    let maxQuaternion = 0;
    let maxScale = 0;
    let maxSourceMotion = 0;
    let maxTargetMotion = 0;
    let nonFinite = 0;
    const samples = [];

    for (const ratio of [0, .125, .25, .375, .5, .625, .75, .875]) {
      sourceMixer.stopAllAction();
      reset(sourceInfo.skeleton, sourceRest);
      sourceAction.reset().play();
      sourceAction.time = ratio * clip.duration;
      sourceMixer.update(0);
      source.scene.updateMatrixWorld(true);
      reset(targetInfo.skeleton, targetRest);
      target.scene.updateMatrixWorld(true);

      for (const name of sharedParentFirst) {
        const sourceBone = sourceInfo.skeleton.bones.find(bone => bone.name === name);
        const targetBone = targetInfo.skeleton.bones.find(bone => bone.name === name);
        const sourcePose = sourceRest.get(name);
        const targetPose = targetRest.get(name);
        const sourceWorldQuaternion = sourceBone.getWorldQuaternion(new THREE.Quaternion());
        const sourceMotionQuaternion = sourcePose.worldQuaternion.clone().invert().multiply(sourceWorldQuaternion);
        const desiredWorldQuaternion = targetPose.worldQuaternion.clone().multiply(sourceMotionQuaternion);
        const parentWorldQuaternion = targetBone.parent
          ? targetBone.parent.getWorldQuaternion(new THREE.Quaternion())
          : new THREE.Quaternion();
        targetBone.quaternion.copy(parentWorldQuaternion.invert().multiply(desiredWorldQuaternion)).normalize();
        if (name === 'Pelvis') {
          const sourceMotionPosition = sourceBone.getWorldPosition(new THREE.Vector3()).sub(sourcePose.worldPosition);
          const desiredWorldPosition = targetPose.worldPosition.clone().add(sourceMotionPosition.multiplyScalar(targetHeight / sourceHeight));
          if (targetBone.parent) {
            targetBone.parent.updateWorldMatrix(true, false);
            targetBone.position.copy(desiredWorldPosition.applyMatrix4(targetBone.parent.matrixWorld.clone().invert()));
          } else {
            targetBone.position.copy(desiredWorldPosition);
          }
        }
        targetBone.updateWorldMatrix(true, true);
      }
      target.scene.updateMatrixWorld(true);

      let frameMaxPosition = 0;
      let frameMaxQuaternion = 0;
      let frameMaxScale = 0;
      let frameMaxSourceMotion = 0;
      let frameMaxTargetMotion = 0;
      let movedBones = 0;
      for (const name of shared) {
        const sourceBone = sourceInfo.skeleton.bones.find(bone => bone.name === name);
        const targetBone = targetInfo.skeleton.bones.find(bone => bone.name === name);
        const sourcePose = sourceRest.get(name);
        const targetPose = targetRest.get(name);
        const sourceMotionQuaternion = sourcePose.worldQuaternion.clone().invert().multiply(sourceBone.getWorldQuaternion(new THREE.Quaternion()));
        const targetMotionQuaternion = targetPose.worldQuaternion.clone().invert().multiply(targetBone.getWorldQuaternion(new THREE.Quaternion()));
        const sourceMotionPosition = sourceBone.getWorldPosition(new THREE.Vector3()).sub(sourcePose.worldPosition).divideScalar(sourceHeight);
        const targetMotionPosition = targetBone.getWorldPosition(new THREE.Vector3()).sub(targetPose.worldPosition).divideScalar(targetHeight);
        const positionError = sourceMotionPosition.distanceTo(targetMotionPosition);
        const quaternionError = sourceMotionQuaternion.angleTo(targetMotionQuaternion);
        const scaleError = Math.max(...['x', 'y', 'z'].map(axis => Math.abs(sourceBone.scale[axis] - targetBone.scale[axis])));
        const values = [positionError, quaternionError, scaleError, ...sourceMotionPosition.toArray(), ...targetMotionPosition.toArray()];
        if (!values.every(Number.isFinite)) nonFinite++;
        frameMaxPosition = Math.max(frameMaxPosition, positionError);
        frameMaxQuaternion = Math.max(frameMaxQuaternion, quaternionError);
        frameMaxScale = Math.max(frameMaxScale, scaleError);
        frameMaxSourceMotion = Math.max(frameMaxSourceMotion, sourceMotionQuaternion.angleTo(new THREE.Quaternion()), sourceMotionPosition.length());
        frameMaxTargetMotion = Math.max(frameMaxTargetMotion, targetMotionQuaternion.angleTo(new THREE.Quaternion()), targetMotionPosition.length());
        if (sourceMotionQuaternion.angleTo(new THREE.Quaternion()) > 1e-5 || targetMotionQuaternion.angleTo(new THREE.Quaternion()) > 1e-5) movedBones++;
      }
      maxPosition = Math.max(maxPosition, frameMaxPosition);
      maxQuaternion = Math.max(maxQuaternion, frameMaxQuaternion);
      maxScale = Math.max(maxScale, frameMaxScale);
      maxSourceMotion = Math.max(maxSourceMotion, frameMaxSourceMotion);
      maxTargetMotion = Math.max(maxTargetMotion, frameMaxTargetMotion);
      samples.push({
        ratio,
        maxPositionNormalizedByHeight: frameMaxPosition,
        maxWorldMotionQuaternionErrorRadians: frameMaxQuaternion,
        maxScale: frameMaxScale,
        sourceMotion: frameMaxSourceMotion,
        targetMotion: frameMaxTargetMotion,
        movedBones,
      });

      if (label === 'bagun-walk-to-ivan' && [0, .25, .5, .75].includes(ratio)) {
        const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
        renderer.setSize(480, 600);
        renderer.setPixelRatio(1);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x111827);
        scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x1f2937, 2.2));
        const key = new THREE.DirectionalLight(0xffe0b0, 3.2);
        key.position.set(3, 6, 4);
        scene.add(key);
        const rim = new THREE.DirectionalLight(0x7dd3fc, 2);
        rim.position.set(-3, 3, -4);
        scene.add(rim);
        const stage = new THREE.Group();
        stage.add(target.scene);
        scene.add(stage);
        const box = new THREE.Box3().setFromObject(stage);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        stage.position.sub(center);
        stage.position.y += size.y / 2;
        const camera = new THREE.PerspectiveCamera(34, .8, .05, 100);
        camera.position.set(3.2, 2.2, 5.4);
        camera.lookAt(0, size.y * .48, 0);
        renderer.render(scene, camera);
        shots[`ivan-bagun-walk-${ratio}`] = renderer.domElement.toDataURL('image/png');
        scene.remove(stage);
        stage.remove(target.scene);
        renderer.dispose();
        renderer.forceContextLoss();
      }
    }
    results.push({
      label,
      sourceBones: sourceInfo.bones.length,
      targetBones: targetInfo.bones.length,
      sharedBones: shared.length,
      sourceDuration: clip.duration,
      sourceTracks: clip.tracks.map(track => track.name),
      missingSourceTargets: clip.tracks.map(track => track.name.split('.')[0]).filter(name => !target.scene.getObjectByName(name)),
      maxPositionNormalizedByHeight: maxPosition,
      maxWorldMotionQuaternionErrorRadians: maxQuaternion,
      maxScale,
      maxSourceMotion,
      maxTargetMotion,
      nonFinite,
      samples,
    });
    sourceMixer.stopAllAction();
  }
  return { utilityDiagnostics, results, shots };
});

for (const [name, data] of Object.entries(result.shots)) {
  await writeFile(`${out}/${name}.png`, Buffer.from(data.split(',')[1], 'base64'));
}
const report = {
  generatedAt: new Date().toISOString(),
  method: 'Three.js r187 in Chromium/SwiftShader. Standard SkeletonUtils.retargetClip is recorded as a diagnostic. Custom comparison retargets shared bones from each model rest pose, transfers rest-relative world rotation and height-normalized pelvis translation, then compares 8 phases.',
  errors,
  ...result,
  screenshots: Object.keys(result.shots),
};
delete report.shots;
await writeFile(`${out}/animation-reuse.json`, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ utilityDiagnostics: report.utilityDiagnostics, results: report.results.map(({ sourceTracks, samples, ...entry }) => ({ ...entry, samples })), errors }, null, 2));
await browser.close();
