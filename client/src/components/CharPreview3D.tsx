import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createCharacterAsset, releaseMeshes } from '../battle3d/characters/index.js';
import { thumbOf } from '../cards.js';

const POSES = [
  { id: 'reset', label: '站姿' },
  { id: 'idle', label: '待机' },
  { id: 'walk', label: '行走' },
  { id: 'attack', label: '出手' },
  { id: 'cast', label: '施法' },
  { id: 'cheer', label: '欢呼' },
] as const;
type PoseId = typeof POSES[number]['id'];

/** 大厅角色实时预览：拖拽旋转 / 滚轮推拉 / 姿态切换，切换角色不重建渲染器。 */
export default function CharPreview3D({ charId }: { charId: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const assetRef = useRef<ReturnType<typeof createCharacterAsset> | null>(null);
  const poseRef = useRef<PoseId>('idle');
  const frameRef = useRef({ height: 1.5, dist: 3.4 });
  const [pose, setPose] = useState<PoseId>('idle');
  const [spin, setSpin] = useState(true);
  const [supported, setSupported] = useState(true);
  const spinRef = useRef(true);
  poseRef.current = pose;
  spinRef.current = spin;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setSupported(false);
      return;
    }
    setSupported(true);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.className = 'char-preview-canvas';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTex = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    scene.environment = envTex;
    scene.environmentIntensity = 0.5;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
    scene.add(camera);
    const cameraFill = new THREE.DirectionalLight(0xeaf4ff, 1.8);
    camera.add(cameraFill);
    const hemi = new THREE.HemisphereLight(0xb8d3ff, 0x3d4c5c, 1.15);
    const key = new THREE.DirectionalLight(0xffd9a2, 2.4); key.position.set(3, 5, 4);
    const rim = new THREE.DirectionalLight(0x8fb8ff, 1.7); rim.position.set(-4, 3, -4);
    const fill = new THREE.DirectionalLight(0x5fb6c9, 0.5); fill.position.set(0, 2, -5);
    scene.add(hemi, key, rim, fill);

    // 展台：石座 + 暖铜环 + 遗物青符环
    const pedestal = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.2, 0.16, 24),
      new THREE.MeshStandardMaterial({ color: 0x39465a, roughness: 0.9, flatShading: true }));
    base.position.y = 0.08;
    const top = new THREE.Mesh(
      new THREE.CylinderGeometry(0.98, 1.05, 0.06, 24),
      new THREE.MeshStandardMaterial({ color: 0x606878, roughness: 0.88, flatShading: true }));
    top.position.y = 0.19;
    const brass = new THREE.Mesh(
      new THREE.TorusGeometry(0.9, 0.02, 6, 40),
      new THREE.MeshStandardMaterial({ color: 0xcda26a, roughness: 0.4, metalness: 0.7 }));
    brass.rotation.x = -Math.PI / 2; brass.position.y = 0.225;
    const glyph = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.012, 6, 40),
      new THREE.MeshBasicMaterial({ color: 0x5fb6c9, transparent: true, opacity: 0.7 }));
    glyph.rotation.x = -Math.PI / 2; glyph.position.y = 0.225;
    pedestal.add(base, top, brass, glyph);
    scene.add(pedestal);
    const PED_Y = 0.22;

    let yaw = 0.5, targetYaw = 0.5, pitch = 0.12, targetPitch = 0.12;
    let zoom = 1, targetZoom = 1;
    let dragging = false, lastX = 0, lastY = 0, idleSpin = 0;
    const el = renderer.domElement;
    const onDown = (e: PointerEvent) => { dragging = true; lastX = e.clientX; lastY = e.clientY; el.setPointerCapture(e.pointerId); };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      targetYaw += (e.clientX - lastX) * 0.008;
      targetPitch = Math.min(0.5, Math.max(-0.15, targetPitch + (e.clientY - lastY) * 0.004));
      lastX = e.clientX; lastY = e.clientY;
    };
    const onUp = (e: PointerEvent) => { dragging = false; try { el.releasePointerCapture(e.pointerId); } catch { /* noop */ } };
    const onWheel = (e: WheelEvent) => { e.preventDefault(); targetZoom = Math.min(1.7, Math.max(0.6, targetZoom + e.deltaY * 0.001)); };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('wheel', onWheel, { passive: false });

    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let raf = 0;
    const clock = new THREE.Clock();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const t = clock.getElapsedTime();
      const asset = assetRef.current;
      if (asset) {
        const p = poseRef.current;
        if (p === 'reset') asset.rig.resetPose();
        else if (p === 'idle') asset.rig.idle(t);
        else if (p === 'walk') asset.rig.walk(t);
        else if (p === 'attack') asset.rig.attackSwing((t % 1.15) / 1.15);
        else if (p === 'cast') asset.rig.cast(t);
        else asset.rig.cheer(t);
      }
      if (spinRef.current && !dragging) idleSpin += 0.0035;
      yaw += (targetYaw + idleSpin - yaw) * 0.12;
      pitch += (targetPitch - pitch) * 0.12;
      zoom += (targetZoom - zoom) * 0.12;
      const { height, dist } = frameRef.current;
      const d = dist * zoom;
      const cy = PED_Y + height * 0.52;
      camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, cy + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
      camera.lookAt(0, cy, 0);
      glyph.rotation.z = t * 0.3;
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('wheel', onWheel);
      assetRef.current?.dispose();
      assetRef.current = null;
      sceneRef.current = null;
      releaseMeshes(pedestal);
      scene.environment = null;
      envTex.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      el.remove();
    };
  }, []);

  useEffect(() => {
    if (!sceneRef.current) return;
    assetRef.current?.dispose();
    const asset = createCharacterAsset(charId);
    asset.rig.root.position.y = 0.22;
    asset.rig.resetPose();
    // 预览统一放大到接近真人身高，便于看清五官与手部
    const h = asset.rig.headHeight();
    const boost = Math.min(1.6, Math.max(1, 1.5 / Math.max(0.6, h)));
    asset.rig.root.scale.multiplyScalar(boost);
    const height = asset.rig.headHeight();
    frameRef.current = { height, dist: height * 1.55 + 1.15 };
    // 挂件（如拔棍）由场景驱动，这里静态挂回
    if (asset.stick && !asset.stick.parent) asset.rig.root.add(asset.stick);
    assetRef.current = asset;
    sceneRef.current?.add(asset.rig.root);
    return () => { asset.dispose(); };
  }, [charId]);

  if (!supported) {
    return (
      <div className="char-preview">
        <div className="char-preview-fallback">
          {thumbOf(charId) && <img src={thumbOf(charId)} alt="角色卡面" />}
          <p>当前浏览器无法启用 3D 预览</p>
        </div>
      </div>
    );
  }

  return (
    <div className="char-preview">
      <div className="char-preview-host" ref={hostRef} />
      <div className="char-preview-hint">拖拽旋转 · 滚轮推拉</div>
      <div className="char-preview-bar">
        <div className="pose-chips">
          {POSES.map((p) => (
            <button key={p.id} className={`pose-chip${pose === p.id ? ' on' : ''}`} onClick={() => setPose(p.id)}>{p.label}</button>
          ))}
        </div>
        <button className={`pose-chip spin${spin ? ' on' : ''}`} onClick={() => setSpin((s) => !s)}>{spin ? '自转 开' : '自转 关'}</button>
      </div>
    </div>
  );
}