// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { SnapPlayer } from '../../shared/src/protocol.js';
import { PLAYER_STATUS_READERS, playerStatusItems } from '../../client/src/battle/status-readers.js';
import { formatHp } from '../../client/src/battle/status-types.js';

function player(overrides: Partial<SnapPlayer> = {}): SnapPlayer {
  return {
    id: 'A', name: 'A', charId: 'gojo', charName: '五条悟', hp: 2, maxHp: 3,
    room: 'R1', originRoom: 'R1', alive: true, type: 'human', hidden: false, invisible: false,
    char: {}, ...overrides,
  };
}

describe('角色公开状态', () => {
  it('区分同回合的手持与已投掷炸弹，并显示老虎机的目标房间和落地回合', () => {
    const items = playerStatusItems(player({ charId: 'slot-hero', char: {
      money: 5, keys: 2, machine: { thrown: true, landed: false, room: 'R3', at: 8 },
      bombs: [{ id: 'a', at: 9, kind: 'small', room: null }, { id: 'b', at: 9, kind: 'ivan', room: 'R2' }],
    } }));
    expect(items.filter(item => item.inventory).map(item => item.key)).toEqual([
      'slot-money', 'slot-keys', 'slot-bomb-a', 'slot-machine',
    ]);
    expect(items.find(item => item.key === 'slot-bomb-b')?.label).toBe('已投掷大伊万');
    expect(items.find(item => item.key === 'slot-machine')).toMatchObject({ value: 'R3 · 飞行中', detail: expect.stringContaining('第 8 回合') });
  });

  it('格式化小数血量且只保留两位小数', () => {
    expect(formatHp(3)).toBe('3');
    expect(formatHp(1.234)).toBe('1.23');
  });

  it('汇总躲藏、领域、复活与攻击变化等公开状态', () => {
    const p = player({
      hidden: true,
      invisible: true,
      char: { domain: true, livesLeft: 2, attackOverride: 4.5, aim: 'B' },
    });
    const items = playerStatusItems(p, [player(), player({ id: 'B', name: '目标 B' })]);
    expect(items.map((item) => item.key)).toEqual(expect.arrayContaining([
      'alive', 'hidden', 'invisible', 'domain', 'lives', 'aim', 'attack-override',
    ]));
    expect(items.find((item) => item.key === 'aim')?.value).toBe('目标 B');
    expect(items.find((item) => item.key === 'attack-override')?.value).toBe('攻击力 4.5');
    expect(PLAYER_STATUS_READERS.length).toBeGreaterThan(0);
    expect(new Set(items.map((item) => item.key)).size).toBe(items.length);
  });

  it('淘汰后不展示仅存活时生效的状态', () => {
    const items = playerStatusItems(player({ alive: false, hp: 0, hidden: true, char: { domain: true } }));
    expect(items.map((item) => item.key)).toEqual(['alive']);
    expect(items[0]).toMatchObject({ value: '已淘汰', tone: 'bad' });
  });

  it('不展示未揭示出拳或未知私有字段', () => {
    const items = playerStatusItems(player({ char: { history: ['rock', 'paper'], pendingThrow: 'scissors', secret: 42 } }));
    const serialized = JSON.stringify(items);
    expect(serialized).not.toContain('rock');
    expect(serialized).not.toContain('paper');
    expect(serialized).not.toContain('scissors');
    expect(serialized).not.toContain('secret');
  });

  it('燃烧状态：展示每回合伤害与来源，忽略未知状态与私有字段', () => {
    const p = player({
      effects: [
        { kind: 'burning', severity: 0.5, remainingRounds: null, source: 'B' },
        { kind: 'unknown-future-status', severity: 3 },
      ],
    });
    const items = playerStatusItems(p, [player(), player({ id: 'B', name: '弓箭手 B' })]);
    const burning = items.find((item) => item.key === 'status-burning');
    expect(burning).toBeTruthy();
    expect(burning!.value).toBe('每回合 0.5 伤害');
    expect(burning!.detail).toContain('弓箭手 B');
    expect(burning!.tone).toBe('bad');
    // 未知状态安全忽略，且不泄漏未知 kind
    expect(JSON.stringify(items)).not.toContain('unknown-future-status');
  });

  it('被辱骂状态（聚合计数，Issue #134）：展示层数与最近辱骂者', () => {
    const p = player({ effects: [{ kind: 'insulted', severity: 0, remainingRounds: null, stacks: 2, source: 'D2' }] });
    const items = playerStatusItems(p, [player({ id: 'D2', name: '大贱客 D2' })]);
    const insulted = items.find((item) => item.key === 'status-insulted');
    expect(insulted).toBeTruthy();
    expect(insulted!.label).toBe('被辱骂');
    expect(insulted!.value).toBe('2/3 次');
    expect(insulted!.detail).toContain('叠加');
    expect(insulted!.detail).toContain('大贱客 D2');
    expect(insulted!.tone).toBe('bad');
    // 层数超过 3 的异常数据安全钳制到 3
    const clamped = playerStatusItems(player({ effects: [{ kind: 'insulted', stacks: 7 }] }));
    expect(clamped.find((item) => item.key === 'status-insulted')?.value).toBe('3/3 次');
    // 旧攻击者侧私有记账（char.insults）不再被读取
    expect(JSON.stringify(items)).not.toContain('insults');
  });

  it('淘汰后不展示燃烧等持续状态（死亡清理后的快照）', () => {
    const p = player({ alive: false, hp: 0, effects: [{ kind: 'burning', severity: 0.5 }] });
    const items = playerStatusItems(p);
    expect(items.map((item) => item.key)).toEqual(['alive']);
  });

  it('鬼影附身：展示被附身来源与附身中宿主', () => {
    const host = player({ effects: [{ kind: 'possessed', severity: 1, source: 'G' }] });
    const ghost = player({
      id: 'G', name: '鬼影', char: { possessing: 'A' },
      effects: [{ kind: 'possessing', severity: 0 }],
    });
    const hostItems = playerStatusItems(host, [host, ghost]);
    const possessed = hostItems.find((item) => item.key === 'status-possessed');
    expect(possessed).toBeTruthy();
    expect(possessed!.value).toBe('每回合 1 伤害');
    expect(possessed!.detail).toContain('鬼影');
    expect(possessed!.tone).toBe('bad');

    const ghostItems = playerStatusItems(ghost, [host, ghost]);
    const possessing = ghostItems.find((item) => item.key === 'status-possessing');
    expect(possessing).toBeTruthy();
    expect(possessing!.value).toBe('无法被锁定');
    expect(possessing!.detail).toContain('折磨');
  });

  it('骑乘中：展示剩余回合与攻击强化', () => {
    const p = player({ charId: 'wild-hunt', effects: [{ kind: 'mounted', severity: 0, remainingRounds: 2 }] });
    const items = playerStatusItems(p, [p]);
    const mounted = items.find((item) => item.key === 'status-mounted');
    expect(mounted).toBeTruthy();
    expect(mounted!.value).toContain('剩余 2 回合');
    expect(mounted!.detail).toContain('6 伤');
    expect(mounted!.tone).toBe('good');
  });

  it('小撸哥：展示分身数量/各自血量与复活判定剩余次数（Issue #2）', () => {
    const p = player({
      charId: 'luge', charName: '小撸哥', hp: 3, maxHp: 4,
      char: { bodies: [{ hp: 1.5, maxHp: 2, clone: true }, { hp: 1.5, maxHp: 2, clone: true }], judgeUses: 1 },
    });
    const items = playerStatusItems(p, [p]);
    const bodies = items.find((item) => item.key === 'luge-bodies');
    expect(bodies).toBeTruthy();
    expect(bodies!.value).toBe('2 个 · 1.5/2 · 1.5/2');
    expect(bodies!.detail).toContain('单体攻击只打一个分身');
    expect(bodies!.tone).toBe('good');
    const revive = items.find((item) => item.key === 'luge-revive');
    expect(revive!.value).toBe('已用 1/3 次');
    // 异常数据安全降级：非法 bodies 不渲染分身条目
    const broken = player({ charId: 'luge', char: { bodies: [{ hp: 'x' }, null] } });
    expect(playerStatusItems(broken, [broken]).map((item) => item.key)).not.toContain('luge-bodies');
  });

  it('高塔/亡魂：展示塔内外隔绝、造塔进度与亡魂状态', () => {
    const inside = player({ charId: 'water-snake', char: { towerBaseRoom: 'R1', buildProgress: 2, inTower: true } });
    const insideKeys = playerStatusItems(inside, [inside]).map((item) => item.key);
    expect(insideKeys).toEqual(expect.arrayContaining(['tower-built', 'tower-inside']));

    const building = player({ charId: 'water-snake', char: { buildProgress: 1 } });
    expect(playerStatusItems(building, [building]).map((item) => item.key)).toContain('tower-building');

    const dead = player({ charId: 'water-snake', hp: 0, char: { posthumous: true } });
    const deadItems = playerStatusItems(dead, [dead]);
    const undead = deadItems.find((item) => item.key === 'posthumous');
    expect(undead).toBeTruthy();
    expect(undead!.value).toBe('不可被攻击');
  });
});
