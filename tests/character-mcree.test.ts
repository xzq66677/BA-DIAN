/**
 * 麦克雷（《拔典2》第 13 页）规则回归
 *
 * 覆盖：
 *  - 血 3 / 攻 2；左轮 6 发初始满弹，每次行动消耗 2 发；
 *  - 普攻只能远程（异房间）2 伤，不限次数；同房间不能开枪；
 *  - 翻滚换位并装满 6 发，每局最多 2 次；
 *  - 治疗子弹消耗 2 发回复至满血；
 *  - 被动：敌人进入房间时眩晕；眩晕保留到目标下一次真正能行动的回合，
 *    若本回合本来不能行动（没获得资格/已行动）则继续保留；
 *  - 连续赢 2 回合后可发动「午时已到」：再过 3 个回合末开枪；目标躲藏/隐身则落空，否则物理秒杀（尊重命数）。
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

describe('麦克雷：6 发弹夹与远程普攻', () => {
  it('血 3 / 攻 2，6 发初始满弹；跨房间 2 伤消耗 2 发，同房间不能开枪', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    expect(g.players.A.maxHp).toBe(3);
    expect(g.charDef('A').attack).toBe(2);
    expect(g.charState('A').bullets).toBe(6);

    aWinsRound(g);
    expect(g.submitAction('A', { type: 'attack', targetId: 'B' }).ok).toBe(true);
    expect(g.players.B.hp).toBe(18);
    expect(g.charState('A').bullets).toBe(4);

    // 同房间：只能远程，不能开枪
    g.players.B.room = 'R1';
    aWinsRound(g);
    const sameRoom = g.submitAction('A', { type: 'attack', targetId: 'B' });
    expect(sameRoom.ok).toBe(false);
    expect(!sameRoom.ok && sameRoom.error).toContain('只能远程');
  });

  it('6 发可打 3 次，打空后不能攻击；普攻不限总次数', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';

    for (let i = 0; i < 3; i++) {
      aWinsRound(g);
      expect(g.submitAction('A', { type: 'attack', targetId: 'B' }).ok).toBe(true);
    }
    expect(g.players.B.hp).toBe(14);
    expect(g.charState('A').bullets).toBe(0);

    aWinsRound(g);
    const empty = g.submitAction('A', { type: 'attack', targetId: 'B' });
    expect(empty.ok).toBe(false);
    expect(!empty.ok && empty.error).toContain('子弹不足');
  });

  it('翻滚装弹：换房并装满 6 发，每局最多 2 次', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    g.charState('A').bullets = 2;

    aWinsRound(g);
    expect(g.submitAction('A', { type: 'roll', room: 'R2' }).ok).toBe(true);
    expect(g.players.A.room).toBe('R2');
    expect(g.charState('A').bullets).toBe(6);
    expect(g.charState('A').reloadsUsed).toBe(1);

    aWinsRound(g);
    expect(g.submitAction('A', { type: 'roll', room: 'R1' }).ok).toBe(true);
    expect(g.charState('A').reloadsUsed).toBe(2);

    aWinsRound(g);
    const third = g.submitAction('A', { type: 'roll', room: 'R2' });
    expect(third.ok).toBe(false);
    expect(!third.ok && third.error).toContain('最多2次');
  });

  it('没有普通装弹行动，空弹只能靠翻滚装弹', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    aWinsRound(g);
    expect(g.submitAction('A', { type: 'reload' }).ok).toBe(false);
  });

  it('治疗子弹：消耗 2 发回复至满血', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    g.players.A.hp = 1;
    aWinsRound(g);
    expect(g.submitAction('A', { type: 'healBullet' }).ok).toBe(true);
    expect(g.players.A.hp).toBe(3);
    expect(g.charState('A').bullets).toBe(4);

    // 满血时不能用
    aWinsRound(g);
    expect(g.submitAction('A', { type: 'healBullet' }).ok).toBe(false);
  });
});

describe('麦克雷：靠近被动眩晕', () => {
  it('进入房间 → 眩晕；下一次能行动的回合被跳过并解除', () => {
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

    // 第 2 回合 B 再赢：眩晕让他整回合跳过，跳过时解除
    throws(g, { B: 'rock', A: 'scissors' });
    expect(g.roundNo).toBe(3);
    expect(g.players.A.hp).toBe(3);
    expect(g.hasStatus('B', 'stunned')).toBe(false);
  });

  it('本回合尚未行动的目标被眩晕时，本回合队列中立即跳过', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    // 模拟目标被其他效果推入房间、尚在行动队列中时获得眩晕
    g.addStatus('B', { kind: 'stunned', severity: 0, source: 'A' });
    throws(g, { B: 'rock', A: 'scissors' });
    expect(g.roundNo).toBe(2);
    expect(g.hasStatus('B', 'stunned')).toBe(false);
  });

  it('本回合原本不能行动时不消耗眩晕，保留到下一次能行动', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 3);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    throws(g, { B: 'rock', A: 'scissors' });
    g.submitAction('B', { type: 'move', room: 'R1' });
    expect(g.hasStatus('B', 'stunned')).toBe(true);

    // 第 2 回合 B 没获得行动资格：A 行动后回合结束，眩晕不应被白白消耗
    aWinsRound(g);
    aSkip(g);
    expect(g.hasStatus('B', 'stunned')).toBe(true);
    expect(g.players.B.room).toBe('R1');

    // 第 3 回合 B 能行动：眩晕生效并解除
    throws(g, { B: 'rock', A: 'scissors' });
    expect(g.roundNo).toBe(4);
    expect(g.hasStatus('B', 'stunned')).toBe(false);
  });

  it('已在眩晕中再次靠近不会刷新/叠加', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 3);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    throws(g, { B: 'rock', A: 'scissors' });
    g.submitAction('B', { type: 'move', room: 'R1' });
    expect(g.hasStatus('B', 'stunned')).toBe(true);
    // 第 2 回合 B 没赢，眩晕保留
    aWinsRound(g);
    aSkip(g);
    expect(g.hasStatus('B', 'stunned')).toBe(true);
  });
});

describe('麦克雷：午时已到', () => {
  it('未连续赢 2 回合时不可发动', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    aWinsRound(g);
    const r = g.submitAction('A', { type: 'highNoon', targetId: 'B' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain('连续赢下 2 个回合');
  });

  it('连续赢 2 回合 → 再过 3 个回合末必杀', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    // 第 1 回合：连胜 1
    aWinsRound(g);
    aSkip(g);
    // 第 2 回合：连胜 2，发动午时已到（fireRound = 2 + 3 = 5）
    aWinsRound(g);
    expect(g.charState('A').winStreak).toBe(2);
    const r = g.submitAction('A', { type: 'highNoon', targetId: 'B' });
    expect(r.ok).toBe(true);
    expect(g.charState('A').highNoonUsed).toBe(true);
    expect(g.hasStatus('A', 'aiming-high-noon')).toBe(true);
    expect(g.hasStatus('B', 'high-noon-mark')).toBe(true);
    // 第 3、4 回合：继续瞄准，不结算
    aWinsRound(g);
    aSkip(g);
    aWinsRound(g);
    aSkip(g);
    expect(g.players.B.alive).toBe(true);
    // 第 5 回合末（再过 3 个回合末）开枪
    aWinsRound(g);
    aSkip(g);
    expect(g.players.B.alive).toBe(false);
    expect(g.winner).toBe('A');
    expect(g.hasStatus('A', 'aiming-high-noon')).toBe(false);
  });

  it('目标在开枪前躲藏 → 子弹落空、不掉血，并清理锁定状态', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    aWinsRound(g);
    aSkip(g);
    aWinsRound(g);
    expect(g.submitAction('A', { type: 'highNoon', targetId: 'B' }).ok).toBe(true);

    // 第 3、4 回合继续瞄准
    aWinsRound(g);
    aSkip(g);
    aWinsRound(g);
    aSkip(g);

    // 第 5 回合目标赢得行动并躲藏；回合末本应开枪，但已经找不到人
    throws(g, { B: 'rock', A: 'scissors' });
    expect(g.currentActor()).toBe('B');
    expect(g.submitAction('B', { type: 'hide' }).ok).toBe(true);
    expect(g.players.B.hidden).toBe(true);
    expect(g.players.B.alive).toBe(true);
    expect(g.players.B.hp).toBe(20);
    expect(g.hasStatus('B', 'high-noon-mark')).toBe(false);
    expect(g.hasStatus('A', 'aiming-high-noon')).toBe(false);
    expect(g.charState('A').highNoon).toBeNull();
  });

  it('锁定阶段目标已躲藏时不可发动「午时已到」', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    g.charState('A').winStreak = 1;
    aWinsRound(g); // 连胜到 2，进入行动阶段
    expect(g.charState('A').winStreak).toBe(2);
    g.players.B.hidden = true;
    const r = g.submitAction('A', { type: 'highNoon', targetId: 'B' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain('无法锁定躲藏/隐身');
  });

  it('必杀尊重命数：五条悟消耗一条命复活', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B', char: 'gojo' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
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
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    aWinsRound(g);
    aSkip(g);
    aWinsRound(g);
    expect(g.charState('A').winStreak).toBe(2);
    expect(aiDecideAction(g, 'A', 'normal')).toEqual({ type: 'highNoon', targetId: 'B' });
  });

  it('AI：没子弹时优先翻滚装弹', () => {
    const g = makeGame([{ id: 'A', char: 'mcree' }, { id: 'B' }]);
    giveHp(g, 'B', 20);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    g.charState('A').bullets = 0;
    aWinsRound(g);
    const action = aiDecideAction(g, 'A', 'normal');
    expect(action?.type).toBe('roll');
  });
});
