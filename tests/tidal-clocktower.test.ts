import { describe, expect, it } from 'vitest';
import { aiDecideActions } from '../server/src/ai.js';
import { Room } from '../server/src/room.js';
import { CHARACTERS } from '../shared/src/characters/index.js';
import { Game } from '../shared/src/engine.js';
import { parseMapConfig, TIDAL_MECHANICS, type TidalClocktowerMapConfig } from '../shared/src/map-config.js';
import type { MapBridge, TidalSupplyKind } from '../shared/src/map-state.js';
import { replayMatch } from '../shared/src/simulation.js';

const ALL_DIFFICULTIES = ['easy', 'normal', 'hard', 'expert'] as const;
const TOUGH_CHARACTERS = { ...CHARACTERS, default: { ...CHARACTERS.default, hp: 100 } };

function tidalConfig(overrides: Partial<TidalClocktowerMapConfig['mechanics']> = {}): TidalClocktowerMapConfig {
  return { id: 'tidal-clocktower', mechanics: { ...TIDAL_MECHANICS, ...overrides } };
}

function tidalGame(seed = 8, config = tidalConfig(), count = 3): Game {
  return new Game({
    seed, mapConfig: config, chars: TOUGH_CHARACTERS,
    players: Array.from({ length: count }, (_, index) => ({
      id: String.fromCharCode(65 + index), name: String.fromCharCode(65 + index), charId: 'default', type: 'local',
    })),
  });
}

function state(game: Game) { return game.mapSnapshot().mapState!; }

function tieRound(game: Game) {
  for (const id of game.aliveIds()) expect(game.submitThrow(id, 'rock').ok).toBe(true);
}

function makeActor(game: Game, actor: string) {
  for (const id of game.aliveIds()) expect(game.submitThrow(id, id === actor ? 'rock' : 'scissors').ok).toBe(true);
  expect(game.currentActor()).toBe(actor);
}

function bridge(game: Game, id: string | null): MapBridge {
  return game.mapSnapshot().mapTopology!.bridges.find(link => link.id === id)!;
}

function reachSupply(game: Game, kind: TidalSupplyKind) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const supply = state(game).supply;
    if (supply?.available && supply.kind === kind && supply.room !== state(game).steam?.room) {
      game.relocatePlayer('A', supply.room);
      return;
    }
    tieRound(game);
  }
  throw new Error(`No usable ${kind} supply in the test seed`);
}

describe('雾港潮汐钟楼', () => {
  it('验证地图配置和 2–10 人一一分房，旧地图存档 ID 仍可加载', () => {
    const config = tidalConfig({ steam: false });
    expect(parseMapConfig(config)).toEqual(config);
    expect(() => parseMapConfig({ id: config.id, mechanics: { weather: true } })).toThrow('地图机制配置无效');
    expect(() => parseMapConfig({ ...config, mechanics: { ...config.mechanics, steam: 'false' } })).toThrow('地图机制配置无效');
    expect(parseMapConfig(undefined)).toEqual({ id: 'floating-ruins', mechanics: { weather: true } });
    for (let count = 2; count <= 10; count++) {
      const game = tidalGame(1, config, count);
      const topology = game.mapSnapshot().mapTopology!;
      const spawn = game.playerIds.map(pid => game.players[pid].originRoom);
      expect(game.roomIds).toHaveLength(count);
      expect(topology.zones).toHaveLength(count);
      expect(new Set(spawn).size).toBe(count);
      expect(state(game).forecast.steamRoom).toBeNull();
    }
    const topology = tidalGame(1, config, 10).mapSnapshot().mapTopology!;
    expect(topology.bridges.map(link => link.kind).filter(kind => kind === 'ring')).toHaveLength(9);
    expect(topology.bridges.map(link => link.kind).filter(kind => kind === 'spoke')).toHaveLength(9);
    expect(topology.bridges.map(link => link.kind).filter(kind => kind === 'diagonal')).toHaveLength(2);
    expect(() => tidalGame(1, config, 11)).toThrow('房间最多 10 人');
    expect(new Game({
      seed: 1, mapId: 'floatingRuins', chars: CHARACTERS, players: [],
    }).snapshot()).toMatchObject({ mapId: 'floating-ruins', ruins: { weather: 'clear' } });
  });

  it('每轮只应用已公开的预告。地图随机独立，补给和核心沿相邻码头漂移', () => {
    const game = tidalGame();
    const same = tidalGame();
    const unrelated = tidalGame(19);
    expect(state(unrelated).forecast).not.toEqual(state(game).forecast);
    expect(state(game).steam).toBeNull();
    for (let round = 2; round <= 24; round++) {
      const before = game.mapSnapshot();
      const previous = before.mapState!;
      const next = previous.forecast;
      expect(next.round).toBe(round);
      same.rng.advance(round + 17);
      tieRound(game);
      tieRound(same);
      expect(game.mapSnapshot()).toEqual(same.mapSnapshot());
      expect(game.rng.drawCount).toBe(0);
      expect(game.mapSnapshot().mapRevision).toBeGreaterThan(before.mapRevision!);
      const active = state(game);
      expect(active.bridges.find(link => link.id === next.closeBridge)?.open).toBe(false);
      if (next.openDiagonal) expect(active.bridges.find(link => link.id === next.openDiagonal)?.open).toBe(true);
      else expect(next.openDiagonal).toBeNull();
      expect(active.bridges.find(link => link.id === next.surgeBridge)).toMatchObject({ open: true, surge: true });
      expect(active.steam?.room).toBe(next.steamRoom);
      expect(active.core?.room).toBe(next.coreRoom);
      const ringAdjacent = (from: string, to: string) => before.mapTopology!.bridges.some(link => link.kind === 'ring'
        && ((link.from === from && link.to === to) || (link.to === from && link.from === to)));
      if (round > 2) expect(ringAdjacent(previous.core!.room, active.core!.room)).toBe(true);
      if (next.supply) {
        expect(active.supply).toEqual({ ...next.supply, available: true });
        expect(ringAdjacent(previous.supply!.room, active.supply!.room)).toBe(true);
      } else {
        expect(active.supply).toEqual(previous.supply);
        expect(active.forecast.supply).not.toBeNull();
      }
      expect(active.dangerRooms).toEqual(next.newDangerRoom ? [...previous.dangerRooms, next.newDangerRoom] : previous.dangerRooms);
      expect(active.dangerRooms).toHaveLength(round < 12 ? 0 : Math.min(game.roomIds.length, Math.floor((round - 12) / 2) + 1));
    }
  });

  it('拒绝封桥移动且维持行动权，快照只列开放桥可达的目标', () => {
    const game = tidalGame();
    const link = bridge(game, state(game).forecast.closeBridge);
    game.relocatePlayer('A', link.from);
    tieRound(game);
    makeActor(game, 'A');
    const madeAvailable = game.snapshot().legalMoves!;
    expect(madeAvailable).not.toContain(link.to);
    const before = game.mapSnapshot();
    expect(game.submitAction('A', { type: 'move', room: link.to })).toMatchObject({ ok: false, error: expect.stringMatching(/封闭/) });
    expect(game.mapSnapshot()).toEqual(before);
    expect(game.currentActor()).toBe('A');
    expect(game.submitAction('A', { type: 'move', room: madeAvailable[0] }).ok).toBe(true);
    expect(game.players.A.room).toBe(madeAvailable[0]);
    expect(game.stats.A.actions).toBe(1);
  });

  it.each([
    ['skip', 1, 1],
    ['braceSteam', 0, 1],
    ['ventSteam', 0, 0],
  ] as const)('回合末喷汽允许 %s，应对只影响本轮, 按位置结算', (action, lostA, lostB) => {
    const game = tidalGame(8, tidalConfig({ movingCore: false }));
    const dock = state(game).forecast.steamRoom!;
    game.relocatePlayer('A', dock);
    game.relocatePlayer('B', dock);
    game.players.B.hidden = true;
    tieRound(game);
    expect(game.players.A.hp).toBe(100);
    makeActor(game, 'A');
    expect(game.snapshot().mapActions?.map(mapAction => mapAction.key)).toEqual(expect.arrayContaining(['ventSteam', 'braceSteam']));
    expect(game.submitAction('A', { type: 'repairTidalBridge' }).ok).toBe(false);
    expect(game.submitAction('A', { type: action }).ok).toBe(true);
    expect(game.players.A.hp).toBe(100 - lostA);
    expect(game.players.B.hp).toBe(100 - lostB);
    expect(state(game).steam).toMatchObject({ vented: false, braced: [] });
  });

  it('攻击强化只用于第一次有效攻击，涌浪只加成桥两端的跨区攻击', () => {
    const game = tidalGame(8, tidalConfig({ movingCore: false, steam: false }));
    reachSupply(game, 'attack');
    makeActor(game, 'A');
    expect(game.submitAction('A', { type: 'collectTidalSupply' }).ok).toBe(true);
    const surge = bridge(game, state(game).bridges.find(link => link.surge)!.id);
    game.relocatePlayer('A', surge.from);
    game.relocatePlayer('B', surge.to);
    const attack = { source: 'A', target: 'B', amount: 1, dtype: 'physical', isAttack: true } as const;
    game.players.B.hidden = true;
    expect(game.applyDamage({ ...attack }).missed).toBe(true);
    expect(state(game).charges.A).toEqual(['attack']);
    game.players.B.hidden = false;
    expect(game.applyDamage({ ...attack }).amount).toBe(2);
    expect(state(game).charges.A).toBeUndefined();
    expect(game.applyDamage({ ...attack }).amount).toBe(1.5);
    game.relocatePlayer('B', surge.from);
    expect(game.applyDamage({ ...attack }).amount).toBe(1);
  });

  it('防喷汽一次性充能会消耗，修桥充能可改变公开的下一轮通路', () => {
    const shieldGame = tidalGame(8, tidalConfig({ movingCore: false, dangerousZones: false }));
    reachSupply(shieldGame, 'shield');
    makeActor(shieldGame, 'A');
    expect(shieldGame.submitAction('A', { type: 'collectTidalSupply' }).ok).toBe(true);
    expect(state(shieldGame).charges.A).toEqual(['shield']);
    shieldGame.relocatePlayer('A', state(shieldGame).steam!.room);
    const shieldedHp = shieldGame.players.A.hp;
    tieRound(shieldGame);
    expect(shieldGame.players.A.hp).toBe(shieldedHp);
    expect(state(shieldGame).charges.A).toBeUndefined();

    const repairGame = tidalGame(8, tidalConfig({ steam: false, movingCore: false }));
    reachSupply(repairGame, 'repair');
    makeActor(repairGame, 'A');
    expect(repairGame.submitAction('A', { type: 'collectTidalSupply' }).ok).toBe(true);
    expect(state(repairGame).charges.A).toEqual(['repair']);
    const link = bridge(repairGame, state(repairGame).forecast.closeBridge);
    repairGame.relocatePlayer('A', link.from);
    makeActor(repairGame, 'A');
    expect(aiDecideActions(repairGame, 'A')).toContainEqual({ type: 'repairTidalBridge' });
    expect(repairGame.submitAction('A', { type: 'repairTidalBridge' }).ok).toBe(true);
    expect(state(repairGame).charges.A).toBeUndefined();
    expect(repairGame.isMoveBlocked('A', link.to)).toBe(false);
    expect(state(repairGame).bridges.find(item => item.id === link.id)).toMatchObject({ repaired: true });
  });

  it('核心由在场玩家持有，离开或淘汰会交给其他人，双向调整伤害', () => {
    const game = tidalGame(8, tidalConfig({ steam: false }));
    const room = state(game).core!.room;
    game.relocatePlayer('C', 'dock-n');
    game.relocatePlayer('B', room);
    game.relocatePlayer('A', room);
    const before = game.mapSnapshot();
    expect(before.mapState?.core?.holder).toBe('B');
    expect(game.applyDamage({ target: 'A', source: 'B', dtype: 'physical', isAttack: true, amount: 1 }).amount).toBe(1.5);
    expect(game.applyDamage({ target: 'B', source: 'A', dtype: 'physical', isAttack: true, amount: 1 }).amount).toBe(1.5);
    game.eliminate('B', 'test');
    expect(state(game).core?.holder).toBe('A');
    expect(game.mapSnapshot().mapRevision).toBeGreaterThan(before.mapRevision!);
    expect(before.mapState?.core?.holder).toBe('B');
    game.relocatePlayer('A', 'dock-n');
    expect(state(game).core?.holder).toBeNull();
  });

  it('危险区第 11 轮预警，第 12 轮末同时结算，可令最后两人同归淘汰', () => {
    const game = tidalGame(8, tidalConfig({ steam: false, movingCore: false }), 2);
    while (game.roundNo < 11) tieRound(game);
    const room = state(game).forecast.newDangerRoom!;
    expect(state(game).dangerRooms).toEqual([]);
    for (const pid of game.aliveIds()) {
      game.relocatePlayer(pid, room);
      game.players[pid].hp = 1;
    }
    tieRound(game);
    expect(game.aliveIds()).toHaveLength(2);
    expect(state(game).dangerRooms).toEqual([room]);
    tieRound(game);
    expect(game.isOver()).toBe(true);
    expect(game.aliveIds()).toEqual([]);
    expect(game.winner).toBeNull();
  });

  it('四档 AI 优先选择安全通路和可用补给，再尝试角色行动', () => {
    const game = tidalGame(8, tidalConfig({ movingCore: false }));
    reachSupply(game, 'attack');
    makeActor(game, 'A');
    for (const level of ALL_DIFFICULTIES) {
      expect(aiDecideActions(game, 'A', level)[0]).toEqual({ type: 'collectTidalSupply' });
    }
    expect(game.submitAction('A', { type: 'collectTidalSupply' }).ok).toBe(true);

    const escape = tidalGame(8, tidalConfig({ movingCore: false }));
    while (!state(escape).steam) tieRound(escape);
    const steamRoom = state(escape).steam!.room;
    escape.relocatePlayer('A', steamRoom);
    makeActor(escape, 'A');
    for (const level of ALL_DIFFICULTIES) {
      const choice = aiDecideActions(escape, 'A', level)[0];
      expect(choice.type).toBe('move');
      expect(escape.snapshot().legalMoves).toContain(choice.room);
      expect(choice.room).not.toBe(steamRoom);
    }
  });

  it('公开回放帧与权威地图一致，完整重演保留地图机制、修订和随机结果', () => {
    const room = new Room('TIDE', { map: tidalConfig({ steam: false }), turnTimeoutMs: 0, submitTimeoutMs: 0 });
    try {
      const a = room.addSeat('A', 'default', 'local').playerId;
      const b = room.addSeat('B', 'default', 'local').playerId;
      expect(room.start(8).ok).toBe(true);
      const initial = room.currentReplay()!.frames[0];
      expect(initial.mapState?.forecast.round).toBe(2);
      room.submitThrow(a, 'rock');
      room.submitThrow(b, 'scissors');
      expect(room.submitAction(a, { type: 'move', room: 'lighthouse' }).ok).toBe(true);
      const live = room.currentReplay()!.frames.at(-1)!;
      expect(live).toMatchObject(room.game!.mapSnapshot());
      expect(live.mapRevision).toBeGreaterThan(initial.mapRevision!);
      expect(initial.mapState?.core?.holder).toBe(b);
      room.removeParticipants([b], 'left');
      const record = room.replays[0];
      expect(record.frames.at(-1)).toMatchObject(room.game!.mapSnapshot());
      expect(record.simulation?.setup.mapConfig).toEqual(tidalConfig({ steam: false }));
      expect(replayMatch(record.simulation!).snapshot()).toEqual(room.game!.snapshot());
    } finally {
      room.dispose();
    }
  });
});
