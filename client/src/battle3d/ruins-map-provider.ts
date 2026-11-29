import { TABLE, createRuinsMap } from './layout.js';
import type { BattleMapProvider } from './map-provider.js';
import { buildRoomView } from './room-view.js';
import { RUINS_COLORS, buildBridge, createRuinsEnvironment } from './ruins.js';
import { createRuinsWeather } from './ruins-weather.js';

export const ruinsMapProvider: BattleMapProvider = {
  sky: RUINS_COLORS.sky,
  createLayout: state => createRuinsMap(state.roomIds),
  createRoom: buildRoomView,
  createConnection(anchor, anchors) {
    const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    const core = { x: 0, z: 0 };
    const radius = distance(anchor.center, core);
    const nearest = radius > 12 && anchors.length > 10
      ? anchors.filter(other => distance(other.center, core) < radius - 3)
        .sort((a, b) => distance(a.center, anchor.center) - distance(b.center, anchor.center))[0]
      : undefined;
    const destination = nearest?.center ?? core;
    return {
      group: buildBridge(anchor, destination, nearest?.radius ?? TABLE.coreRadius),
      ...(nearest ? { yaw: Math.atan2(destination.x - anchor.center.x, destination.z - anchor.center.z) } : {}),
    };
  },
  createScenery() {
    const { root, relic, motes } = createRuinsEnvironment();
    const weather = createRuinsWeather();
    root.add(weather.root);
    return {
      root,
      sync(state, layout) {
        const mud = state.ruins?.mud;
        weather.sync(state.ruins, mud ? layout.rooms.get(mud.room) : undefined, layout.radius);
        return state.ruins?.weather === 'mist'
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
    };
  },
};
