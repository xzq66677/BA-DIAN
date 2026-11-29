/** 房间的地图及其机制配置。新增地图时可扩展此联合类型和服务端校验。 */
export interface FloatingRuinsMapConfig {
  id: 'floating-ruins';
  mechanics: { weather: boolean };
}

export const TIDAL_MECHANICS = {
  tideGates: true,
  steam: true,
  driftingSupplies: true,
  movingCore: true,
  surgeBridge: true,
  dangerousZones: true,
};

export interface TidalClocktowerMapConfig {
  id: 'tidal-clocktower';
  mechanics: Record<keyof typeof TIDAL_MECHANICS, boolean>;
}

export type MapConfig = FloatingRuinsMapConfig | TidalClocktowerMapConfig;
export type BattleMapId = MapConfig['id'] | 'classic';

export const MAP_NAMES = {
  'floating-ruins': '悬浮遗迹',
  'tidal-clocktower': '雾港潮汐钟楼',
} satisfies Record<MapConfig['id'], string>;

export function roomMapConfig(id: MapConfig['id'], weather = true): MapConfig {
  if (id === 'tidal-clocktower') return { id, mechanics: { ...TIDAL_MECHANICS } };
  return { id, mechanics: { weather } };
}

/** 旧客户端未传地图配置时保持原有默认行为；拒绝未知地图和无效选项。 */
export function parseMapConfig(value: unknown): MapConfig {
  if (value === undefined) return roomMapConfig('floating-ruins');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('地图配置无效');
  const map = value as Record<string, unknown>;
  if (map.id !== 'floating-ruins' && map.id !== 'tidal-clocktower') throw new Error('未知地图');
  if (!map.mechanics || typeof map.mechanics !== 'object' || Array.isArray(map.mechanics)) throw new Error('地图机制配置无效');
  const mechanics = map.mechanics as Record<string, unknown>;
  const config = roomMapConfig(map.id);
  const options = Object.keys(config.mechanics);
  if (
    Object.keys(mechanics).length !== options.length
    || options.some(key => !Object.hasOwn(mechanics, key) || typeof mechanics[key] !== 'boolean')
  ) throw new Error('地图机制配置无效');
  Object.assign(config.mechanics, mechanics);
  return config;
}
