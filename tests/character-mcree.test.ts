/**
 * 麦克雷（《拔典2》第 13 页）规则回归
 *
 * 覆盖：
 *  - 血 3 / 攻 2；左轮 3 格（2 攻击弹 + 1 治疗弹）初始空；
 *  - 装弹、远程 2 伤（可打同房间）、每局普攻 ≤ 2 次、空仓不能开枪；
 *  - 翻滚换位并装弹；治疗子弹回满；
 *  - 被动：敌人进入房间时眩晕 1 回合（下回合无法行动）；
 *  - 连续赢 2 回合后可发动「午时已到」：3 回合末必杀（物理秒杀，尊重命数）。
 */

import { describe, it, expect } from 'vitest';
import { Game } from '../shared/src/engine.js';
import { CHARACTERS } from '../shared/src/characters/index.js';
import { aiDecideAction } from '../server/src/room.js';
import type { Throw } from '../shared/src/types.js';

function makeGame(specs: { id: string; char?: string }[], seed = 71): Game {
  return new Game({
    seed,
    chars: CHARACTERS,
    rules: { skillJudgeMode: 'serverRoll' } as never,
    players: specs.map((s) => ({ id: s.id, name: s.id, charId: s.char ?? 'default', type: 'local' as const })),
  });
}

function throws(g: Game, m: Record<string, Throw>): void {
  for (const pid of g.aliveIds()) if (m[pid]) g.submitThrow(pid, m[pid]);
}

/** 让 A 赢下本回合判定并进入行动阶段 */
function aWinsRound(g: Game): void {
  throws(g, { A: 'rock', B: 'scissors' });
  expect(g.phase).toBe('act');
  expect(g.currentActor()).toBe('A');
}

/** A 跳过本次行动（回合随之收尾） */
function aSkip(g: Game): void {
  expect(g.submitAction('A', { type: 'skip' }).ok).toBe(true);
}

function giveHp(g: Game, pid: string, hp: number): void {
  g.players[pid].maxHp = hp;
  g.players[pid].hp = hp;
}

describe('麦克雷：弹巢与普攻', () => {
  it('血 3 / 攻 2，弹巢初始为空，空仓无法开枪', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    expect(g.players.A.maxHp).toBe(3);
    expect(g.charDef('A').attack).toBe(2);
    expect(g.charState('A').chamber).toEqual([]);
    aWinsRound(g);
    const r = g.submitAction('A', { type: 'attack', targetId: 'B' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain('没有攻击弹');
  });

  it('装弹装满 3 发；远程 2 伤（可打同房间），每局最多 2 次', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1'; // 同房间也能开枪
    aWinsRound(g);
    expect(g.submitAction('A', { type: 'reload' }).ok).toBe(true);
    expect(g.charState('A').chamber).toEqual(['attack', 'attack', 'heal']);

    // 第 2 回合：第一枪
    aWinsRound(g);
    expect(g.submitAction('A', { type: 'attack', targetId: 'B' }).ok).toBe(true);
    expect(g.players.B.hp).toBe(18);
    expect(g.charState('A').attacksUsed).toBe(1);
    expect(g.charState('A').chamber).toEqual(['attack', 'heal']);

    // 第 3 回合：第二枪
    aWinsRound(g);
    expect(g.submitAction('A', { type: 'attack', targetId: 'B' }).ok).toBe(true);
    expect(g.players.B.hp).toBe(16);
    expect(g.charState('A').attacksUsed).toBe(2);
    expect(g.charState('A').chamber).toEqual(['heal']);

    // 第 4 回合：本局普攻次数已用完，装弹也不能再打
    aWinsRound(g);
    expect(g.submitAction('A', { type: 'reload' }).ok).toBe(true);
    aWinsRound(g);
    const r = g.submitAction('A', { type: 'attack', targetId: 'B' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain('普攻次数已用完');
  });

  it('翻滚换位并同时装弹', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    aWinsRound(g);
    expect(g.submitAction('A', { type: 'roll', room: 'R2' }).ok).toBe(true);
    expect(g.players.A.room).toBe('R2');
    expect(g.charState('A').chamber).toEqual(['attack', 'attack', 'heal']);
  });

  it('治疗子弹：消耗治疗弹回复至满血', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    aWinsRound(g);
    g.submitAction('A', { type: 'reload' });
    g.players.A.hp = 1;
    aWinsRound(g);
    expect(g.submitAction('A', { type: 'healBullet' }).ok).toBe(true);
    expect(g.players.A.hp).toBe(3);
    expect(g.charState('A').chamber).toEqual(['attack', 'attack']);
  });
});

describe('麦克雷：靠近被动眩晕', () => {
  it('敌人进入房间 → 下回合无法行动，回合末解除', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 3);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    // 第 1 回合 B 赢并移动进 A 的房间
    throws(g, { B: 'rock', A: 'scissors' });
    expect(g.currentActor()).toBe('B');
    expect(g.submitAction('B', { type: 'move', room: 'R1' }).ok).toBe(true);
    expect(g.players.B.room).toBe('R1');
    expect(g.hasStatus('B', 'stunned')).toBe(true);

    // 第 2 回合 B 再赢也会被整回合跳过（无法攻击 A）
    throws(g, { B: 'rock', A: 'scissors' });
    expect(g.roundNo).toBe(3);
    expect(g.players.A.hp).toBe(3);
    expect(g.hasStatus('B', 'stunned')).toBe(false);
  });

  it('已在眩晕中再次靠近不会刷新/叠加', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 3);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    throws(g, { B: 'rock', A: 'scissors' });
    g.submitAction('B', { type: 'move', room: 'R1' });
    const effect = g.getStatus('B', 'stunned');
    expect(effect?.remainingRounds).toBe(1);
    // 下一回合 B 仍被跳过，不因「已在眩晕」而提前解除
    throws(g, { B: 'rock', A: 'scissors' });
    expect(g.hasStatus('B', 'stunned')).toBe(false);
  });
});

describe('麦克雷：午时已到', () => {
  it('未连续赢 2 回合时不可发动', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    aWinsRound(g);
    const r = g.submitAction('A', { type: 'highNoon', targetId: 'B' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain('连续赢下 2 个回合');
  });

  it('连续赢 2 回合 → 启动 3 回合瞄准，第 3 个回合末必杀', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    // 第 1 回合：连胜 1
    aWinsRound(g);
    aSkip(g);
    // 第 2 回合：连胜 2，发动午时已到
    aWinsRound(g);
    expect(g.charState('A').winStreak).toBe(2);
    const r = g.submitAction('A', { type: 'highNoon', targetId: 'B' });
    expect(r.ok).toBe(true);
    expect(g.charState('A').highNoonUsed).toBe(true);
    expect(g.hasStatus('A', 'aiming-high-noon')).toBe(true);
    expect(g.hasStatus('B', 'high-noon-mark')).toBe(true);
    // 第 3、4 回合：继续瞄准
    aWinsRound(g);
    aSkip(g);
    aWinsRound(g);
    aSkip(g);
    expect(g.players.B.alive).toBe(true);
    // 第 5 回合末（fireRound = 2 + 3）开枪
    aWinsRound(g);
    aSkip(g);
    expect(g.players.B.alive).toBe(false);
    expect(g.winner).toBe('A');
    expect(g.hasStatus('A', 'aiming-high-noon')).toBe(false);
  });

  it('必杀尊重命数：五条悟消耗一条命复活', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B', char: 'gojo' }]);
    aWinsRound(g);
    aSkip(g);
    aWinsRound(g);
    expect(g.submitAction('A', { type: 'highNoon', targetId: 'B' }).ok).toBe(true);
    for (let round = 3; round <= 5; round++) {
      aWinsRound(g);
      aSkip(g);
    }
    expect(g.players.B.alive).toBe(true); // 消耗一条命
    expect(g.players.B.hp).toBe(g.players.B.maxHp);
    expect(g.phase).not.toBe('over');
  });

  it('AI：连胜 2 后优先开大锁定最脆弱目标', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    aWinsRound(g);
    aSkip(g);
    aWinsRound(g);
    expect(g.charState('A').winStreak).toBe(2);
    expect(aiDecideAction(g, 'A', 'normal')).toEqual({ type: 'highNoon', targetId: 'B' });
  });
});
