/**
 * 通用「找人判定」接口（shared/src/duel.ts）回归：
 *  - 候选人过滤：自己 / 淘汰 / 同一对手次数上限；
 *  - 自动兜底顺序：首选（伤害来源/击杀者）→ 血量最低 → 座位顺序；
 *  - serverRoll：不进交互，直接代掷并回调；
 *  - player：真人发起时交给引擎「选对手」，AI 自动挑。
 */

import { describe, it, expect, vi } from 'vitest';
import { duelCandidates, autoDuelTarget, requestDuel } from '../shared/src/duel.js';
import type { GameLike } from '../shared/src/chardef.js';
import type { PlayerId, SkillJudgeOptions } from '../shared/src/types.js';

function fakeGame(opts: {
  players: { id: string; hp?: number; alive?: boolean; type?: 'human' | 'local' | 'ai' }[];
  mode?: 'player' | 'serverRoll';
}) {
  const players: Record<string, unknown> = {};
  for (const p of opts.players) {
    players[p.id] = { id: p.id, name: p.id, hp: p.hp ?? 4, maxHp: 4, alive: p.alive ?? true, type: p.type ?? 'local' };
  }
  const judged: SkillJudgeOptions[] = [];
  const rolls: ('win' | 'lose' | 'tie')[] = [];
  const game = {
    players,
    playerIds: opts.players.map((p) => p.id),
    rules: { skillJudgeMode: opts.mode ?? 'player' },
    requestJudge: (o: SkillJudgeOptions) => { judged.push(o); },
    rollJudge: () => rolls.shift() ?? 'lose',
  } as unknown as GameLike;
  return { game, judged, rolls };
}

describe('找人判定：候选人', () => {
  it('排除自己与已淘汰者，并按同一对手次数上限过滤', () => {
    const { game } = fakeGame({
      players: [{ id: 'L' }, { id: 'B' }, { id: 'C' }, { id: 'D', alive: false }],
    });
    expect(duelCandidates(game, 'L')).toEqual(['B', 'C']);
    expect(duelCandidates(game, 'L', { perTargetLimit: 2, usedOn: { B: 2 } })).toEqual(['C']);
    expect(duelCandidates(game, 'L', { pool: ['D', 'B'] })).toEqual(['B']);
  });

  it('自动兜底：首选可用用首选；否则血量最低；seatOrder 按座位', () => {
    const { game } = fakeGame({
      players: [{ id: 'L' }, { id: 'B', hp: 4 }, { id: 'C', hp: 1 }],
    });
    expect(autoDuelTarget(game, 'L', { preferred: 'B' })).toBe('B');
    expect(autoDuelTarget(game, 'L', { preferred: 'D' })).toBe('C');
    expect(autoDuelTarget(game, 'L', { auto: 'seatOrder' })).toBe('B');
  });
});

describe('找人判定：发起', () => {
  it('真人 + player 模式：不立刻开判，交给引擎选对手', () => {
    const { game, judged } = fakeGame({ players: [{ id: 'L', type: 'human' }, { id: 'B' }] });
    const resolve = vi.fn();
    requestDuel(game, {
      kind: 'luge', label: '复活判定', owner: 'L', rounds: 3,
      policy: { ask: true }, resolve,
    });
    expect(judged).toHaveLength(1);
    expect(judged[0].opponent).toBeUndefined();
    expect(judged[0].targetPolicy?.ask).toBe(true);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('AI 发起：直接自动挑首选对手，不进交互', () => {
    const { game, judged } = fakeGame({ players: [{ id: 'L', type: 'ai' }, { id: 'B' }, { id: 'C', hp: 1 }] });
    requestDuel(game, {
      kind: 'bujiangwude', label: '不讲武德', owner: 'L', rounds: 5,
      policy: { ask: true, preferred: 'B' }, resolve: () => {},
    });
    expect(judged[0].opponent).toBe('B');
  });

  it('serverRoll：代掷全部局数并回调（平局不算胜局）', () => {
    const { game, judged, rolls } = fakeGame({
      players: [{ id: 'L', type: 'human' }, { id: 'B' }], mode: 'serverRoll',
    });
    rolls.push('win', 'lose', 'win');
    const resolve = vi.fn();
    requestDuel(game, {
      kind: 'luge', label: '复活判定', owner: 'L', rounds: 3,
      policy: { ask: true }, resolve,
    });
    expect(judged).toHaveLength(0); // 不进入出拳交互
    expect(resolve).toHaveBeenCalledWith(2, 3, 'win');
  });

  it('serverRoll + rerollTie：平局不计局数，重判到有效局', () => {
    const { game, rolls } = fakeGame({
      players: [{ id: 'L' }, { id: 'B' }], mode: 'serverRoll',
    });
    rolls.push('tie', 'win', 'win');
    const resolve = vi.fn();
    requestDuel(game, {
      kind: 'whip5', label: '五连鞭', owner: 'L', rounds: 2, rerollTie: true,
      policy: {}, resolve,
    });
    expect(resolve).toHaveBeenCalledWith(2, 2, 'win');
  });

  it('没有候选：走 onNoTarget，不创建判定', () => {
    const { game, judged } = fakeGame({ players: [{ id: 'L', type: 'human' }, { id: 'B', alive: false }] });
    const onNoTarget = vi.fn();
    requestDuel(game, {
      kind: 'luge', label: '复活判定', owner: 'L', rounds: 3,
      policy: { ask: true }, resolve: () => {}, onNoTarget,
    });
    expect(onNoTarget).toHaveBeenCalledOnce();
    expect(judged).toHaveLength(0);
  });

  it('同人上限会计入候选过滤（小撸哥对同一人最多 2 次）', () => {
    const { game } = fakeGame({ players: [{ id: 'L' }, { id: 'B' }, { id: 'C' }] });
    const cands = duelCandidates(game, 'L', { perTargetLimit: 2, usedOn: { B: 2 } });
    expect(cands).toEqual(['C']);
  });
});
