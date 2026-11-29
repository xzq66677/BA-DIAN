/**
 * 大贱客辱骂聚合计数（Issue #134）规则回归
 *
 * 覆盖：
 *  - 计数跟随目标（effects kind 'insulted'，stacks 公开投影）：任何辱骂者都追加同一份计数；
 *  - 不同大贱客辱骂同一目标叠加：1+1+1 精神淘汰；单辱骂者三连骂语义保持；
 *  - 击杀后计数重置（状态移除）；
 *  - 目标被其他方式淘汰时状态随死亡清理；
 *  - 公开快照只含 stacks/source，旧攻击者侧记账（char.insults）不再存在。
 */

import { describe, it, expect } from 'vitest';
import { Game } from '../shared/src/engine.js';
import { CHARACTERS } from '../shared/src/characters/index.js';
import { serializeSnapshot } from '../shared/src/snapshot.js';
import type { Throw } from '../shared/src/types.js';

function makeGame(specs: { id: string; char?: string }[], seed = 81): Game {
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

/** 给 winPid 行动资格（rock 克 scissors，其余人出 scissors → 唯一胜者） */
function qualify(g: Game, winPid: string): void {
  const m: Record<string, Throw> = {};
  for (const pid of g.aliveIds()) m[pid] = pid === winPid ? 'rock' : 'scissors';
  throws(g, m);
  expect(g.phase).toBe('act');
}

const stacksOf = (g: Game, pid: string) => g.getStatus(pid, 'insulted')?.stacks ?? 0;

describe('大贱客：辱骂聚合计数（Issue #134）', () => {
  it('单辱骂者三连骂：累计 3 次精神淘汰，计数重置', () => {
    const g = makeGame([{ id: 'D1', char: 'dajianke' }, { id: 'B' }]);
    g.players.D1.room = 'R1';
    g.players.B.room = 'R1';
    for (let i = 0; i < 3; i++) {
      qualify(g, 'D1');
      expect(g.submitAction('D1', { type: 'attack', targetId: 'B' }).ok).toBe(true);
      if (i < 2) expect(stacksOf(g, 'B')).toBe(i + 1);
    }
    expect(g.players.B.alive).toBe(false);
    expect(g.getStatus('B', 'insulted')).toBeUndefined(); // 击杀后重置
  });

  it('不同辱骂者叠加：1+1+1 击杀（旧实现各自记账时无法达成）', () => {
    const g = makeGame([{ id: 'D1', char: 'dajianke' }, { id: 'D2', char: 'dajianke' }, { id: 'B' }]);
    g.players.D1.room = 'R1';
    g.players.D2.room = 'R1';
    g.players.B.room = 'R1';
    qualify(g, 'D1');
    expect(g.submitAction('D1', { type: 'attack', targetId: 'B' }).ok).toBe(true);
    expect(stacksOf(g, 'B')).toBe(1);
    qualify(g, 'D2');
    expect(g.submitAction('D2', { type: 'attack', targetId: 'B' }).ok).toBe(true);
    expect(stacksOf(g, 'B')).toBe(2); // 叠加：D2 接续 D1 的进度
    qualify(g, 'D1');
    expect(g.submitAction('D1', { type: 'attack', targetId: 'B' }).ok).toBe(true);
    expect(g.players.B.alive).toBe(false);
    expect(g.getStatus('B', 'insulted')).toBeUndefined();
  });

  it('公开快照：目标侧 only stacks/source，无私有辱骂者记账泄漏', () => {
    const g = makeGame([{ id: 'D1', char: 'dajianke' }, { id: 'D2', char: 'dajianke' }, { id: 'B' }]);
    g.players.D1.room = 'R1';
    g.players.D2.room = 'R1';
    g.players.B.room = 'R1';
    qualify(g, 'D1');
    g.submitAction('D1', { type: 'attack', targetId: 'B' });
    qualify(g, 'D2');
    g.submitAction('D2', { type: 'attack', targetId: 'B' });
    const snap = serializeSnapshot(g);
    const b = snap.players.find((p) => p.id === 'B')!;
    const effect = b.effects?.find((e) => e.kind === 'insulted');
    expect(effect?.stacks).toBe(2);
    expect(effect?.source).toBe('D2'); // 最近辱骂者（公开来源）
    expect(Object.keys(effect ?? {})).toEqual(expect.arrayContaining(['kind', 'stacks', 'source']));
    expect(b.char).not.toHaveProperty('insults'); // 旧攻击者侧记账已移除
    // 辱骂者的 char 状态里也不再持有任何辱骂记账
    for (const d of ['D1', 'D2']) {
      expect(snap.players.find((p) => p.id === d)!.char).not.toHaveProperty('insults');
    }
  });

  it('目标被其他方式淘汰时，被辱骂状态随死亡清理', () => {
    const g = makeGame([{ id: 'D1', char: 'dajianke' }, { id: 'B' }]);
    g.players.D1.room = 'R1';
    g.players.B.room = 'R1';
    qualify(g, 'D1');
    g.submitAction('D1', { type: 'attack', targetId: 'B' });
    expect(stacksOf(g, 'B')).toBe(1);
    g.eliminate('B', 'test'); // 非辱骂淘汰：引擎死亡清理移除 effects
    expect(g.getStatus('B', 'insulted')).toBeUndefined();
  });
});
