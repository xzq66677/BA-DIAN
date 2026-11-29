import type { GameLike } from './chardef.js';
import { canOpenSluice, FloatingRuins } from './floating-ruins.js';
import { TIDAL_MECHANICS, type BattleMapId, type MapConfig, type TidalClocktowerMapConfig } from './map-config.js';
import type { MapSnapshotFields } from './map-state.js';
import { TidalClocktower } from './tidal-clocktower.js';
import type { ActionRequest, ActionResult, DamageRequest, PlayerState, RoomId } from './types.js';

export interface MapLayout {
  rooms: RoomId[];
  spawn: RoomId[];
}

export interface MapAction {
  label: string;
  desc: string;
  unavailableReason(actor: PlayerState): string | undefined;
  execute(actor: PlayerState, request: ActionRequest): ActionResult & { note?: string };
}

export type MapGame = Pick<GameLike, 'roundNo' | 'players' | 'aliveIds' | 'roomMembers' | 'applyDamage' | 'log' | 'nextGroupId'>;

export interface BattleMap {
  id: BattleMapId;
  layout: MapLayout;
  legalMoves?(from: RoomId): readonly RoomId[];
  movementError?(from: RoomId, to: RoomId): string | undefined;
  advance?(game: MapGame): string[];
  settleRoundEnd?(game: MapGame): void;
  damageModifier?(game: MapGame, request: Readonly<DamageRequest>): number;
  syncPlayers?(game: MapGame): void;
  snapshot?(): Omit<MapSnapshotFields, 'mapId' | 'mapActions' | 'legalMoves'>;
  actionCandidates?(game: MapGame, actor: PlayerState): readonly ActionRequest[];
  actions?: ReadonlyMap<string, MapAction>;
}

export function mapMovementError(map: BattleMap, from: RoomId, to: RoomId): string | undefined {
  return map.movementError?.(from, to)
    ?? (map.legalMoves && !map.legalMoves(from).includes(to) ? '该区域当前无法到达' : undefined);
}

function numberedRooms(playerCount: number): MapLayout {
  const spawn = Array.from({ length: playerCount }, (_, i) => `R${i + 1}`);
  return { rooms: [...spawn], spawn };
}

export const MAPS = {
  classic(_seed: number, playerCount: number): BattleMap {
    return { id: 'classic', layout: numberedRooms(playerCount) };
  },
  'floating-ruins'(seed: number, playerCount: number, weather = true): BattleMap {
    const layout = numberedRooms(playerCount);
    if (!weather) return { id: 'floating-ruins', layout };
    const ruins = new FloatingRuins(seed);
    let revision = 1;
    return {
      id: 'floating-ruins',
      layout,
      advance({ roundNo }) {
        if (roundNo === 1) return [];
        revision++;
        return ruins.advance(roundNo, layout.rooms);
      },
      snapshot: () => ({ mapRevision: revision, ruins: ruins.snapshot() }),
      movementError: (from, to) => ruins.blocksEntry(from, to) ? `${to} 泥潭封路，下回合恢复通行` : undefined,
      actions: new Map([['openSluice', {
        label: '开启泄水闸',
        desc: '排空本区积水，解除下一回合的泥潭预警。',
        unavailableReason: ({ room }) => canOpenSluice(ruins.snapshot(), room)
          ? undefined : '只有积水预警区域的玩家可开启泄水闸',
        execute({ name, room }) {
          if (!ruins.openSluice(room)) return { ok: false, error: '只有积水预警房间的玩家可开启泄水闸' };
          revision++;
          return { ok: true, note: `${name} 开启 ${room} 的泄水闸，积水排入云海，泥潭预警解除。` };
        },
      }]]),
    };
  },
  'tidal-clocktower'(seed: number, playerCount: number, config?: TidalClocktowerMapConfig): BattleMap {
    return new TidalClocktower(seed, playerCount, config ?? { id: 'tidal-clocktower', mechanics: TIDAL_MECHANICS });
  },
};

/** Accept the map ID already stored in older simulation transcripts. */
export type MapId = BattleMapId | 'floatingRuins';

export function createBattleMap(seed: number, count: number, id: MapId, config?: MapConfig): BattleMap {
  if (config?.id === 'floating-ruins') return MAPS[config.id](seed, count, config.mechanics.weather);
  if (config?.id === 'tidal-clocktower') return MAPS[config.id](seed, count, config);
  const key = id === 'floatingRuins' ? 'floating-ruins' : id;
  return Object.hasOwn(MAPS, key) ? MAPS[key](seed, count) : MAPS.classic(seed, count);
}
