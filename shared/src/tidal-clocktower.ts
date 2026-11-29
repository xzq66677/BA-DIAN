import type { TidalClocktowerMapConfig } from './map-config.js';
import {
  TIDAL_SUPPLY_NAMES, mapZoneLabel, type MapBridge, type MapSnapshotFields, type MapTopology,
  type TidalForecast, type TidalSupply, type TidalSupplyKind,
} from './map-state.js';
import type { BattleMap, MapAction, MapGame, MapLayout } from './maps.js';
import { MAX_ROOM_SEATS } from './room-limits.js';
import { RNG } from './rng.js';
import type { ActionRequest, DamageRequest, PlayerId, PlayerState, RoomId } from './types.js';

const LIGHTHOUSE = 'lighthouse';
const DOCK_IDS = ['dock-n', 'dock-ne', 'dock-se', 'dock-s', 'dock-sw', 'dock-nw'] as const;
const DOCK_NAMES = ['北码头', '东北码头', '东南码头', '南码头', '西南码头', '西北码头'];

function dockId(index: number): RoomId {
  return DOCK_IDS[index] ?? `dock-${index + 1}`;
}

function dockName(index: number): string {
  return DOCK_NAMES[index] ?? `码头 ${index + 1}`;
}

export function createTidalTopology(playerCount: number): MapTopology {
  const count = Math.max(1, Math.min(MAX_ROOM_SEATS, playerCount));
  const docks = Array.from({ length: count - 1 }, (_, index) => dockId(index));
  const bridges: MapBridge[] = docks.map((dock, index) => ({
    id: `spoke-${index + 1}`, from: LIGHTHOUSE, to: dock, kind: 'spoke',
  }));
  if (docks.length === 2) {
    bridges.push({ id: 'ring-1', from: docks[0], to: docks[1], kind: 'ring' });
  } else if (docks.length > 2) {
    docks.forEach((dock, index) => bridges.push({
      id: `ring-${index + 1}`, from: dock, to: docks[(index + 1) % docks.length], kind: 'ring',
    }));
  }
  if (docks.length >= 4) {
    const opposite = Math.floor(docks.length / 2);
    bridges.push(
      { id: 'diagonal-1', from: docks[0], to: docks[opposite], kind: 'diagonal' },
      { id: 'diagonal-2', from: docks[1], to: docks[opposite + 1], kind: 'diagonal' },
    );
  }
  return {
    zones: [
      { id: LIGHTHOUSE, label: '灯塔核心' },
      ...docks.map((id, index) => ({ id, label: dockName(index) })),
    ],
    bridges,
  };
}

function spawnOrder(topology: MapTopology): RoomId[] {
  const docks = topology.zones.filter(zone => zone.id !== LIGHTHOUSE).map(zone => zone.id);
  const ordered: RoomId[] = [];
  for (let index = 0; index < Math.ceil(docks.length / 2); index++) {
    ordered.push(docks[index]);
    const opposite = docks.length - 1 - index;
    if (opposite !== index) ordered.push(docks[opposite]);
  }
  ordered.push(LIGHTHOUSE);
  return ordered;
}
const SUPPLY_KINDS = ['attack', 'repair', 'shield'] as const;
const FIRST_DANGER_ROUND = 12;
const DANGER_INTERVAL = 2;
const STEAM_DAMAGE = 1;
const DANGER_DAMAGE = 1;
const CORE_BONUS = 0.5;
const SURGE_BONUS = 0.5;
const SUPPLY_BONUS = 0.5;
const VENT = 'ventSteam';
const BRACE = 'braceSteam';
const COLLECT = 'collectTidalSupply';
const REPAIR = 'repairTidalBridge';

function baseline(round: number): TidalForecast {
  return {
    round, closeBridge: null, openDiagonal: null, reinforced: false, steamRoom: null,
    supply: null, coreRoom: null, surgeBridge: null, newDangerRoom: null,
  };
}

function otherEnd(bridge: MapBridge, room: RoomId): RoomId | undefined {
  if (bridge.from === room) return bridge.to;
  if (bridge.to === room) return bridge.from;
}

function adjacentDocks(topology: MapTopology, room: RoomId): readonly RoomId[] {
  const docks = topology.zones.filter(zone => zone.id !== LIGHTHOUSE).map(zone => zone.id);
  if (!docks.includes(room)) return docks;
  return topology.bridges.flatMap(bridge => {
    if (bridge.kind !== 'ring') return [];
    if (bridge.from === room) return [bridge.to];
    if (bridge.to === room) return [bridge.from];
    return [];
  });
}

export class TidalClocktower implements BattleMap {
  readonly id = 'tidal-clocktower';
  readonly layout: MapLayout;
  readonly actions = new Map<string, MapAction>();
  private readonly rng: RNG;
  private readonly topology: MapTopology;
  private readonly bridges: readonly MapBridge[];
  private readonly normalBridges: readonly MapBridge[];
  private readonly diagonals: readonly MapBridge[];
  private readonly docks: readonly RoomId[];
  private readonly mechanics: TidalClocktowerMapConfig['mechanics'];
  private readonly danger = new Set<RoomId>();
  private readonly braced = new Set<PlayerId>();
  private readonly charges = new Map<PlayerId, Set<TidalSupplyKind>>();
  private revision = 0;
  private active = baseline(1);
  private forecast = baseline(1);
  private coreRoom: RoomId | null = null;
  private coreHolder: PlayerId | null = null;
  private steamVented = false;
  private supply: (TidalSupply & { available: boolean }) | null = null;
  private lastDriftRound = 1;

  constructor(seed: number, playerCount: number, config: TidalClocktowerMapConfig) {
    if (playerCount > MAX_ROOM_SEATS) throw new Error(`房间最多 ${MAX_ROOM_SEATS} 人`);
    this.topology = createTidalTopology(playerCount);
    this.bridges = this.topology.bridges;
    this.normalBridges = this.bridges.filter(bridge => bridge.kind !== 'diagonal');
    this.diagonals = this.bridges.filter(bridge => bridge.kind === 'diagonal');
    this.docks = this.topology.zones.filter(zone => zone.id !== LIGHTHOUSE).map(zone => zone.id);
    const spawn = spawnOrder(this.topology);
    this.layout = {
      rooms: this.topology.zones.map(zone => zone.id),
      spawn: Array.from({ length: playerCount }, (_, index) => spawn[index]),
    };
    this.rng = new RNG((seed ^ 0x54494445) >>> 0);
    this.mechanics = { ...config.mechanics };
    if (this.mechanics.movingCore) this.coreRoom = LIGHTHOUSE;
    if (this.mechanics.driftingSupplies) this.supply = { room: this.docks[0] ?? LIGHTHOUSE, kind: 'attack', available: true };
    this.registerActions();
  }

  legalMoves(from: RoomId): RoomId[] {
    return this.bridges.flatMap(bridge => {
      const room = otherEnd(bridge, from);
      return room && this.isOpen(bridge, this.active) ? [room] : [];
    });
  }

  movementError(from: RoomId, to: RoomId): string | undefined {
    const bridge = this.bridges.find(link => otherEnd(link, from) === to);
    if (!bridge) return '该区域没有直达桥梁，请选择相邻区域';
    if (!this.isOpen(bridge, this.active)) return '这座桥本回合封闭，请选择其他路线';
  }

  private isOpen(bridge: MapBridge, round: TidalForecast): boolean {
    if (bridge.kind === 'diagonal') return !this.mechanics.tideGates || round.openDiagonal === bridge.id;
    return round.closeBridge !== bridge.id || round.reinforced;
  }

  advance(game: MapGame): string[] {
    if (game.roundNo !== this.forecast.round) return [];
    this.active = this.forecast;
    this.braced.clear();
    this.steamVented = false;
    if (this.active.coreRoom) this.coreRoom = this.active.coreRoom;
    if (this.active.supply) {
      this.supply = { ...this.active.supply, available: true };
      this.lastDriftRound = game.roundNo;
    }
    if (this.active.newDangerRoom) this.danger.add(this.active.newDangerRoom);
    this.syncPlayers(game);
    this.forecast = this.forecastRound(game.roundNo + 1);
    this.revision++;
    return this.active.newDangerRoom
      ? [`潮雾进入 ${mapZoneLabel(this.topology, this.active.newDangerRoom)}，留在危险区会在回合末受伤。`]
      : [];
  }

  private pick<T>(items: readonly T[]): T | undefined {
    return items.length ? this.rng.pick(items) : undefined;
  }

  private forecastRound(round: number): TidalForecast {
    const forecast = baseline(round);
    if (this.mechanics.tideGates) {
      forecast.closeBridge = this.pick(this.normalBridges.filter(bridge => bridge.id !== this.active.closeBridge))?.id ?? null;
      forecast.openDiagonal = this.pick(this.diagonals.filter(bridge => bridge.id !== this.active.openDiagonal))?.id ?? null;
    }
    if (this.mechanics.steam) forecast.steamRoom = this.pick(this.docks) ?? null;
    if (this.supply && (round - this.lastDriftRound >= 2 || this.rng.int(2) === 0)) {
      const room = this.pick(adjacentDocks(this.topology, this.supply.room));
      if (room) forecast.supply = { room, kind: this.rng.pick(SUPPLY_KINDS) };
    }
    if (this.coreRoom) forecast.coreRoom = this.pick(adjacentDocks(this.topology, this.coreRoom)) ?? null;
    if (this.mechanics.surgeBridge) {
      forecast.surgeBridge = this.pick(this.bridges.filter(bridge => this.isOpen(bridge, forecast)))?.id ?? null;
    }
    if (this.mechanics.dangerousZones && round >= FIRST_DANGER_ROUND && (round - FIRST_DANGER_ROUND) % DANGER_INTERVAL === 0) {
      const docks = this.docks.filter(room => !this.danger.has(room));
      forecast.newDangerRoom = this.pick(docks) ?? (this.danger.has(LIGHTHOUSE) ? null : LIGHTHOUSE);
    }
    return forecast;
  }

  syncPlayers(game: MapGame): void {
    let changed = false;
    for (const pid of this.charges.keys()) {
      if (!game.players[pid]?.alive) changed = this.charges.delete(pid) || changed;
    }
    for (const pid of this.braced) {
      if (!game.players[pid]?.alive) changed = this.braced.delete(pid) || changed;
    }
    const occupants = this.coreRoom ? game.roomMembers(this.coreRoom) : [];
    if (!this.coreHolder || !occupants.includes(this.coreHolder)) {
      const holder = occupants[0] ?? null;
      changed ||= holder !== this.coreHolder;
      this.coreHolder = holder;
    }
    if (changed) this.revision++;
  }

  snapshot(): Pick<MapSnapshotFields, 'mapRevision' | 'mapTopology' | 'mapState'> {
    return {
      mapRevision: this.revision,
      mapTopology: { zones: this.topology.zones.map(zone => ({ ...zone })), bridges: this.bridges.map(bridge => ({ ...bridge })) },
      mapState: {
        kind: this.id,
        bridges: this.bridges.map(bridge => ({
          id: bridge.id, open: this.isOpen(bridge, this.active),
          repaired: this.active.closeBridge === bridge.id && this.active.reinforced,
          surge: this.active.surgeBridge === bridge.id,
        })),
        steam: this.active.steamRoom
          ? { room: this.active.steamRoom, vented: this.steamVented, braced: [...this.braced] } : null,
        supply: this.supply && { ...this.supply },
        charges: Object.fromEntries([...this.charges].map(([pid, kinds]) => [pid, [...kinds]])),
        core: this.coreRoom ? { room: this.coreRoom, holder: this.coreHolder } : null,
        dangerRooms: [...this.danger],
        forecast: { ...this.forecast, supply: this.forecast.supply && { ...this.forecast.supply } },
      },
    };
  }

  settleRoundEnd(game: MapGame): void {
    const steamRoom = this.active.steamRoom;
    if (steamRoom && !this.steamVented) {
      const groupId = game.nextGroupId();
      for (const pid of game.aliveIds().filter(pid => game.players[pid].room === steamRoom)) {
        if (this.braced.has(pid) || this.consumeCharge(pid, 'shield')) {
          game.log('state', `${game.players[pid].name} 挡住了喷汽。`);
          continue;
        }
        game.applyDamage({ target: pid, amount: STEAM_DAMAGE, dtype: 'special', aoe: true, noReflect: true, tag: '喷汽', groupId });
      }
    }
    const exposed = game.aliveIds().filter(pid => this.danger.has(game.players[pid].room));
    if (exposed.length) {
      const groupId = game.nextGroupId();
      for (const pid of exposed) {
        game.applyDamage({ target: pid, amount: DANGER_DAMAGE, dtype: 'special', aoe: true, noReflect: true, tag: '潮雾', groupId });
      }
    }
  }

  damageModifier(game: MapGame, request: Readonly<DamageRequest>): number {
    if (!(request.amount > 0)) return request.amount;
    const { source, target } = request;
    let amount = request.amount + (target === this.coreHolder ? CORE_BONUS : 0);
    if (!request.isAttack || request.reflected || !source || source === target || !game.players[source]?.alive) return amount;
    if (source === this.coreHolder) amount += CORE_BONUS;
    if (this.consumeCharge(source, 'attack')) amount += SUPPLY_BONUS;
    const bridge = this.bridges.find(link => link.id === this.active.surgeBridge);
    if (bridge && otherEnd(bridge, game.players[source].room) === game.players[target].room) amount += SURGE_BONUS;
    return amount;
  }

  actionCandidates(game: MapGame, actor: PlayerState): ActionRequest[] {
    const canUse = (key: string) => this.actions.has(key) && !this.actions.get(key)?.unavailableReason(actor);
    const currentRisk = (room: RoomId) => Number(this.danger.has(room)) + Number(
      !this.steamVented && room === this.active.steamRoom && !this.hasCharge(actor.id, 'shield'),
    );
    const nextRisk = (room: RoomId) => Number(this.danger.has(room) || this.forecast.newDangerRoom === room)
      + Number(this.forecast.steamRoom === room && !this.hasCharge(actor.id, 'shield'));
    const moves = this.legalMoves(actor.room).sort((a, b) => currentRisk(a) - currentRisk(b)
      || nextRisk(a) - nextRisk(b) || game.roomMembers(a).length - game.roomMembers(b).length);
    const danger = currentRisk(actor.room);
    const candidates: ActionRequest[] = [];
    if (danger) {
      candidates.push(...moves
        .filter(room => currentRisk(room) < danger)
        .map(room => ({ type: 'move', room })));
      if (canUse(BRACE)) candidates.push({ type: BRACE });
      if (canUse(VENT)) candidates.push({ type: VENT });
      return candidates;
    }
    if (canUse(COLLECT)) candidates.push({ type: COLLECT });
    if (canUse(REPAIR)) candidates.push({ type: REPAIR });
    candidates.push(...moves
      .filter(room => nextRisk(room) < nextRisk(actor.room))
      .map(room => ({ type: 'move', room })));
    const supply = this.forecast.supply ?? (this.supply?.available ? this.supply : null);
    if (supply && !this.hasCharge(actor.id, supply.kind) && moves.includes(supply.room)
      && !currentRisk(supply.room) && !nextRisk(supply.room)) {
      candidates.push({ type: 'move', room: supply.room });
    }
    return candidates;
  }

  private hasCharge(pid: PlayerId, kind: TidalSupplyKind): boolean {
    return this.charges.get(pid)?.has(kind) ?? false;
  }

  private consumeCharge(pid: PlayerId, kind: TidalSupplyKind): boolean {
    const supply = this.charges.get(pid);
    if (!supply?.delete(kind)) return false;
    if (!supply.size) this.charges.delete(pid);
    this.revision++;
    return true;
  }

  private exposedToSteam(actor: PlayerState): boolean {
    return actor.room === this.active.steamRoom && !this.steamVented;
  }

  private repairTarget(room: RoomId): TidalForecast | undefined {
    // Reinforcing the forecast lets the player use that route on their next turn.
    return [this.forecast, this.active].find(round => !round.reinforced
      && this.normalBridges.some(bridge => bridge.id === round.closeBridge && otherEnd(bridge, room)));
  }

  private registerActions(): void {
    if (this.mechanics.steam) {
      this.addAction(VENT, '排汽', '排空本区域的喷汽，保护回合末留在此处的玩家。',
        actor => this.exposedToSteam(actor) ? undefined : '当前区域没有待排放的蒸汽',
        actor => {
          this.steamVented = true;
          return `${actor.name} 排空了 ${mapZoneLabel(this.topology, actor.room)} 的蒸汽。`;
        });
      this.addAction(BRACE, '格挡喷汽', '挡住本回合末的一次喷汽。',
        actor => this.exposedToSteam(actor) && !this.braced.has(actor.id) ? undefined : '当前无需格挡喷汽',
        actor => {
          this.braced.add(actor.id);
          return `${actor.name} 准备格挡喷汽。`;
        });
    }
    if (this.mechanics.driftingSupplies) {
      this.addAction(COLLECT, '领取补给', '领取本区域的漂移补给。每种充能可持有一份。',
        actor => this.collectible(actor) ? undefined : '当前区域没有可领取的补给，或已持有同种充能',
        actor => {
          const supply = this.supply!;
          supply.available = false;
          const charges = this.charges.get(actor.id) ?? new Set<TidalSupplyKind>();
          charges.add(supply.kind);
          this.charges.set(actor.id, charges);
          return `${actor.name} 领取了${TIDAL_SUPPLY_NAMES[supply.kind]}。`;
        });
    }
    if (this.mechanics.tideGates && this.mechanics.driftingSupplies) {
      this.addAction(REPAIR, '修桥', '消耗修桥充能。优先加固本区下一轮的潮门，也可修复本轮关闭的潮门。',
        actor => actor.char.inTower !== true && this.hasCharge(actor.id, 'repair') && this.repairTarget(actor.room)
          ? undefined : '需要修桥充能，并位于本轮或下轮潮门的一端',
        actor => {
          const round = this.repairTarget(actor.room)!;
          round.reinforced = true;
          this.consumeCharge(actor.id, 'repair');
          return `${actor.name} 修好了第 ${round.round} 回合的潮门。`;
        });
    }
  }

  private collectible(actor: PlayerState): boolean {
    return !!this.supply?.available && this.supply.room === actor.room && actor.char.inTower !== true
      && !this.hasCharge(actor.id, this.supply.kind);
  }

  private addAction(
    key: string, label: string, desc: string, unavailableReason: MapAction['unavailableReason'],
    perform: (actor: PlayerState) => string,
  ): void {
    this.actions.set(key, {
      label, desc, unavailableReason,
      execute: actor => {
        const error = unavailableReason(actor);
        if (error) return { ok: false, error };
        const note = perform(actor);
        this.revision++;
        return { ok: true, note };
      },
    });
  }
}
