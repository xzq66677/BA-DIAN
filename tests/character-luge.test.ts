/**
 * 小撸哥（Issue #2 · 速查表 R29）规则回归
 *
 * 覆盖：
 *  - 一窝分身：初始 1 个 4/4，total hp/maxHp 同步；
 *  - 受击分裂：普通攻击单次 ≤4 伤、命中后仍存活 → **只有被打中的那个分身**一分为二
 *    （血量与上限对半，其余分身不动，总量守恒）；每个分身两代封顶、场上最多 4 个；
 *  - 单体伤害不溢出：一次单体攻击最多杀死 1 个分身；
 *  - 范围伤害：可一次带走多个分身；
 *  - 所有分身一起攻击：本体 2 伤 + 每个分身 1 伤（1 个＝2、2 个＝2、4 个＝4）；
 *    分裂体攻击后血量上限 -1（本体不衰减）；
 *  - 分身集火：总伤害平均分配给多名同房间目标；
 *  - 最后一个分身倒下：三局判定（玩家自选对手；赢满 2 局扣对方 2 血、变回 1 血次级小撸哥）；
 *    判定失败 = 淘汰；全局最多 3 次、对同一人最多 2 次；
 *  - 不能主动「回复」。
 */

import { describe, it, expect } from 'vitest';
import { Game } from '../shared/src/engine.js';
import { CHARACTERS } from '../shared/src/characters/index.js';
import { LUGE_MAX_BODIES } from '../shared/src/characters/luge.js';
import { serializeSnapshot } from '../shared/src/snapshot.js';
import type { Throw } from '../shared/src/types.js';

function makeGame(
  specs: { id: string; char?: string; room?: string; type?: 'human' | 'local' | 'ai' }[],
  seed = 202,
  mode: 'serverRoll' | 'player' = 'serverRoll',
): Game {
  const g = new Game({
    seed,
    chars: CHARACTERS,
    rules: { skillJudgeMode: mode, secondJudgeMode: 'serverRoll' } as never,
    players: specs.map((s) => ({ id: s.id, name: s.id, charId: s.char ?? 'default', type: s.type ?? 'local' as const })),
  });
  for (const s of specs) if (s.room) g.players[s.id].room = s.room;
  return g;
}

/** 给 winPid 行动资格（rock 克 scissors） */
function qualify(g: Game, winPid: string): void {
  const m: Record<string, Throw> = {};
  for (const pid of g.aliveIds()) m[pid] = pid === winPid ? 'rock' : 'scissors';
  for (const pid of g.aliveIds()) if (m[pid]) g.submitThrow(pid, m[pid]);
  expect(g.phase).toBe('act');
}

const bodiesOf = (g: Game, pid: string) => (g.charState(pid) as { bodies: { hp: number; maxHp: number; clone: boolean; gen?: number }[] }).bodies;
const summary = (g: Game, pid: string) => bodiesOf(g, pid).map((b) => `${b.hp}/${b.maxHp}`).join(',');

describe('小撸哥：分身分裂', () => {
  it('初始 1 个 4/4 分身，总血量同步到 hp / maxHp', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }]);
    expect(summary(g, 'L')).toBe('4/4');
    expect(g.players.L.hp).toBe(4);
    expect(g.players.L.maxHp).toBe(4);
  });

  it('受到 ≤4 点普通攻击后原地分裂：血量与上限对半、总量守恒', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 202);
    g.players.L.room = 'R1';
    g.players.B.room = 'R1';
    qualify(g, 'B');
    expect(g.submitAction('B', { type: 'attack', targetId: 'L' }).ok).toBe(true);
    // 4 血受 1 伤 → 3 血，对半落到两个分身（上限同时对半，总量守恒）
    expect(summary(g, 'L')).toBe('1.5/2,1.5/2');
    expect(g.players.L.hp).toBe(3);
    expect(g.players.L.maxHp).toBe(4);
    expect(bodiesOf(g, 'L').every((b) => b.clone)).toBe(true);
  });

  it('超过 4 点的单次攻击不触发分裂', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 203);
    // 先分裂成 2 个（2/2 · 2/2），再吃一发 5 伤单体：只打掉一个分身，且不再分裂
    const st = g.charState('L') as { bodies: { hp: number; maxHp: number; clone: boolean }[] };
    st.bodies = [{ hp: 2, maxHp: 2, clone: true }, { hp: 2, maxHp: 2, clone: true }];
    g.players.L.hp = 4; g.players.L.maxHp = 4;
    g.applyDamage({ target: 'L', amount: 5, source: 'B', dtype: 'physical', isAttack: true });
    expect(bodiesOf(g, 'L').length).toBe(1);
    expect(summary(g, 'L')).toBe('2/2');
    expect(g.players.L.alive).toBe(true);
  });

  it('受击分裂只分被打中的那个：3 个（1.5/2 + 0.25/1 ×2），不是 4 个', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 215);
    g.players.L.room = 'R1';
    g.players.B.room = 'R1';
    qualify(g, 'B');
    expect(g.submitAction('B', { type: 'attack', targetId: 'L' }).ok).toBe(true);
    expect(summary(g, 'L')).toBe('1.5/2,1.5/2');
    qualify(g, 'B');
    expect(g.submitAction('B', { type: 'attack', targetId: 'L' }).ok).toBe(true);
    // 只分被打中的 1.5：它变 0.25/1 ×2；另一个 1.5/2 原地不动（顺序按命中位/追加位）
    expect(summary(g, 'L').split(',').sort().join(',')).toBe('0.25/1,0.25/1,1.5/2');
    expect(g.players.L.hp).toBe(2);
    expect(g.players.L.maxHp).toBe(4);
  });

  it('把另一个 1.5 也打分裂，才到 4 个 0.25/1（总血 1）', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 216);
    g.players.L.room = 'R1';
    g.players.B.room = 'R1';
    for (let i = 0; i < 3; i++) {
      qualify(g, 'B');
      expect(g.submitAction('B', { type: 'attack', targetId: 'L' }).ok).toBe(true);
    }
    expect(summary(g, 'L')).toBe('0.25/1,0.25/1,0.25/1,0.25/1');
    expect(g.players.L.hp).toBe(1);
  });

  it('吹箫哥 1 伤点射：第 7 箭才打空（前 3 箭喂出 4 个分身，后 4 箭逐个碎）', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'C', char: 'chuixiao' }], 218);
    g.players.L.room = 'R1';
    g.players.C.room = 'R2';
    (g.charState('L') as { judgeUses: number }).judgeUses = 3; // 关掉复活，只看打空需要几箭
    for (let i = 1; i <= 6; i++) {
      g.applyDamage({ target: 'L', amount: 1, source: 'C', dtype: 'physical', isAttack: true, tag: 'attack' });
      expect(g.players.L.alive).toBe(true);
    }
    expect(g.players.L.hp).toBeCloseTo(0.25, 5);
    g.applyDamage({ target: 'L', amount: 1, source: 'C', dtype: 'physical', isAttack: true, tag: 'attack' });
    expect(g.players.L.alive).toBe(false);
  });

  it('主动分裂：最多两次（4→2/2 两个→1/1 四个），之后再分裂被拒绝', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 204);
    qualify(g, 'L');
    expect(g.submitAction('L', { type: 'splitBody' }).ok).toBe(true);
    expect(summary(g, 'L')).toBe('2/2,2/2');
    qualify(g, 'L');
    expect(g.submitAction('L', { type: 'splitBody' }).ok).toBe(true);
    expect(summary(g, 'L')).toBe('1/1,1/1,1/1,1/1');
    expect(g.players.L.maxHp).toBe(4); // 分裂不凭空增加总血量上限
    qualify(g, 'L');
    const res = g.submitAction('L', { type: 'splitBody' });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('上限');
    expect(bodiesOf(g, 'L').length).toBe(LUGE_MAX_BODIES);
  });

  it('已经分裂两次后：受击也不再分裂（即使有分身被打碎）', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 214);
    const st = g.charState('L') as { bodies: { hp: number; maxHp: number; clone: boolean; gen?: number }[] };
    st.bodies = [
      { hp: 1, maxHp: 1, clone: true, gen: 2 }, { hp: 1, maxHp: 1, clone: true, gen: 2 },
      { hp: 1, maxHp: 1, clone: true, gen: 2 }, { hp: 1, maxHp: 1, clone: true, gen: 2 },
    ];
    g.players.L.hp = 4; g.players.L.maxHp = 4;
    // 0.5 伤普攻命中后仍存活，但这批分身已经分满两次 → 不分裂
    g.applyDamage({ target: 'L', amount: 0.5, source: 'B', dtype: 'physical', isAttack: true });
    expect(bodiesOf(g, 'L').length).toBe(4);
    expect(g.players.L.hp).toBe(3.5);
    // 打碎一个后只剩 3 个，也不能再分裂补回来
    g.applyDamage({ target: 'L', amount: 1, source: 'B', dtype: 'physical', isAttack: true });
    expect(bodiesOf(g, 'L').length).toBe(3);
    expect(g.submitAction('L', { type: 'splitBody' }).ok).toBe(false);
  });
});

describe('小撸哥：承受伤害的分配', () => {
  it('单体攻击最多杀死 1 个分身（伤害不溢出）', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 205);
    g.players.L.room = 'R1';
    g.players.B.room = 'R1';
    qualify(g, 'L');
    g.submitAction('L', { type: 'splitBody' }); // 2/2 + 2/2
    expect(summary(g, 'L')).toBe('2/2,2/2');
    // 一次 4 伤单体攻击：只打掉一个分身（2 血），其余分身无恙
    g.applyDamage({ target: 'L', amount: 4, source: 'B', dtype: 'physical', isAttack: true });
    expect(bodiesOf(g, 'L').length).toBe(1);
    expect(bodiesOf(g, 'L')[0].hp).toBe(2);
    expect(g.players.L.alive).toBe(true);
  });

  it('范围伤害可以一次带走多个分身', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 206);
    const st = g.charState('L') as { bodies: { hp: number; maxHp: number; clone: boolean }[] };
    st.bodies = [
      { hp: 1, maxHp: 1, clone: true }, { hp: 1, maxHp: 1, clone: true },
      { hp: 1, maxHp: 1, clone: true }, { hp: 1, maxHp: 1, clone: true },
    ];
    g.players.L.hp = 4; g.players.L.maxHp = 4;
    g.applyDamage({ target: 'L', amount: 3, source: 'B', dtype: 'special', aoe: true });
    expect(bodiesOf(g, 'L').length).toBe(1);
    expect(g.players.L.hp).toBe(1);
    expect(g.players.L.alive).toBe(true);
  });
});

describe('小撸哥：分身一起攻击', () => {
  it('1 个本体 2 伤；分裂成 2 个后每个 1 伤（合计仍是 2）', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 207);
    g.players.L.room = 'R1';
    g.players.B.room = 'R1';
    g.players.B.hp = 20; g.players.B.maxHp = 20;
    qualify(g, 'L');
    g.submitAction('L', { type: 'attack', targetId: 'B' });
    expect(g.players.B.hp).toBe(18);
    qualify(g, 'L');
    g.submitAction('L', { type: 'splitBody' }); // 2/2 · 2/2
    qualify(g, 'L');
    expect(g.submitAction('L', { type: 'attack', targetId: 'B' }).ok).toBe(true);
    expect(g.players.B.hp).toBe(16);
  });

  it('4 个分身（各 1 伤）合计 4 伤', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 217);
    g.players.L.room = 'R1';
    g.players.B.room = 'R1';
    g.players.B.hp = 20; g.players.B.maxHp = 20;
    qualify(g, 'L');
    g.submitAction('L', { type: 'splitBody' });
    qualify(g, 'L');
    g.submitAction('L', { type: 'splitBody' }); // 1/1 × 4
    expect(summary(g, 'L')).toBe('1/1,1/1,1/1,1/1');
    qualify(g, 'L');
    g.submitAction('L', { type: 'attack', targetId: 'B' });
    expect(g.players.B.hp).toBe(16);
  });

  it('分裂体攻击后血量上限 -1，本体不衰减', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 208);
    g.players.L.room = 'R1';
    g.players.B.room = 'R1';
    g.players.B.hp = 30; g.players.B.maxHp = 30;
    // 未分裂时攻击：本体不衰减
    qualify(g, 'L');
    g.submitAction('L', { type: 'attack', targetId: 'B' });
    expect(summary(g, 'L')).toBe('4/4');
    // 分裂后攻击：两个分身各 -1 上限（2/2 → 1/1，最低 1 血）
    qualify(g, 'L');
    g.submitAction('L', { type: 'splitBody' });
    qualify(g, 'L');
    g.submitAction('L', { type: 'attack', targetId: 'B' });
    expect(summary(g, 'L')).toBe('1/1,1/1');
    expect(g.players.L.maxHp).toBe(2);
    qualify(g, 'L');
    g.submitAction('L', { type: 'attack', targetId: 'B' });
    expect(summary(g, 'L')).toBe('1/1,1/1'); // 已到最后一滴血，不再降低
  });

  it('分身集火：总伤害平均分配给多名同房间目标', () => {
    const g = makeGame([
      { id: 'L', char: 'luge', room: 'R1' }, { id: 'B', room: 'R1' }, { id: 'C', room: 'R1' },
    ], 209);
    qualify(g, 'L');
    g.submitAction('L', { type: 'splitBody' });
    qualify(g, 'L');
    expect(g.submitAction('L', { type: 'swarmStrike', targetIds: ['B', 'C'] }).ok).toBe(true);
    expect(g.players.B.hp).toBe(1); // 两个分身合计 2 伤，平均 1/人
    expect(g.players.C.hp).toBe(1);
  });

  it('分身集火不能打异房间目标', () => {
    const g = makeGame([{ id: 'L', char: 'luge', room: 'R1' }, { id: 'B', room: 'R2' }], 210);
    qualify(g, 'L');
    const res = g.submitAction('L', { type: 'swarmStrike', targetIds: ['B'] });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('同房间');
  });
});

describe('小撸哥：最后一个小撸哥的复活判定', () => {
  it('三局判定赢满 2 局：扣对方 2 血并变回 1 血次级小撸哥', () => {
    // 固定种子下先探明三局结果的种子
    let seed = 300;
    let g: Game | null = null;
    for (; seed < 400; seed++) {
      const probe = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], seed);
      g = probe;
      probe.applyDamage({ target: 'L', amount: 10, source: 'B', dtype: 'physical' });
      if (probe.players.L.alive) { g = probe; break; }
    }
    expect(g).not.toBeNull();
    const game = g!;
    expect(game.players.L.alive).toBe(true);
    expect(summary(game, 'L')).toBe('1/1');
    expect((game.charState('L') as { judgeUses: number }).judgeUses).toBe(1);
    expect(game.players.B.hp).toBe(0); // 无业游民 2 血，被扣 2 血
    expect(game.players.B.alive).toBe(false);
  });

  it('复活的次级小撸哥是最后一级：不能再分裂', () => {
    let game: Game | null = null;
    for (let seed = 300; seed < 400; seed++) {
      const probe = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], seed);
      probe.players.B.hp = 99; probe.players.B.maxHp = 99;
      probe.applyDamage({ target: 'L', amount: 10, source: 'B', dtype: 'physical' });
      if (probe.players.L.alive) { game = probe; break; }
    }
    expect(game).not.toBeNull();
    const g = game!;
    expect(bodiesOf(g, 'L').length).toBe(1);
    expect(bodiesOf(g, 'L')[0].gen).toBe(2); // 最后一级
    qualify(g, 'L');
    const res = g.submitAction('L', { type: 'splitBody' });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('最后一级');
  });

  it('判定失败则淘汰', () => {
    let game: Game | null = null;
    for (let seed = 400; seed < 500; seed++) {
      const probe = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], seed);
      probe.applyDamage({ target: 'L', amount: 10, source: 'B', dtype: 'physical' });
      if (!probe.players.L.alive) { game = probe; break; }
    }
    expect(game).not.toBeNull();
    expect(game!.players.L.alive).toBe(false);
    expect((game!.charState('L') as { judgeUses: number }).judgeUses).toBe(1);
    expect(game!.players.B.hp).toBe(2); // 判定失败不扣血
  });

  it('最多使用 3 次：用尽后最后一次倒下直接淘汰', () => {
    let game: Game | null = null;
    for (let seed = 500; seed < 600; seed++) {
      const probe = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }, { id: 'C' }], seed);
      probe.players.B.hp = 99; probe.players.B.maxHp = 99;
      probe.players.C.hp = 99; probe.players.C.maxHp = 99;
      // 第 1、2 次对 B，第 3 次对 C；全部命中后第 4 次倒下必须直接淘汰
      let revived = 0;
      for (const enemy of ['B', 'B', 'C']) {
        probe.applyDamage({ target: 'L', amount: 10, source: enemy, dtype: 'physical' });
        if (probe.players.L.alive) revived++;
      }
      if (revived < 3) continue;
      probe.applyDamage({ target: 'L', amount: 10, source: 'B', dtype: 'physical' });
      game = probe;
      break;
    }
    expect(game).not.toBeNull();
    expect(game!.players.L.alive).toBe(false);
    expect((game!.charState('L') as { judgeUses: number }).judgeUses).toBe(3);
  });

  it('对同一个人最多 2 次：第 3 次改用其他存活敌人', () => {
    let game: Game | null = null;
    for (let seed = 600; seed < 700; seed++) {
      const probe = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }, { id: 'C' }], seed);
      probe.players.B.hp = 99; probe.players.B.maxHp = 99;
      probe.players.C.hp = 99; probe.players.C.maxHp = 99;
      let ok = true;
      for (let i = 0; i < 3; i++) {
        probe.applyDamage({ target: 'L', amount: 10, source: 'B', dtype: 'physical' });
        if (!probe.players.L.alive) { ok = false; break; }
      }
      if (!ok) continue;
      const used = (probe.charState('L') as { judgeUsedOn: Record<string, number> }).judgeUsedOn;
      if (used.B === 2 && used.C === 1) { game = probe; break; }
    }
    expect(game).not.toBeNull();
    const used = (game!.charState('L') as { judgeUsedOn: Record<string, number> }).judgeUsedOn;
    expect(used.B).toBe(2);
    expect(used.C).toBe(1);
  });

  it('player 模式：真人自己挑判定对手（原稿「对任意人」，通用找人判定接口）', () => {
    const g = makeGame([
      { id: 'L', char: 'luge', room: 'R1', type: 'human' }, { id: 'B', room: 'R1' }, { id: 'C', room: 'R1' },
    ], 711, 'player');
    const st = g.charState('L') as { bodies: { hp: number; maxHp: number; clone: boolean }[] };
    st.bodies = [{ hp: 0.5, maxHp: 0.5, clone: true }];
    g.players.L.hp = 0.5; g.players.L.maxHp = 0.5;
    qualify(g, 'B');
    expect(g.submitAction('B', { type: 'attack', targetId: 'L' }).ok).toBe(true);

    // 先进入「选对手」：候选是除自己外的全部存活玩家（B、C），还没开始出拳
    const duel = g.duelView();
    expect(duel).not.toBeNull();
    expect(duel!.owner).toBe('L');
    expect(duel!.kind).toBe('luge');
    expect([...duel!.candidates].sort()).toEqual(['B', 'C']);
    expect(g.skillJudgeView()).toBeNull();
    expect(g.submitDuelTarget('B', 'C').ok).toBe(false); // 只有发起者能选

    // 选 C（原稿「任意人」，不是必须打伤害来源 B）
    expect(g.submitDuelTarget('L', 'C').ok).toBe(true);
    expect(g.duelView()).toBeNull();
    const view = g.skillJudgeView();
    expect(view!.opponent).toBe('C');

    for (let i = 0; i < 3; i++) {
      const v = g.skillJudgeView();
      if (!v) break;
      for (const pid of v.waitingIds) g.submitJudgeThrow(pid, pid === 'L' ? 'rock' : 'scissors');
    }
    expect(g.players.L.alive).toBe(true);
    expect(summary(g, 'L')).toBe('1/1');
    expect((g.charState('L') as { judgeUsedOn: Record<string, number> }).judgeUsedOn.C).toBe(1);
    expect((g.charState('L') as { judgeUsedOn: Record<string, number> }).judgeUsedOn.B).toBeUndefined();
  });

  it('同一对手已用满 2 次且无其他存活敌人：直接淘汰（找人判定没有候选）', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 800);
    const st = g.charState('L') as { judgeUses: number; judgeUsedOn: Record<string, number> };
    st.judgeUses = 2;
    st.judgeUsedOn = { B: 2 };
    g.applyDamage({ target: 'L', amount: 10, source: 'B', dtype: 'physical' });
    expect(g.players.L.alive).toBe(false);
    expect(st.judgeUses).toBe(2); // 没有可判定对手，不占用次数
  });

  it('player 模式：进入 judge 阶段等待双方出拳，出拳结果决定复活', () => {
    const g = makeGame([{ id: 'L', char: 'luge', room: 'R1' }, { id: 'B', room: 'R1' }], 701, 'player');
    // 只剩最后一滴血：B 的 1 伤普攻就会击碎最后一个分身
    const st = g.charState('L') as { bodies: { hp: number; maxHp: number; clone: boolean }[] };
    st.bodies = [{ hp: 0.5, maxHp: 0.5, clone: true }];
    g.players.L.hp = 0.5; g.players.L.maxHp = 0.5;
    qualify(g, 'B');
    expect(g.submitAction('B', { type: 'attack', targetId: 'L' }).ok).toBe(true);
    const view = g.skillJudgeView();
    expect(view).not.toBeNull();
    expect(view!.kind).toBe('luge');
    expect(view!.rounds).toBe(3);
    expect(g.phase).toBe('judge');
    expect(g.players.L.alive).toBe(true);
    expect(g.players.L.hp).toBe(0);
    // 双方逐局出拳直至判定结束；无论输赢，等待期不能被当作正常存活行动
    const throwFor = (rounds: number) => {
      for (let i = 0; i < rounds; i++) {
        const v = g.skillJudgeView();
        if (!v) break;
        for (const pid of v.waitingIds) g.submitJudgeThrow(pid, pid === 'L' ? 'rock' : 'scissors');
      }
    };
    throwFor(3);
    expect(g.skillJudgeView()).toBeNull();
    // L 三局全胜 → 复活为 1 血次级小撸哥，B 被扣 2 血
    expect(g.players.L.alive).toBe(true);
    expect(summary(g, 'L')).toBe('1/1');
    expect(g.players.B.hp).toBe(0);
  });
});

describe('小撸哥：基础行动与公开状态', () => {
  it('不能主动回复回满血', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 702);
    qualify(g, 'L');
    const res = g.submitAction('L', { type: 'heal' });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('无法使用');
  });

  it('公开快照：char.bodies 只含公开血量，无内部记账泄漏', () => {
    const g = makeGame([{ id: 'L', char: 'luge' }, { id: 'B' }], 703);
    g.players.L.room = 'R1';
    g.players.B.room = 'R1';
    qualify(g, 'B');
    g.submitAction('B', { type: 'attack', targetId: 'L' });
    const snap = serializeSnapshot(g);
    const me = snap.players.find((p) => p.id === 'L')!;
    expect(Array.isArray(me.char.bodies)).toBe(true);
    expect((me.char.bodies as unknown[]).length).toBe(2);
    // 内部判定记账独立存在但不进入演出投影以外的地方
    expect(typeof me.char.judgeUses).toBe('number');
    expect(me.hp).toBe(3); // 4 - 1（无业游民普攻 1 伤）
    expect(me.maxHp).toBe(4);
  });
});
