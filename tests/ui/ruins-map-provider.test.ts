// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createRuinsMapProvider } from '../../client/src/battle3d/ruins-map-provider.js';
import { releaseRoomObject } from '../../client/src/battle3d/room-view.js';
import { RUINS_MAP_MODULES } from '../../client/src/battle3d/map-assets.js';
import type { MapSceneState } from '../../client/src/battle3d/map-provider.js';

function state(count: number): MapSceneState {
  return {
    mapId: 'floating-ruins',
    roomIds: Array.from({ length: count }, (_, index) => `R${index + 1}`),
    mapRevision: 0,
  };
}

afterEach(() => vi.restoreAllMocks());

describe('floating ruins GLB provider', () => {
  it('batches loaded rooms and bridges while retaining provider-owned asset disposal', async () => {
    const source = new THREE.Group();
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshStandardMaterial({ name: 'Stone' });
    for (const name of RUINS_MAP_MODULES) {
      const module = new THREE.Group();
      module.name = name;
      module.add(new THREE.Mesh(geometry, material));
      source.add(module);
    }
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({
      scene: source, scenes: [source], animations: [],
    } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>);
    const geometryDispose = vi.spyOn(geometry, 'dispose');
    const materialDispose = vi.spyOn(material, 'dispose');
    const provider = createRuinsMapProvider();
    await provider.ready;
    const snapshot = state(10);
    const layout = provider.createLayout(snapshot);
    const controls = { canPick: () => true, pick: () => {}, hover: () => {} };
    const rooms = [...layout.rooms.values()].map(anchor => {
      const room = provider.createRoom(anchor, controls);
      room.group.rotation.y = provider.createConnection?.(anchor, [...layout.rooms.values()]).yaw ?? anchor.yaw;
      return room;
    });
    const scenery = provider.createScenery();
    scenery.root.add(...rooms.map(room => room.group));
    scenery.sync?.(snapshot, layout);
    const batch = scenery.root.getObjectByName('floating-ruins-batched-static');
    expect(batch).toBeInstanceOf(THREE.Group);
    expect(scenery.pickRoots).toEqual([batch]);
    expect(scenery.diagnostics?.().instances).toBe(22);
    expect(rooms.every(room => room.staticRoot.children.length === 0)).toBe(true);
    expect(provider.diagnostics?.().state).toBe('ready');
    expect(geometryDispose).not.toHaveBeenCalled();
    expect(materialDispose).not.toHaveBeenCalled();
    for (const room of rooms) {
      releaseRoomObject(room.group);
      room.label.remove();
    }
    releaseRoomObject(scenery.root);
    scenery.dispose?.();
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect(materialDispose).toHaveBeenCalledOnce();
    load.mockRestore();
  });

  it('keeps procedural rooms when the GLB cannot load', async () => {
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockRejectedValue(new Error('offline'));
    const provider = createRuinsMapProvider();
    await provider.ready;
    const snapshot = state(2);
    const layout = provider.createLayout(snapshot);
    const room = provider.createRoom(layout.rooms.get('R1')!, { canPick: () => true, pick: () => {}, hover: () => {} });
    expect(room.staticRoot.children.length).toBeGreaterThan(0);
    expect(provider.diagnostics?.().state).toBe('fallback');
    releaseRoomObject(room.group);
    room.label.remove();
    const scenery = provider.createScenery();
    scenery.sync?.(snapshot, layout);
    expect(scenery.pickRoots).toEqual([]);
    releaseRoomObject(scenery.root);
    scenery.dispose?.();
  });
});
