/// <reference types="vite/client" />

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

let pending: Promise<THREE.Group | undefined> | undefined;

export function loadTidalKit(): Promise<THREE.Group | undefined> {
  pending ??= new GLTFLoader().loadAsync(
    `${import.meta.env.BASE_URL}assets/maps/tidal-harbor.glb`,
  ).then(gltf => gltf.scene).catch(() => undefined);
  return pending;
}

export function cloneTidalPart(template: THREE.Object3D | undefined): THREE.Object3D | undefined {
  if (!template) return undefined;
  const clone = template.clone(true);
  clone.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    node.geometry = node.geometry.clone();
    node.material = Array.isArray(node.material)
      ? node.material.map(material => material.clone())
      : node.material.clone();
  });
  return clone;
}
