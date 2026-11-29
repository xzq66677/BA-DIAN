import type { RuinsConditions } from './floating-ruins.js';
import type { BattleMapId } from './map-config.js';
import type { ExtraActionView, PlayerId, RoomId } from './types.js';

export interface MapZone {
  id: RoomId;
  label: string;
}

export interface MapBridge {
  id: string;
  from: RoomId;
  to: RoomId;
  kind: 'ring' | 'spoke' | 'diagonal';
}

/** Stable zone and bridge IDs are also the attachment points for map assets. */
export interface MapTopology {
  zones: readonly MapZone[];
  bridges: readonly MapBridge[];
}

export type TidalSupplyKind = 'attack' | 'repair' | 'shield';

export const TIDAL_SUPPLY_NAMES: Record<TidalSupplyKind, string> = {
  attack: '攻击强化',
  repair: '修桥充能',
  shield: '防喷汽充能',
};

export interface TidalSupply {
  room: RoomId;
  kind: TidalSupplyKind;
}

export interface TidalForecast {
  round: number;
  closeBridge: string | null;
  openDiagonal: string | null;
  reinforced: boolean;
  steamRoom: RoomId | null;
  supply: TidalSupply | null;
  coreRoom: RoomId | null;
  surgeBridge: string | null;
  newDangerRoom: RoomId | null;
}

export interface TidalMapState {
  kind: 'tidal-clocktower';
  bridges: { id: string; open: boolean; repaired: boolean; surge: boolean }[];
  steam: { room: RoomId; vented: boolean; braced: PlayerId[] } | null;
  supply: (TidalSupply & { available: boolean }) | null;
  charges: Partial<Record<PlayerId, TidalSupplyKind[]>>;
  core: { room: RoomId; holder: PlayerId | null } | null;
  dangerRooms: RoomId[];
  forecast: TidalForecast;
}

/** Public map projection shared by live snapshots, reconnects and replay frames. */
export interface MapSnapshotFields {
  mapId?: BattleMapId;
  mapRevision?: number;
  mapTopology?: MapTopology;
  mapState?: TidalMapState;
  mapActions?: ExtraActionView[];
  /** Reachable destinations for the current actor's ordinary movement. */
  legalMoves?: RoomId[];
  ruins?: RuinsConditions;
}

export function mapZoneLabel(topology: MapTopology | undefined, room: RoomId): string {
  return topology?.zones.find(zone => zone.id === room)?.label ?? room;
}
