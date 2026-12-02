/**
 * 蜜蜂侠（《拔典2》第 36 页）规则回归
 *
 * 覆盖：
 *  - 血 4 / 攻 1；攻击自动位移到任意房间的目标处；
 *  - 目标躲藏/隐身时「找不到目标」——攻击无效但仍消耗行动；
 *  - 受击判定（平局重掷）：赢 → 完全闪避 + 尖刺 2 伤 + 麻痹到下一次可行动回合
 *    + 永久扣除来源 1 点血量上限；输 → 正常受伤；
 *  - 只剩 1 血时无法闪避反击；精神秒杀/环境伤害（noReflect）不触发；
 *  - player 模式的双方亲自出拳。
 */

import { describe, it, expect } from 'vitest';
import { Game } from '../shared/src/engine.js';
import { CHARACTERS } from '../shared/src/characters/index.js';
import { aiDecideAction } from '../server/src/room.js';
import type { Throw } from '../shared/src/types.js';

function makeGame(
  specs: { id: string; char?: string }[],
  seed = 51,
  rules?: Record<string, unknown>,
): Game {
  return new Game({
    seed,
    chars: CHARACTERS,
    rules: { skillJudgeMode: 'serverRoll', ...(rules ?? {}) } as never,
    players: specs.map((s) => ({ id: s.id, name: s.id, charId: s.char ?? 'default', type: 'local' as const })),
  });
}

function throws(g: Game, m: Record<string, Throw>): void {
  for (const pid of g.aliveIds()) if (m[pid]) g.submitThrow(pid, m[pid]);
}

/** 固定猜拳结果：0=石头 1=剪刀 2=布（rollJudgeThrows 先掷 a 再掷 b） */
function forceThrows(g: Game, seq: number[]): void {
  const original = g.rng.int.bind(g.rng);
  let i = 0;
  (g.rng as unknown as { int: (n: number) => number }).int = (n: number) => {
    if (i < seq.length) return Math.min(seq[i++], n - 1);
    return original(n);
  };
}

/** B 先手攻击 A（同房间），B 获得行动资格 */
function setBAboutToAttackA(g: Game): void {
  g.players.A.room = 'R1';
  g.players.B.room = 'R1';
  throws(g, { B: 'rock', A: 'scissors' });
  expect(g.phase).toBe('act');
}

describe('蜜蜂侠：面板与振翅突袭', () => {
  it('血 4 / 攻 1', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }]);
    expect(g.players.A.maxHp).toBe(4);
    expect(g.charDef('A').attack).toBe(1);
  });

  it('攻击自动位移到任意房间的目标处并造成 1 伤', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.phase).toBe('act');
    const r = g.submitAction('A', { type: 'attack', targetId: 'B' });
    expect(r.ok).toBe(true);
    expect(g.players.B.hp).toBe(2); // 3 - 1
    expect(g.players.A.room).toBe('R2'); // 自动位移到目标房间
  });

  it('目标躲藏时找不到目标：攻击无效（不伤害）但仍消耗行动并飞抵该房间', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    g.players.B.hidden = true;
    throws(g, { A: 'rock', B: 'scissors' });
    const r = g.submitAction('A', { type: 'attack', targetId: 'B' });
    expect(r.ok).toBe(true);
    expect(g.players.B.hp).toBe(3);
    expect(g.players.A.room).toBe('R2');
    expect(g.logs.map((l) => l.text).join('\n')).toContain('攻击无效');
  });
});

describe('蜜蜂侠：受击闪避与尖刺反击', () => {
  it('判定成功 → 完全闪避、反击 2 伤、永久 -1 血量上限并麻痹', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }]);
    setBAboutToAttackA(g);
    forceThrows(g, [0, 1]); // 蜜蜂侠石头 vs B 剪刀 → 蜜蜂侠胜
    const r = g.submitAction('B', { type: 'attack', targetId: 'A' });
    expect(r.ok).toBe(true);
    expect(g.players.A.hp).toBe(4); // 伤害被完全闪避
    expect(g.players.B.hp).toBe(1); // 尖刺 2 伤
    expect(g.players.B.maxHp).toBe(2); // 永久 -1 上限
    expect(g.hasStatus('B', 'stunned')).toBe(true);
  });

  it('判定失败 → 正常受伤，不反击', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }]);
    setBAboutToAttackA(g);
    forceThrows(g, [1, 0]); // 蜜蜂侠剪刀 vs B 石头 → 蜜蜂侠败
    g.submitAction('B', { type: 'attack', targetId: 'A' });
    expect(g.players.A.hp).toBe(3);
    expect(g.players.B.hp).toBe(3);
    expect(g.players.B.maxHp).toBe(3);
    expect(g.hasStatus('B', 'stunned')).toBe(false);
  });

  it('只剩 1 血时无法闪避反击（不进入判定，正常承伤）', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }]);
    setBAboutToAttackA(g);
    g.players.A.hp = 1;
    forceThrows(g, [0, 1]); // 即使判定会赢，也不该触发
    g.submitAction('B', { type: 'attack', targetId: 'A' });
    expect(g.players.A.alive).toBe(false);
    expect(g.players.B.hp).toBe(3);
  });

  it('环境伤害（noReflect）不触发闪避判定', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    forceThrows(g, [0, 1]);
    g.applyDamage({ target: 'A', amount: 1, source: 'B', dtype: 'special', noReflect: true, tag: 'test-env' });
    expect(g.players.A.hp).toBe(3);
    expect(g.players.B.hp).toBe(3);
  });

  it('精神秒杀不触发闪避判定', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }]);
    setBAboutToAttackA(g);
    forceThrows(g, [0, 1]);
    g.applyDamage({ target: 'A', amount: 1, source: 'B', dtype: 'mental', instakill: true, ignoreLives: true, tag: 'test-mental' });
    expect(g.players.A.alive).toBe(false);
    expect(g.players.B.hp).toBe(3);
  });

  it('麻痹保留到下一次可行动：目标该回合整回合无法行动，跳过时解除', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }]);
    setBAboutToAttackA(g);
    forceThrows(g, [0, 1]);
    g.submitAction('B', { type: 'attack', targetId: 'A' });
    expect(g.hasStatus('B', 'stunned')).toBe(true);
    expect(g.roundNo).toBe(2);
    // 第 2 回合 B 仍然赢下判定，但眩晕让他整回合无法行动
    throws(g, { B: 'rock', A: 'scissors' });
    const beforeHp = g.players.A.hp;
    // 眩晕者被行动队列直接跳过，第 2 回合已收尾并进入第 3 回合
    expect(g.roundNo).toBe(3);
    expect(g.currentActor()).toBeNull();
    expect(g.logs.map((l) => l.text).join('\n')).toContain('眩晕');
    expect(g.players.A.hp).toBe(beforeHp); // 没能出手
    expect(g.hasStatus('B', 'stunned')).toBe(false); // 跳过可行动回合后解除
  });
});

describe('蜜蜂侠：双方亲自出拳（player 模式）', () => {
  it('进入 judge 阶段；胜利则闪避并反击', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }], 61, { skillJudgeMode: 'player' });
    setBAboutToAttackA(g);
    g.submitAction('B', { type: 'attack', targetId: 'A' });
    expect(g.phase).toBe('judge');
    expect(g.skillJudgeView()?.label).toBe('蜜蜂侠闪避判定');
    g.submitJudgeThrow('A', 'rock');
    g.submitJudgeThrow('B', 'scissors');
    expect(g.players.A.hp).toBe(4);
    expect(g.players.B.hp).toBe(1);
    expect(g.players.B.maxHp).toBe(2);
    expect(g.hasStatus('B', 'stunned')).toBe(true);
  });

  it('平局「再来一把」：同一局继续出拳直到分出胜负', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }], 62, { skillJudgeMode: 'player' });
    setBAboutToAttackA(g);
    g.submitAction('B', { type: 'attack', targetId: 'A' });
    g.submitJudgeThrow('A', 'rock');
    g.submitJudgeThrow('B', 'rock');
    expect(g.phase).toBe('judge');
    expect(g.skillJudgeView()?.round).toBe(1);
    g.submitJudgeThrow('A', 'rock');
    g.submitJudgeThrow('B', 'scissors');
    expect(g.players.A.hp).toBe(4);
    expect(g.players.B.hp).toBe(1);
  });
});

describe('蜜蜂侠：AI', () => {
  it('优先攻击血量最低的可见目标（可跨房间）', () => {
    const g = makeGame([{ id: 'A', char: 'bee-hero' }, { id: 'B', char: 'hero-today' }, { id: 'C' }]);
    g.players.B.room = 'R2';
    g.players.C.room = 'R3';
    g.players.B.hp = 2;
    g.players.C.hp = 1;
    expect(aiDecideAction(g, 'A', 'normal')).toEqual({ type: 'attack', targetId: 'C' });
  });
});
