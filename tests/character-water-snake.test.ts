/**
 * 飞天水螅（Issue #71，本地实现）规则回归
 *
 * 覆盖：
 *  - 造塔（2 次行动）、塔内外隔绝（算作新房间、房间级效果不穿透）；
 *  - 塔内压制：敌人行动前判定（胜=正常、平=行动无效、负=攻击自己）；
 *  - 吸/吹：吸拉近一格；吹把塔内或同房间敌人统一吹到指定其他房间；
 *  - 亡魂：死后不可被攻击、仍参与猜拳、只能使用吸/吹。
 */

import { describe, it, expect } from 'vitest';
import { Game } from '../shared/src/engine.js';
import { CHARACTERS } from '../shared/src/characters/index.js';
import { sealAction } from '../shared/src/action-locks.js';
import { aiDecideAction } from '../server/src/ai.js';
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

/** 固定猜拳结果：0=石头 1=剪刀 2=布（先 a 后 b） */
function forceThrows(g: Game, seq: number[]): void {
  const original = g.rng.int.bind(g.rng);
  let i = 0;
  (g.rng as unknown as { int: (n: number) => number }).int = (n: number) => {
    if (i < seq.length) return Math.min(seq[i++], n - 1);
    return original(n);
  };
}

/** 直接把高塔设为建成状态（A 为飞天水螅） */
function buildTowerDirectly(g: Game, baseRoom = 'R1', owner = 'A'): void {
  const st = g.charState(owner);
  st.towerBaseRoom = baseRoom;
  st.towerHp = 6;
  st.buildProgress = 2;
  st.inTower = true;
}

describe('飞天水螅：造塔', () => {
  it('消耗两次行动造完；建成后进入塔内并算作新房间', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';

    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'buildTower' }).ok).toBe(true);
    expect(g.charState('A').buildProgress).toBe(1);
    expect(g.charState('A').towerBaseRoom).toBeNull();

    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'buildTower' }).ok).toBe(true);
    expect(g.charState('A').buildProgress).toBe(2);
    expect(g.charState('A').towerBaseRoom).toBe('R1');
    expect(g.charState('A').inTower).toBe(true);
    expect(g.players.A.char.inTower).toBe(true);
    expect(g.roomMembers('R1')).toEqual(['B']);
    expect(g.isSameRoom('A', 'B')).toBe(false);
  });

  it('塔内外隔绝：塔内玩家不计入房间成员，也不能被塔外直接攻击', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    buildTowerDirectly(g, 'R1');
    g.charState('B').inTower = true;

    // 塔内玩家不计入原房间成员（AOE/三刀等房间级效果不穿透塔壁）
    expect(g.roomMembers('R1')).toEqual([]);
    // 一人塔内、一人塔外：不算同房间
    g.charState('B').inTower = false;
    expect(g.isSameRoom('A', 'B')).toBe(false);
    // 塔外不能攻击塔内
    throws(g, { B: 'rock', A: 'scissors' });
    const r = g.submitAction('B', { type: 'attack', targetId: 'A' });
    expect(r.ok).toBe(false);
    expect(String(r.error)).toContain('隔绝');
  });

  it('离开高塔后恢复普通房间状态', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    buildTowerDirectly(g, 'R1');
    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'move', room: 'R2' }).ok).toBe(true);
    expect(g.charState('A').inTower).toBe(false);
    expect(g.players.A.room).toBe('R2');
  });
});

describe('飞天水螅：高塔耐久与禁疗', () => {
  it('无法主动回复，AI 也不会选择回复', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    g.players.A.hp = 1;
    throws(g, { A: 'rock', B: 'scissors' });

    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      expect(aiDecideAction(g, 'A', difficulty).type).not.toBe('heal');
    }
    expect(aiDecideAction(g, 'A', 'normal')).toMatchObject({ type: 'buildTower' });
    const result = g.submitAction('A', { type: 'heal' });
    expect(result.ok).toBe(false);
    expect(String(result.error)).toContain('无法使用该行动');
    expect(g.players.A.hp).toBe(1);
    expect(g.phase).toBe('act');
  });

  it('伍六七三刀先被高塔吸收，塔内玩家安全且塔只扣 3 耐久', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    buildTowerDirectly(g, 'R1');
    g.addDeferred({ kind: 'wuliuqi-slash', room: 'R1', explodeRound: g.roundNo, createdAtRound: g.roundNo });

    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'skip' }).ok).toBe(true);

    expect(g.players.A.hp).toBe(3);
    expect(g.players.A.alive).toBe(true);
    expect(g.players.A.char.inTower).toBe(true);
    expect(g.charState('A').towerHp).toBe(3);
    expect(g.players.B.alive).toBe(false);
    expect(g.logs.find((log) => log.data?.towerHit === true)?.data).toMatchObject({
      tower: 'R1', amount: 3, hpBefore: 6, hpAfter: 3, tag: 'wuliuqi-slash',
    });
  });

  it('三刀打塌高塔时，被弹出的塔内玩家也不会吃该批剩余伤害', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    buildTowerDirectly(g, 'R1');
    g.charState('A').towerHp = 2;
    g.addDeferred({ kind: 'wuliuqi-slash', room: 'R1', explodeRound: g.roundNo, createdAtRound: g.roundNo });

    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'skip' }).ok).toBe(true);

    expect(g.players.A.hp).toBe(3);
    expect(g.players.A.alive).toBe(true);
    expect(g.players.A.char.inTower).toBe(false);
    expect(g.charState('A').towerBaseRoom).toBeNull();
    expect(g.players.B.alive).toBe(false);
  });

  it('大伊万爆炸被 6 耐久高塔吸收，塔内玩家无事发生，塔坍塌并弹出玩家', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    buildTowerDirectly(g, 'R1');
    g.addDeferred({ kind: 'ivan', room: 'R1', source: 'B', explodeRound: g.roundNo, createdAtRound: g.roundNo });

    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'skip' }).ok).toBe(true);

    expect(g.players.A.hp).toBe(3);
    expect(g.players.A.alive).toBe(true);
    expect(g.players.A.char.inTower).toBe(false);
    expect(g.charState('A').towerBaseRoom).toBeNull();
    expect(g.charState('A').towerHp).toBe(0);
    expect(g.players.B.alive).toBe(false);
    expect(g.logs.find((log) => log.data?.towerHit === true)?.data).toMatchObject({
      tower: 'R1', amount: 6, hpBefore: 6, hpAfter: 0, tag: 'ivan',
    });
    expect(g.logs.find((log) => log.data?.towerCollapse === true)?.data).toMatchObject({
      tower: 'R1', source: 'B',
    });
  });

  it('塔内无人时大伊万仍击中高塔：塔承伤爆炸坍塌，塔外玩家正常淘汰（Issue #128 定案）', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    buildTowerDirectly(g, 'R1');
    // 水螅走出塔：塔仍在 R1，但塔内已无人——高塔是房间内实体结构，仍会被炸毁
    g.relocatePlayer('A', 'R1', false);
    expect(g.players.A.char.inTower).toBe(false);
    g.addDeferred({ kind: 'ivan', room: 'R1', source: 'B', explodeRound: g.roundNo, createdAtRound: g.roundNo });

    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'skip' }).ok).toBe(true);

    // 塔承伤爆炸：999999 溢出 → 吸收 6 点并坍塌
    expect(g.logs.find((log) => log.data?.towerHit === true)?.data).toMatchObject({
      tower: 'R1', amount: 6, hpBefore: 6, hpAfter: 0, tag: 'ivan',
    });
    expect(g.logs.some((log) => log.data?.towerCollapse === true)).toBe(true);
    expect(g.charState('A').towerBaseRoom).toBeNull();
    expect(g.charState('A').towerHp).toBe(0);
    // 塔壁只豁免塔内玩家：塔外玩家正常承伤——B 淘汰；A 吃满伊万 → 化为亡魂
    expect(g.players.B.alive).toBe(false);
    expect(g.charState('A').posthumous).toBe(true);
    expect(g.players.A.hp).toBe(0);
  });

  it('塔内无人时伍六七三刀仍击中高塔：塔扣耐久，塔外玩家正常受伤（Issue #128 定案）', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    g.players.B.maxHp = 30;
    g.players.B.hp = 30;
    buildTowerDirectly(g, 'R1');
    g.relocatePlayer('A', 'R1', false); // 水螅出塔，塔内无人
    g.addDeferred({ kind: 'wuliuqi-slash', room: 'R1', explodeRound: g.roundNo, createdAtRound: g.roundNo });

    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'skip' }).ok).toBe(true);

    // 塔被三刀击中：一波吸收 3 点耐久（6→3），未坍塌
    expect(g.logs.find((log) => log.data?.towerHit === true)?.data).toMatchObject({
      tower: 'R1', amount: 3, hpBefore: 6, hpAfter: 3, tag: 'wuliuqi-slash',
    });
    expect(g.charState('A').towerBaseRoom).toBe('R1');
    expect(g.charState('A').towerHp).toBe(3);
    // 塔外玩家正常吃满三刀（3×1 伤）
    expect(g.players.B.hp).toBe(27);
    expect(g.players.B.alive).toBe(true);
  });

  it('只有敌方在塔内时塔仍承伤：塔保护所有塔内玩家，塔外玩家正常结算', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    buildTowerDirectly(g, 'R1');
    g.relocatePlayer('A', 'R1', false); // 水螅出塔
    g.relocatePlayer('B', 'R1', true); // 敌人被吸进塔内
    expect(g.players.B.char.inTower).toBe(true);
    g.addDeferred({ kind: 'ivan', room: 'R1', source: 'A', explodeRound: g.roundNo, createdAtRound: g.roundNo });

    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'skip' }).ok).toBe(true);

    // 塔为塔内敌人承伤：999999 耐久溢出 → 吸收 6 点并坍塌
    expect(g.logs.find((log) => log.data?.towerHit === true)?.data).toMatchObject({
      tower: 'R1', amount: 6, hpBefore: 6, hpAfter: 0, tag: 'ivan',
    });
    expect(g.logs.some((log) => log.data?.towerCollapse === true)).toBe(true);
    // 塔内敌人受塔壁保护（坍塌弹出但不吃同一波伊万）；塔外水螅正常承伤 → 亡魂
    expect(g.players.B.alive).toBe(true);
    expect(g.players.B.char.inTower).toBe(false);
    expect(g.charState('A').posthumous).toBe(true);
  });
});

describe('飞天水螅：塔内压制判定', () => {
  function towerFight(): Game {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    buildTowerDirectly(g, 'R1');
    g.charState('B').inTower = true;
    throws(g, { B: 'rock', A: 'scissors' }); // B 获得行动资格
    return g;
  }

  it('判定胜利 → 正常行动', () => {
    const g = towerFight();
    forceThrows(g, [0, 1]); // B 石头 vs A 剪刀 → B 胜
    const r = g.submitAction('B', { type: 'attack', targetId: 'A' });
    expect(r.ok).toBe(true);
    expect(g.players.A.hp).toBe(2); // 3 - 1
  });

  it('平局 → 本次行动无效（仍消耗行动）', () => {
    const g = towerFight();
    forceThrows(g, [0, 0]); // 平局
    const r = g.submitAction('B', { type: 'attack', targetId: 'A' });
    expect(r.ok).toBe(true);
    expect(g.players.A.hp).toBe(3); // 没有造成伤害
    expect(g.roundNo).toBe(2); // 行动已消耗，回合推进
    expect(g.logs.map((l) => l.text).join('\n')).toContain('本次行动无效');
  });

  it('判定失败 → 攻击自己', () => {
    const g = towerFight();
    forceThrows(g, [1, 0]); // B 剪刀 vs A 石头 → B 败
    const r = g.submitAction('B', { type: 'attack', targetId: 'A' });
    expect(r.ok).toBe(true);
    expect(g.players.A.hp).toBe(3); // 原目标没受伤
    expect(g.players.B.hp).toBe(1); // 自伤 1（默认角色 2 血）
    expect(g.logs.map((l) => l.text).join('\n')).toContain('攻击自己');
  });
});

describe('飞天水螅：吸 / 吹', () => {
  it('吹走宿主时，鬼影一起移动到指定落点', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }, { id: 'C', char: 'ghost' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    g.players.C.room = 'R3';
    throws(g, { A: 'scissors', B: 'scissors', C: 'rock' });
    expect(g.submitAction('C', { type: 'possess', targetId: 'B' }).ok).toBe(true);
    throws(g, { A: 'rock', B: 'scissors', C: 'scissors' });
    expect(g.submitAction('A', { type: 'blow', targetId: 'B', room: 'R3' }).ok).toBe(true);
    expect(g.players.B.room).toBe('R3');
    expect(g.players.C.room).toBe('R3');
    expect(g.logs.find(log => log.data?.actionName === 'blow')?.data?.presentation).toMatchObject({
      room: 'R3',
      moves: [
        { pid: 'B', fromRoom: 'R1', toRoom: 'R3' },
        { pid: 'C', fromRoom: 'R1', toRoom: 'R3' },
      ],
    });
  });

  it('吸：其他房间 → 自己房间，再吸 → 塔内', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    buildTowerDirectly(g, 'R1');

    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'inhale', targetId: 'B' }).ok).toBe(true);
    expect(g.players.B.room).toBe('R1');
    expect(g.charState('B').inTower === true).toBe(false);

    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'inhale', targetId: 'B' }).ok).toBe(true);
    expect(g.charState('B').inTower).toBe(true);
  });

  it('吹：塔内敌人 → 玩家指定房间', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }, { id: 'C' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    g.players.C.room = 'R3';
    buildTowerDirectly(g, 'R1');
    g.charState('B').inTower = true;

    throws(g, { A: 'rock', B: 'scissors', C: 'scissors' });
    expect(g.submitAction('A', { type: 'blow', targetId: 'B', room: 'R2' }).ok).toBe(true);
    expect(g.charState('B').inTower).toBe(false);
    expect(g.players.B.room).toBe('R2');
    expect(g.logs.find(log => log.type === 'action' && log.data?.actionName === 'blow')?.data).toMatchObject({
      presentation: { room: 'R2', moves: [{ pid: 'B', fromRoom: 'R1', toRoom: 'R2', tower: 'exit' }] },
    });
  });

  it('吹：同房间敌人 → 玩家指定房间', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }, { id: 'C' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    g.players.C.room = 'R3';

    throws(g, { A: 'rock', B: 'scissors', C: 'scissors' });
    expect(CHARACTERS['water-snake'].actions?.find((a) => a.name === 'blow')).toMatchObject({
      roomHint: true,
      roomExcludeCurrent: true,
      targetHint: 'sameRoomOrTowerPlayer',
    });
    expect(g.submitAction('A', { type: 'blow', targetId: 'B', room: 'R2' }).ok).toBe(true);
    expect(g.players.B.room).toBe('R2');
  });

  it('吹：拒绝缺少落点、当前房间、不存在房间和异房间目标', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }, { id: 'C' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    g.players.C.room = 'R3';
    throws(g, { A: 'rock', B: 'scissors', C: 'scissors' });

    expect(g.submitAction('A', { type: 'blow', targetId: 'B' })).toMatchObject({ ok: false, error: expect.stringContaining('落点') });
    expect(g.submitAction('A', { type: 'blow', targetId: 'B', room: 'R1' })).toMatchObject({ ok: false, error: expect.stringContaining('当前房间') });
    expect(g.submitAction('A', { type: 'blow', targetId: 'B', room: 'R404' })).toMatchObject({ ok: false, error: expect.stringContaining('不存在') });
    expect(g.submitAction('A', { type: 'blow', targetId: 'C', room: 'R2' })).toMatchObject({ ok: false, error: expect.stringContaining('只能吹') });
    expect(g.players.B.room).toBe('R1');
    expect(g.players.C.room).toBe('R3');
  });
});

describe('飞天水螅：攻击高塔与坍塌', () => {
  it('塔外玩家可攻击高塔；耐久归零坍塌并弹出塔内玩家', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    buildTowerDirectly(g, 'R1');

    throws(g, { B: 'rock', A: 'scissors' });
    const snap = g.snapshot() as unknown as { extraActions: { key: string }[] };
    expect(snap.extraActions.map((a) => a.key)).toContain('attackTower');
    g.charState('A').towerHp = 1;
    expect(g.submitAction('B', { type: 'attackTower' }).ok).toBe(true);

    expect(g.charState('A').towerHp).toBe(0);
    expect(g.charState('A').towerBaseRoom).toBeNull();
    expect(g.charState('A').inTower).toBe(false);

    // 坍塌后可以重新造塔
    throws(g, { A: 'rock', B: 'scissors' });
    expect(g.submitAction('A', { type: 'buildTower' }).ok).toBe(true);
    expect(g.charState('A').buildProgress).toBe(1);
  });

  it('塔内玩家也能攻击高塔（需先通过塔内压制判定）', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    buildTowerDirectly(g, 'R1');
    g.charState('B').inTower = true;
    g.charState('A').towerHp = 1;

    throws(g, { B: 'rock', A: 'scissors' });
    forceThrows(g, [0, 1]); // 压制判定：B 石头 vs A 剪刀 → B 胜，可正常行动
    expect(g.submitAction('B', { type: 'attackTower' }).ok).toBe(true);
    expect(g.charState('A').towerBaseRoom).toBeNull();
    expect(g.players.B.char.inTower === true).toBe(false); // 坍塌后被弹出
  });
});

describe('飞天水螅：吸/吹多目标', () => {
  it('一次吸可同时把多名敌人吸到身边/塔内', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }, { id: 'C' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R2';
    g.players.C.room = 'R3';
    buildTowerDirectly(g, 'R1');

    throws(g, { A: 'rock', B: 'scissors', C: 'scissors' });
    expect(g.submitAction('A', { type: 'inhale', targetIds: ['B', 'C'] }).ok).toBe(true);
    expect(g.players.B.room).toBe('R1');
    expect(g.players.C.room).toBe('R1');
    expect(g.logs.find(log => log.type === 'action' && log.data?.actionName === 'inhale')?.data).toMatchObject({
      presentation: { targetIds: ['B', 'C'], moves: [
        { pid: 'B', fromRoom: 'R2', toRoom: 'R1' },
        { pid: 'C', fromRoom: 'R3', toRoom: 'R1' },
      ] },
    });
  });

  it('一次吹可同时把多名塔内敌人吹到指定房间', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }, { id: 'C' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    g.players.C.room = 'R1';
    buildTowerDirectly(g, 'R1');
    g.charState('B').inTower = true;
    g.charState('C').inTower = true;

    throws(g, { A: 'rock', B: 'scissors', C: 'scissors' });
    expect(g.submitAction('A', { type: 'blow', targetIds: ['B', 'C'], room: 'R2' }).ok).toBe(true);
    expect(g.players.B.char.inTower === true).toBe(false);
    expect(g.players.C.char.inTower === true).toBe(false);
    expect(g.players.B.room).toBe('R2');
    expect(g.players.C.room).toBe('R2');
  });

  it('AI 吹飞时会选择合法落点房间', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }, { id: 'C' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    g.players.C.room = 'R3';
    buildTowerDirectly(g, 'R1');
    g.charState('B').inTower = true;
    throws(g, { A: 'rock', B: 'scissors', C: 'scissors' });

    const action = aiDecideAction(g, 'A', 'normal');
    expect(action).toMatchObject({ type: 'blow', targetId: 'B', room: 'R2' });
    expect(g.submitAction('A', action).ok).toBe(true);
    expect(g.players.B.room).toBe('R2');
  });
});

describe('飞天水螅：塔内压制（双方亲自出拳）', () => {
  function towerJudgeGame(): Game {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }], 61, { skillJudgeMode: 'player' });
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    buildTowerDirectly(g, 'R1');
    g.charState('B').inTower = true;
    throws(g, { B: 'rock', A: 'scissors' });
    return g;
  }

  it('平局 → 本次行动无效（仍消耗行动）', () => {
    const g = towerJudgeGame();
    expect(g.submitAction('B', { type: 'attack', targetId: 'A' }).ok).toBe(true);
    expect(g.phase).toBe('judge');
    expect(g.skillJudgeView()?.label).toBe('塔内压制判定');
    g.submitJudgeThrow('A', 'rock');
    g.submitJudgeThrow('B', 'rock'); // 平局
    expect(g.players.A.hp).toBe(3);
    expect(g.roundNo).toBe(2);
    expect(g.logs.map((l) => l.text).join('\n')).toContain('本次行动无效');
  });

  it('飞天水螅胜 → 敌人攻击自己', () => {
    const g = towerJudgeGame();
    g.submitAction('B', { type: 'attack', targetId: 'A' });
    g.submitJudgeThrow('A', 'rock');
    g.submitJudgeThrow('B', 'scissors'); // 蛇胜 → 敌人自伤
    expect(g.players.A.hp).toBe(3);
    expect(g.players.B.hp).toBe(1);
  });

  it('敌人胜 → 正常行动', () => {
    const g = towerJudgeGame();
    g.submitAction('B', { type: 'attack', targetId: 'A' });
    g.submitJudgeThrow('A', 'scissors');
    g.submitJudgeThrow('B', 'rock'); // 敌人胜 → 正常攻击
    expect(g.players.A.hp).toBe(2);
  });
});

describe('飞天水螅：亡魂（死后继续参与）', () => {
  it('化为亡魂时解除燃烧、附身、封印和废人弱，后续也不再施加', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B', char: 'ghost' }, { id: 'C' }]);
    g.addStatus('A', { kind: 'burning', severity: .5, appliedRound: 0 });
    g.addStatus('A', { kind: 'possessed', source: 'B' });
    g.addStatus('B', { kind: 'possessing', data: { host: 'A' } });
    g.players.B.invisible = true;
    g.charState('B').possessing = 'A';
    expect(sealAction(g, 'A', 'inhale').ok).toBe(true);
    g.addStatus('A', { kind: 'crippled' });
    expect(g.hasStatus('A', 'crippled')).toBe(true);

    g.applyDamage({ target: 'A', amount: 3, dtype: 'special', aoe: true });
    expect(g.charState('A').posthumous).toBe(true);
    expect(g.players.A.invisible).toBe(true);
    expect(g.players.B.invisible).toBe(false);
    expect(g.hasStatus('B', 'possessing')).toBe(false);

    g.addStatus('A', { kind: 'burning', severity: .5, appliedRound: 0 });
    g.addStatus('A', { kind: 'crippled' });
    expect(g.hasStatus('A', 'crippled')).toBe(false);
    expect(sealAction(g, 'A', 'inhale').ok).toBe(false);
    g.tickStatuses();
    // 废人弱已并入 effects：化为亡魂后再施加不生效，快照里也没有任何残留
    expect(g.snapshot().players.find(p => p.id === 'A')).toMatchObject({ effects: [], actionLocks: [] });
    expect(g.snapshot().players.find(p => p.id === 'A')?.statuses).toBeUndefined();
    expect(g.logs.some(log => log.text.includes('燃烧结算'))).toBe(false);
  });

  it('致死 → 化为亡魂：hp 0、不可被攻击、仍参与猜拳、只能吸/吹', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }, { id: 'C' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    g.players.C.room = 'R3';
    g.players.A.hp = 1;
    throws(g, { B: 'rock', A: 'scissors', C: 'scissors' });
    expect(g.submitAction('B', { type: 'attack', targetId: 'A' }).ok).toBe(true);
    expect(g.players.A.alive).toBe(true); // 没有真正死亡
    expect(g.players.A.hp).toBe(0);
    expect(g.charState('A').posthumous).toBe(true);
    expect(g.players.A.invisible).toBe(true);

    // 亡魂免疫伤害（AOE 也不掉血）
    g.applyDamage({ target: 'A', amount: 9, source: 'B', dtype: 'special', aoe: true });
    expect(g.players.A.hp).toBe(0);
    expect(g.players.A.alive).toBe(true);

    // 亡魂仍参与猜拳；不能用普通攻击，但可以吸
    g.players.B.room = 'R2';
    throws(g, { A: 'rock', B: 'scissors', C: 'scissors' });
    expect(g.phase).toBe('act');
    expect(g.submitAction('A', { type: 'attack', targetId: 'B' }).ok).toBe(false);
    expect(g.submitAction('A', { type: 'inhale', targetId: 'B' }).ok).toBe(true);
    expect(g.players.B.room).toBe('R1');
  });

  it('血量归零且仅剩一名幸存者时立即获胜', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    g.players.A.hp = 1;

    throws(g, { B: 'rock', A: 'scissors' });
    expect(g.submitAction('B', { type: 'attack', targetId: 'A' }).ok).toBe(true);

    expect(g.players.A.alive).toBe(true);
    expect(g.players.A.hp).toBe(0);
    expect(g.charState('A').posthumous).toBe(true);
    expect(g.phase).toBe('over');
    expect(g.winner).toBe('B');
  });

  it('血量归零但仍有其他幸存者时继续对局', () => {
    const g = makeGame([{ id: 'A', char: 'water-snake' }, { id: 'B' }, { id: 'C' }]);
    g.players.A.room = 'R1';
    g.players.B.room = 'R1';
    g.players.C.room = 'R2';
    g.players.A.hp = 1;

    throws(g, { B: 'rock', A: 'scissors', C: 'scissors' });
    expect(g.submitAction('B', { type: 'attack', targetId: 'A' }).ok).toBe(true);

    expect(g.players.A.hp).toBe(0);
    expect(g.isOver()).toBe(false);
    expect(g.aliveIds()).toEqual(expect.arrayContaining(['A', 'B', 'C']));
  });
});
