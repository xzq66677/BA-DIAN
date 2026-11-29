/** 3D arena coordinates in world units. This module has no renderer dependency. */
export interface Vec2 { x: number; z: number }

export const TABLE = {
  roomRadius: 2.7,
  coreRadius: 2.65,
  roomHeight: 1.12,
} as const;

export interface RoomAnchor {
  id: string;
  center: Vec2;
  yaw: number;
  radius: number;
  floor: number;
  entrance: Vec2;
  label: Vec2;
  focus: Vec2;
  spawns: readonly Vec2[];
}

export interface MapDefinition {
  id: string;
  radius: number;
  rooms: ReadonlyMap<string, RoomAnchor>;
}

const SPACING = 6.7;
const TAU = Math.PI * 2;
const ringRadius = (size: number) => size < 3 ? 6.35 : Math.max(6.35, SPACING / (2 * Math.sin(Math.PI / size)));
const RUINS_ANCHORS: Readonly<Record<string, Vec2>> = {
  R1: { x: -5.7, z: 3.7 },
  R2: { x: -0.3, z: 6.5 },
  R3: { x: 5.6, z: 3.4 },
  R4: { x: 6.1, z: -2.7 },
  R5: { x: -0.1, z: -6.3 },
  R6: { x: -6.2, z: -2.9 },
};

export function createRuinsMap(roomIds: readonly string[]): MapDefinition {
  const ids = [...new Set(roomIds)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }) || a.localeCompare(b, 'en'));
  const fixedBoard = ids.length === 6 && ids.every((id, index) => id === `R${index + 1}`);
  const inner = ids.length > 10 ? Math.min(8, Math.floor(ids.length * 0.4)) : ids.length;
  const outer = ids.length - inner;
  const innerRadius = ringRadius(inner);
  const outerRadius = outer ? Math.max(innerRadius + SPACING, ringRadius(outer)) : 0;
  const spawns = Array.from({ length: Math.max(10, ids.length) }, (_, index) => roomSlot(index, Math.max(10, ids.length)));
  const rooms = new Map<string, RoomAnchor>();
  ids.forEach((id, index) => {
    const outside = index >= inner;
    const radius = outside ? outerRadius : innerRadius;
    const angle = outside ? ((index - inner + 0.5) / outer) * TAU : (index / inner) * TAU;
    const center = fixedBoard ? RUINS_ANCHORS[id] : { x: Math.sin(angle) * radius * 1.08, z: Math.cos(angle) * radius };
    const distance = Math.hypot(center.x, center.z);
    const offset = (n: number): Vec2 => ({ x: center.x * (1 - n / distance), z: center.z * (1 - n / distance) });
    rooms.set(id, {
      id, center, yaw: Math.atan2(-center.x, -center.z),
      floor: TABLE.roomHeight + 0.1, radius: TABLE.roomRadius,
      entrance: offset(TABLE.roomRadius - 0.08),
      label: offset(TABLE.roomRadius - 0.34),
      focus: center, spawns,
    });
  });
  const extent = Math.max(...[...rooms.values()].map(room => Math.hypot(room.center.x, room.center.z)), 1);
  return { id: 'floating-ruins', radius: extent + TABLE.roomRadius, rooms };
}

export function createTidalMap(roomIds: readonly string[]): MapDefinition {
  const ids = [...new Set(roomIds)];
  const spawns = Array.from({ length: 10 }, (_, index) => roomSlot(index, 10));
  const rooms = new Map<string, RoomAnchor>();
  const docks = ids.filter(id => id !== 'lighthouse');
  const dockRadius = Math.max(7.2, (docks.length * (TABLE.roomRadius * 2 + 0.65)) / TAU);
  ids.forEach((id) => {
    const dockIndex = docks.indexOf(id);
    const angle = dockIndex < 0 ? 0 : (dockIndex / Math.max(1, docks.length)) * TAU;
    const radius = id === 'lighthouse' ? 0 : dockRadius;
    const center = { x: Math.sin(angle) * radius, z: Math.cos(angle) * radius };
    const distance = Math.hypot(center.x, center.z);
    const offset = (amount: number): Vec2 => distance
      ? { x: center.x * (1 - amount / distance), z: center.z * (1 - amount / distance) }
      : { x: 0, z: TABLE.roomRadius };
    rooms.set(id, {
      id, center,
      yaw: id === 'lighthouse' ? 0 : Math.atan2(-center.x, -center.z),
      floor: TABLE.roomHeight + 0.1,
      radius: id === 'lighthouse' ? TABLE.coreRadius : TABLE.roomRadius,
      entrance: offset(TABLE.roomRadius - 0.08),
      label: offset(TABLE.roomRadius - 0.34),
      focus: center,
      spawns,
    });
  });
  return { id: 'tidal-clocktower', radius: dockRadius + TABLE.roomRadius, rooms };
}

/** Center first, then keep occupied slots fixed as neighbors arrive or leave. */
export function roomSlot(index: number, capacity: number): Vec2 {
  if (index <= 0) return { x: 0, z: 0 };
  const inner = 6;
  const outer = Math.max(1, capacity - inner - 1);
  const angle = index <= inner ? ((index - 1) / inner) * TAU : ((index - inner - 0.5) / outer) * TAU;
  const radius = index <= inner ? 1.18 : 2.03;
  return { x: Math.sin(angle) * radius, z: Math.cos(angle) * radius };
}

const ROOM_SHAPES = [
  { sx: 1, sz: 1.01, lobes: 3, phase: 0.2, wear: 0.025 },
  { sx: 1.12, sz: 0.88, lobes: 2, phase: 1.1, wear: 0.045 },
  { sx: 0.92, sz: 1.08, lobes: 4, phase: 2.4, wear: 0.035 },
  { sx: 1.08, sz: 0.96, lobes: 3, phase: 3.1, wear: 0.055 },
  { sx: 1.02, sz: 1.02, lobes: 5, phase: 4.2, wear: 0.055 },
  { sx: 0.92, sz: 1.08, lobes: 2, phase: 5.3, wear: 0.05 },
];

export function roomOutline(roomId: string, segments = 48): Vec2[] {
  const index = /^R([1-6])$/.test(roomId) ? Number(roomId[1]) - 1 : Math.abs([...roomId].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) | 0, 0)) % 6;
  const shape = ROOM_SHAPES[index];
  return Array.from({ length: segments }, (_, point) => {
    const angle = (point / segments) * TAU;
    const wear = 1 + Math.sin(angle * 7 + shape.phase) * shape.wear
      + Math.cos(angle * 11 - shape.phase) * shape.wear * 0.35;
    const lobe = 1 + Math.sin(angle * shape.lobes + shape.phase) * shape.wear * 0.7;
    return {
      x: Math.cos(angle) * TABLE.roomRadius * shape.sx * wear * lobe,
      z: Math.sin(angle) * TABLE.roomRadius * shape.sz * wear * lobe,
    };
  });
}

export function stableMembers<T extends { id: string }>(members: T[]): T[] {
  return members.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export interface CamPose { radius: number; height: number; look: Vec2; fov: number }

/** Fit the map inside the area between the reveal panel and action dock. */
export function defaultPose(aspect: number, roomCount: number): CamPose {
  const inner = roomCount > 10 ? Math.min(8, Math.floor(roomCount * 0.4)) : roomCount;
  const extent = roomCount === 6 ? 6.52 : roomCount > 10
    ? Math.max(ringRadius(inner) + SPACING, ringRadius(roomCount - inner))
    : ringRadius(inner);
  const scale = (extent + TABLE.roomRadius) / 9.05;
  const widthFit = Math.max(1, 0.82 / Math.max(aspect, 0.3));
  const distance = scale * widthFit;
  if (aspect < 0.93) return { radius: 10.8 * distance, height: 21.5 * distance, look: { x: 0, z: 2.3 }, fov: 64 };
  if (aspect > 2.1) return { radius: 11.7 * scale, height: 23 * scale, look: { x: 0, z: 2.1 }, fov: 53 };
  return { radius: 14.2 * scale, height: 19.9 * scale, look: { x: 0, z: 2.05 }, fov: 53 };
}

export function orbitPose(base: CamPose, azimuth: number, elevation: number, zoom: number) {
  const angle = Math.min(1.46, Math.max(0.48, elevation));
  const distance = Math.hypot(base.radius, base.height) * zoom;
  return {
    x: base.look.x + Math.sin(azimuth) * Math.cos(angle) * distance,
    y: 1.1 + Math.sin(angle) * distance,
    z: base.look.z + Math.cos(azimuth) * Math.cos(angle) * distance,
  };
}
