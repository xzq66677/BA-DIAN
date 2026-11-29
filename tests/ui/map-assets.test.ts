// @vitest-environment jsdom

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { createRuinsMap } from '../../client/src/battle3d/layout.js';
import { RUINS_MAP_MODULES, RuinsMapAssets } from '../../client/src/battle3d/map-assets.js';
import { buildRoomView, releaseRoomObject } from '../../client/src/battle3d/room-view.js';

describe('floating ruins map asset ownership', () => {
  it('keeps runtime controls and labels on the existing room contract', () => {
    const anchor = createRuinsMap(['R1']).rooms.get('R1')!;
    const room = buildRoomView(anchor, { canPick: () => true, pick: () => {}, hover: () => {} });
    expect(room.rid).toBe('R1');
    expect(room.group.position.toArray()).toEqual([anchor.center.x, 0, anchor.center.z]);
    expect(room.staticRoot.parent).toBe(room.group);
    expect(room.label.dataset.room).toBe('R1');
    expect(room.edgeMat).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(room.beaconMat).toBeInstanceOf(THREE.MeshBasicMaterial);
    releaseRoomObject(room.group);
    room.label.remove();
  });

  it('does not dispose shared GLB resources when a room or bridge is released', () => {
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshStandardMaterial();
    const geometryDispose = vi.spyOn(geometry, 'dispose');
    const materialDispose = vi.spyOn(material, 'dispose');
    const shared = new THREE.Group();
    shared.userData.sharedMapAsset = true;
    shared.add(new THREE.Mesh(geometry, material));
    const instances = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, 1);
    const instanceDispose = vi.spyOn(instances, 'dispose');
    shared.add(instances);
    const bridge = new THREE.Group();
    bridge.add(shared);
    releaseRoomObject(bridge);
    expect(geometryDispose).not.toHaveBeenCalled();
    expect(materialDispose).not.toHaveBeenCalled();
    expect(instanceDispose).toHaveBeenCalledOnce();
    instances.geometry.dispose();
    geometry.dispose();
    material.dispose();
  });

  it('uses procedural modules until the asynchronous GLB provider is ready', () => {
    const assets = new RuinsMapAssets();
    expect(assets.state).toBe('loading');
    expect(assets.createRoom('R1')).toBeNull();
    expect(assets.createBridge()).toBeNull();
    expect(assets.createCore()).toBeNull();
    expect(assets.createBackground()).toBeNull();
    assets.dispose();
    expect(assets.diagnostics().state).toBe('loading');
  });

  it('maps R1 through R6 to six distinct authored modules', () => {
    const assets = new RuinsMapAssets();
    expect(Array.from({ length: 6 }, (_, index) => assets.roomModule(`R${index + 1}`)))
      .toEqual(['room-0', 'room-1', 'room-2', 'room-3', 'room-4', 'room-5']);
    assets.dispose();
  });

  it('reuses authored modules deterministically for R7 through R10', () => {
    const assets = new RuinsMapAssets();
    const modules = Array.from({ length: 4 }, (_, index) => assets.roomModule(`R${index + 7}`));
    expect(modules.every(module => RUINS_MAP_MODULES.includes(module as typeof RUINS_MAP_MODULES[number]))).toBe(true);
    expect(Array.from({ length: 4 }, (_, index) => assets.roomModule(`R${index + 7}`))).toEqual(modules);
    assets.dispose();
  });

  it('preserves room identity and bridge transforms in static batches', async () => {
    const scene = new THREE.Group();
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshStandardMaterial({ name: 'Stone' });
    for (const name of RUINS_MAP_MODULES) {
      const module = new THREE.Group();
      module.name = name;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.z = 1;
      module.add(mesh);
      scene.add(module);
    }
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({
      scene, scenes: [scene], animations: [],
    } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>);
    const assets = new RuinsMapAssets();
    try {
      await assets.load();
      const batch = assets.createBatchedMap([
        { module: assets.roomModule('R1'), position: [0, 0, 0], roomId: 'R1' },
        { module: 'bridge', position: [0, 0, 5], scale: [1, 1, 3.2] },
      ])!;
      const staticMesh = batch.children[0] as THREE.BatchedMesh;
      expect(staticMesh).toBeInstanceOf(THREE.BatchedMesh);
      expect(staticMesh.userData.instanceRooms).toEqual(['R1', undefined]);
      const bridgeMatrix = new THREE.Matrix4();
      staticMesh.getMatrixAt(1, bridgeMatrix);
      expect(new THREE.Vector3().setFromMatrixPosition(bridgeMatrix).z).toBeCloseTo(8.2);
      staticMesh.updateMatrixWorld(true);
      const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0, 1));
      const hit = raycaster.intersectObject(staticMesh)[0] as THREE.Intersection & { batchId: number };
      expect(staticMesh.userData.instanceRooms[hit.batchId]).toBe('R1');
      releaseRoomObject(batch);
    } finally {
      assets.dispose();
      load.mockRestore();
      geometry.dispose();
      material.dispose();
    }
  });
});
