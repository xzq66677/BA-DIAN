// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { createTidalMap } from '../../client/src/battle3d/layout.js';
import { hasMapProvider, loadMapProvider, type MapSceneState } from '../../client/src/battle3d/map-provider.js';
import { releaseRoomObject } from '../../client/src/battle3d/room-view.js';
import { tidalMapProvider } from '../../client/src/battle3d/tidal-map-provider.js';
import { createTidalTopology } from '../../shared/src/tidal-clocktower.js';
import type { TidalMapState } from '../../shared/src/map-state.js';

function tidalState(count = 7): MapSceneState {
  const topology = createTidalTopology(count);
  const roomIds = topology.zones.map(zone => zone.id);
  const docks = roomIds.slice(1);
  const mapState: TidalMapState = {
    kind: 'tidal-clocktower',
    bridges: topology.bridges.map(bridge => ({
      id: bridge.id,
      open: bridge.id !== 'ring-1',
      repaired: false,
      surge: bridge.id === 'ring-2',
    })),
    steam: { room: docks[1] ?? docks[0], vented: false, braced: [] },
    supply: { room: docks[Math.min(3, docks.length - 1)], kind: 'repair', available: true },
    charges: {},
    core: { room: docks[Math.min(2, docks.length - 1)], holder: 'A' },
    dangerRooms: [docks[docks.length - 1]],
    forecast: {
      round: 2, closeBridge: null, openDiagonal: null, reinforced: false,
      steamRoom: null, supply: null, coreRoom: null, surgeBridge: null, newDangerRoom: null,
    },
  };
  return { roomIds, mapId: 'tidal-clocktower', mapTopology: topology, mapState };
}

describe('雾港潮汐钟楼 3D Provider', () => {
  it('交付可加载的静态 GLB 资产包且不超出三角面预算', () => {
    const glb = readFileSync(resolve(process.cwd(), 'client/public/assets/maps/tidal-harbor.glb'));
    expect(glb.toString('ascii', 0, 4)).toBe('glTF');
    const jsonLength = glb.readUInt32LE(12);
    const asset = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength));
    expect(asset.animations).toBeUndefined();
    expect(asset.images).toBeUndefined();
    expect(asset.extensionsRequired).toContain('KHR_mesh_quantization');
    expect(glb.byteLength).toBeLessThan(2_800_000);
    expect(asset.nodes.map((node: { name: string }) => node.name)).toEqual(expect.arrayContaining([
      'LighthouseRoot', 'DockRoot', 'BridgeRoot', 'VentRoot', 'SupplyRoot', 'RockRoot', 'CoreRoot',
    ]));
    const primitives = asset.meshes.flatMap((mesh: { primitives: { indices?: number; attributes: { POSITION: number; NORMAL: number; COLOR_0?: number } }[] }) => mesh.primitives);
    for (const primitive of primitives) {
      expect(asset.accessors[primitive.attributes.POSITION].componentType).toBe(5122);
      expect(asset.accessors[primitive.attributes.NORMAL]).toMatchObject({ componentType: 5122, normalized: true });
      if (primitive.attributes.COLOR_0 !== undefined) {
        expect(asset.accessors[primitive.attributes.COLOR_0]).toMatchObject({ componentType: 5121, normalized: true });
      }
    }
    const triangles = primitives.reduce((sum: number, primitive: { indices?: number; attributes: { POSITION: number } }) => {
      const accessor = asset.accessors[primitive.indices ?? primitive.attributes.POSITION];
      return sum + accessor.count / (primitive.indices === undefined ? 3 : 3);
    }, 0);
    expect(triangles).toBeGreaterThan(20000);
    expect(triangles).toBeLessThanOrEqual(40000);
  });

  it('注册地图 Provider 并按玩家数生成等量房间', async () => {
    expect(hasMapProvider('tidal-clocktower')).toBe(true);
    expect(await loadMapProvider('tidal-clocktower')).toBe(tidalMapProvider);
    for (let count = 2; count <= 10; count++) {
      const state = tidalState(count);
      const layout = tidalMapProvider.createLayout(state);
      expect([...layout.rooms.keys()]).toEqual(state.roomIds);
      expect(layout.rooms.size).toBe(count);
      expect(layout.rooms.get('lighthouse')?.center).toEqual({ x: 0, z: 0 });
      const docks = state.roomIds.slice(1).map(id => layout.rooms.get(id)!);
      expect(new Set(docks.map(room => JSON.stringify(room.center))).size).toBe(count - 1);
      expect(docks.every(room => Math.hypot(room.center.x, room.center.z) >= 7.2 - 1e-9)).toBe(true);
      expect(new Set(layout.rooms.get('lighthouse')!.spawns.map(point => `${point.x},${point.z}`)).size).toBe(10);
    }
  });

  it('为灯塔和码头创建对应主题房间与中文标签', () => {
    const layout = tidalMapProvider.createLayout(tidalState(2));
    const controls = { canPick: () => true, pick: () => {}, hover: () => {} };
    const lighthouse = tidalMapProvider.createRoom(layout.rooms.get('lighthouse')!, controls);
    const dock = tidalMapProvider.createRoom(layout.rooms.get('dock-n')!, controls);
    expect(lighthouse.group.getObjectByName('tidal-lighthouse')).toBeInstanceOf(THREE.Group);
    expect(lighthouse.label.querySelector('.b3-rl-name')?.textContent).toBe('灯塔核心');
    expect(dock.group.getObjectByName('tidal-dock-deck')).toBeInstanceOf(THREE.Mesh);
    expect(dock.label.querySelector('.b3-rl-name')?.textContent).toBe('北码头');
    const batched = (group: THREE.Group) => {
      let count = 0;
      group.traverse(node => { if (node.name.startsWith('tidal-static-batch-')) count++; });
      return count;
    };
    expect(batched(lighthouse.group)).toBeGreaterThan(0);
    expect(batched(dock.group)).toBeGreaterThan(0);
    releaseRoomObject(lighthouse.group);
    releaseRoomObject(dock.group);
    lighthouse.label.remove();
    dock.label.remove();
  });

  it('将十人静态房间、桥梁与潮门合并为少量全局批次', async () => {
    await tidalMapProvider.ready;
    const state = tidalState(10);
    const layout = tidalMapProvider.createLayout(state);
    const parent = new THREE.Group();
    const scenery = tidalMapProvider.createScenery();
    parent.add(scenery.root);
    const controls = { canPick: () => true, pick: () => {}, hover: () => {} };
    const rooms = [...layout.rooms.values()].map(anchor => {
      const room = tidalMapProvider.createRoom(anchor, controls);
      parent.add(room.group);
      return room;
    });
    scenery.sync?.(state, layout);
    const batches = scenery.root.getObjectByName('tidal-world-static')!;
    expect(batches.children.length).toBeGreaterThan(0);
    expect(batches.children.length).toBeLessThanOrEqual(14);
    expect(rooms.every(room => {
      let localBatches = 0;
      room.group.traverse(node => { if (node.name.startsWith('tidal-static-batch-')) localBatches++; });
      return localBatches === 0;
    })).toBe(true);
    expect(rooms.every(room => room.group instanceof THREE.Group)).toBe(true);
    expect(scenery.root.getObjectByName('tidal-bridges')!.children).toHaveLength(state.mapTopology!.bridges.length);
    for (const room of rooms) {
      releaseRoomObject(room.group);
      room.label.remove();
    }
    releaseRoomObject(parent);
  });

  it('潮门、怒潮、喷汽、补给和核心状态变化触发限时演出', () => {
    const state = tidalState();
    const layout = tidalMapProvider.createLayout(state);
    const scenery = tidalMapProvider.createScenery();
    scenery.sync?.(state, layout);
    const events = scenery.root.getObjectByName('tidal-events')!;
    expect(events.children.map(child => child.name), 'initial sync must not replay events').toHaveLength(0);
    const before = structuredClone(state.mapState!) as TidalMapState;
    state.mapState = {
      ...before,
      bridges: before.bridges.map(bridge => bridge.id === 'spoke-1' ? { ...bridge, open: false } : bridge),
      dangerRooms: [...before.dangerRooms, 'dock-n'],
      steam: { room: 'dock-n', vented: false, braced: [] },
      supply: { ...before.supply!, room: 'dock-ne' },
      core: { room: 'lighthouse', holder: 'A' },
    };
    scenery.sync?.(state, layout);
    expect(events.children.length).toBeGreaterThan(5);
    const closed = scenery.root.getObjectByName('tidal-bridge-spoke-1')!;
    expect((closed.userData.barrier as THREE.Group).position.y).toBeGreaterThan(0);
    scenery.animate?.(0.5, 1, true);
    expect((closed.userData.barrier as THREE.Group).position.y).toBe(0);
    expect(scenery.root.getObjectByName('tidal-core')!.position.y).toBeGreaterThan(layout.rooms.get('lighthouse')!.floor + 1.65);
    scenery.animate?.(2, 3, true);
    expect(scenery.root.getObjectByName('tidal-core')!.position.y).toBeLessThan(layout.rooms.get('lighthouse')!.floor + 2);
    scenery.animate?.(5, 5, true);
    expect(events.children).toHaveLength(0);
    releaseRoomObject(scenery.root);
  });

  it('同步十四座桥、封闭路障、喷汽、补给、核心和危险区', () => {
    const state = tidalState();
    const layout = tidalMapProvider.createLayout(state);
    const scenery = tidalMapProvider.createScenery();
    scenery.sync?.(state, layout);
    const bridges = scenery.root.getObjectByName('tidal-bridges')!;
    expect(bridges.children).toHaveLength(14);
    const closed = bridges.getObjectByName('tidal-bridge-ring-1')!;
    expect((closed.userData.barrier as THREE.Group).visible).toBe(true);
    const closedDeck = closed.userData.deck as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(closedDeck.material.color.getHex()).toBe(0x643b3b);
    const surgeDeck = bridges.getObjectByName('tidal-bridge-ring-2')!.userData.deck as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(surgeDeck.material.emissive.getHex()).toBe(0x164f4d);
    expect(scenery.root.getObjectByName('tidal-danger-dock-nw')?.visible).toBe(true);
    expect(scenery.root.getObjectByName('tidal-steam-dock-ne')?.visible).toBe(true);
    expect(scenery.root.getObjectByName('tidal-steam-dock-n')?.visible).toBe(false);
    expect(scenery.root.getObjectByName('tidal-supply')?.visible).toBe(true);
    expect(scenery.root.getObjectByName('tidal-core')?.visible).toBe(true);
    scenery.sync?.(state, layout);
    expect(scenery.root.getObjectByName('tidal-bridges')!.children).toHaveLength(14);
    releaseRoomObject(scenery.root);
  });

  it('灯塔光束圆锥顶点位于塔顶灯位，锥底向外扩散', () => {
    const state = tidalState();
    const layout = tidalMapProvider.createLayout(state);
    const scenery = tidalMapProvider.createScenery();
    const beacon = scenery.root.getObjectByName('tidal-beacon') as THREE.Group;
    const beam = beacon.children[0] as THREE.Mesh<THREE.ConeGeometry>;
    expect(beam.geometry.type).toBe('ConeGeometry');
    // 圆锥几何：顶点在本地 +Y·h/2、底面圆心在 -Y·h/2；经旋转平移后
    // 顶点应落在 pivot 原点（塔顶 y=5.9 灯位），底面圆心在 +X 方向 h 距离处
    const height = beam.geometry.parameters.height;
    const apex = new THREE.Vector3(0, height / 2, 0).applyEuler(beam.rotation).add(beam.position);
    const base = new THREE.Vector3(0, -height / 2, 0).applyEuler(beam.rotation).add(beam.position);
    expect(apex.lengthSq()).toBeCloseTo(0, 5); // 顶点 = 塔顶
    expect(base.x).toBeGreaterThan(height - 1e-9); // 锥底向外扩散
    expect(apex.y).toBeCloseTo(0, 5);
    releaseRoomObject(scenery.root);
  });
});
