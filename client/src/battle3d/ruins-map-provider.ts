import * as THREE from 'three';
import { TABLE, createRuinsMap } from './layout.js';
import type { BattleMapProvider, MapScenery } from './map-provider.js';
import { RUINS_MAP_BRIDGE_LENGTH, RuinsMapAssets, type RuinsMapPlacement } from './map-assets.js';
import { buildRoomView, releaseRoomObject, replaceRoomStatic, type RoomView } from './room-view.js';
import { RUINS_COLORS, buildBridge, createRuinsEnvironment } from './ruins.js';
import { createRuinsWeather } from './ruins-weather.js';
import { gllog } from './gllog.js';

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

function bridgeDestination(anchor: { center: { x: number; z: number } }, anchors: readonly { center: { x: number; z: number }; radius: number }[]) {
  const core = { x: 0, z: 0 };
  const radius = distance(anchor.center, core);
  const nearest = radius > 12 && anchors.length > 10
    ? anchors.filter(other => distance(other.center, core) < radius - 3)
      .sort((a, b) => distance(a.center, anchor.center) - distance(b.center, anchor.center))[0]
    : undefined;
  return { destination: nearest?.center ?? core, destinationRadius: nearest?.radius ?? TABLE.coreRadius, nearest };
}

function bridgePlacement(
  anchor: { center: { x: number; z: number }; radius: number },
  destination: { x: number; z: number },
  destinationRadius: number,
): Pick<RuinsMapPlacement, 'position' | 'rotationY' | 'scale'> {
  const origin = new THREE.Vector3(anchor.center.x, 0, anchor.center.z);
  const target = new THREE.Vector3(destination.x, 0, destination.z);
  const direction = target.clone().sub(origin).normalize();
  const start = origin.addScaledVector(direction, anchor.radius - 0.14);
  const end = target.addScaledVector(direction, -destinationRadius + 0.12);
  const position = start.clone().lerp(end, 0.5);
  return {
    position: [position.x, position.y, position.z],
    rotationY: Math.atan2(direction.x, direction.z),
    scale: [1, 1, start.distanceTo(end) / RUINS_MAP_BRIDGE_LENGTH],
  };
}

export function createRuinsMapProvider(): BattleMapProvider {
  const assets = new RuinsMapAssets();
  const rooms = new Map<string, RoomView>();
  const ready = assets.load().then(() => {
    gllog.push('map-glb-ready', assets.diagnostics());
  }).catch((error: unknown) => {
    gllog.push('map-glb-fallback', { error: error instanceof Error ? error.message : String(error) }, true);
  });

  return {
    sky: RUINS_COLORS.sky,
    ready,
    diagnostics: () => assets.diagnostics(),
    createLayout: state => createRuinsMap(state.roomIds),
    createRoom(anchor, controls) {
      const room = buildRoomView(anchor, controls, {}, assets.state === 'ready' ? new THREE.Group() : undefined);
      rooms.set(anchor.id, room);
      return room;
    },
    createConnection(anchor, anchors) {
      const { destination, destinationRadius, nearest } = bridgeDestination(anchor, anchors);
      return {
        group: assets.state === 'ready' ? new THREE.Group() : buildBridge(anchor, destination, destinationRadius),
        ...(nearest ? { yaw: Math.atan2(destination.x - anchor.center.x, destination.z - anchor.center.z) } : {}),
      };
    },
    createScenery(): MapScenery {
      const { root, relic, motes, core, background } = createRuinsEnvironment();
      const weather = createRuinsWeather();
      root.add(weather.root);
      let mapBatch: THREE.Group | null = null;
      let appliedLayout = '';
      const scenery: MapScenery = {
        root,
        pickRoots: [],
        sync(_state, layout) {
          const key = [...layout.rooms.keys()].join(',');
          if (assets.state === 'ready' && key !== appliedLayout) {
            appliedLayout = key;
            const placements: RuinsMapPlacement[] = [
              { module: 'background', position: [0, 0, 0] },
              { module: 'core-static', position: [0, 0.46, 0] },
            ];
            const anchors = [...layout.rooms.values()];
            for (const anchor of anchors) {
              const { destination, destinationRadius, nearest } = bridgeDestination(anchor, anchors);
              const rotationY = nearest
                ? Math.atan2(destination.x - anchor.center.x, destination.z - anchor.center.z)
                : anchor.yaw;
              placements.push({
                module: assets.roomModule(anchor.id),
                position: [anchor.center.x, 0, anchor.center.z],
                rotationY,
                roomId: anchor.id,
              });
              placements.push({ module: 'bridge', ...bridgePlacement(anchor, destination, destinationRadius) });
            }
            const batch = assets.createBatchedMap(placements);
            if (batch) {
              if (mapBatch) releaseRoomObject(mapBatch);
              mapBatch = batch;
              root.add(batch);
              releaseRoomObject(background);
              root.add(background);
              for (const child of [...core.children]) {
                if (child !== relic) releaseRoomObject(child);
              }
              for (const room of rooms.values()) {
                replaceRoomStatic(room, new THREE.Group());
                if (room.bridge) releaseRoomObject(room.bridge);
                room.bridge = new THREE.Group();
              }
              scenery.pickRoots = [batch];
            }
          }
          const mud = _state.ruins?.mud;
          weather.sync(_state.ruins, mud ? layout.rooms.get(mud.room) : undefined, layout.radius);
          return _state.ruins?.weather === 'mist'
            ? { fogColor: 0x3a5369, fogDistance: 31 } : { fogColor: RUINS_COLORS.sky, fogDistance: 42 };
        },
        animate(dt, elapsed, enabled) {
          motes.visible = enabled;
          if (!enabled) return;
          relic.rotation.y += dt * 0.52;
          relic.position.y = 1.56 + Math.sin(elapsed * 1.4) * 0.12;
          motes.rotation.y = elapsed * 0.023;
        },
        beforeRender: weather.update,
        diagnostics: () => ({
          groups: mapBatch?.children.length ?? 0,
          instances: mapBatch?.userData.instanceCount ?? 0,
        }),
        dispose() {
          mapBatch = null;
          scenery.pickRoots = [];
          assets.dispose();
        },
      };
      return scenery;
    },
  };
}
