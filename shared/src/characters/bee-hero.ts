import type { CharDef, GameLike } from '../chardef.js';
import { STUNNED_KIND } from '../statuses.js';
import { fmtNum, type PlayerId } from '../types.js';

/**
 * 17. 蜜蜂侠（原作者：陆俞睿；《拔典2》第 36 页）
 *
 * 规则要点：
 * - 血量 3、攻击 2（原稿只给攻击 2，血量按默认 3 处理，A-33）；
 * - 攻击时**自动位移**：可锁定任意房间的敌人，振翅飞抵其所在房间再出手；
 *   若目标正在躲藏/隐身，则「找不到目标」，本次攻击无效（仍消耗行动）；
 * - 受到伤害时与来源判定（双方亲自出拳，平局再来一把）：
 *   赢 → 完全闪避本次伤害，并用尖刺刺击来源：2 伤 + 麻痹来源 1 回合（下回合无法行动）
 *   + **永久扣除来源 1 点血量上限**（下限 0.5，A-34）；
 *   输 → 正常受伤；
 * - **只剩 1 血时无法使用闪避反击**（当前血量 ≤ 1 时不触发判定）。
 *
 * 假设（见 docs/GAME_RULES.md）：
 * - A-33 原稿未给血量 → 默认 3 血；
 * - A-34 血量上限扣除下限 0.5，且当前血量同步压到新上限；
 * - A-35 闪避反击只响应「有存活来源、可被闪避」的伤害：爆炸/燃烧等环境伤害（noReflect）
 *   与精神秒杀不触发；尖刺属于技能伤害，不触发太极等受伤反弹。
 */

const BEE_STING_DAMAGE = 2;
const BEE_MAX_HP_FLOOR = 0.5;

/** 永久扣除血量上限：返回实际扣除值（0 表示已到下限） */
function drainMaxHp(game: GameLike, target: PlayerId, amount: number): number {
  const p = game.players[target];
  if (!p) return 0;
  const before = p.maxHp;
  const next = Math.max(BEE_MAX_HP_FLOOR, Math.round((before - amount) * 10000) / 10000);
  if (next === before) return 0;
  p.maxHp = next;
  // 血量上限下降后，当前血量不能高于新上限（不额外造成伤害）
  if (p.hp > p.maxHp) p.hp = p.maxHp;
  return Math.round((before - next) * 10000) / 10000;
}

export const beeHero: CharDef = {
  id: 'bee-hero',
  name: '蜜蜂侠',
  desc: '血量3、攻击2。攻击时自动位移：可锁定任意房间的敌人，振翅飞抵其所在房间再出手（2 伤）；若目标正在躲藏/隐身则找不到目标，本次攻击无效（仍消耗行动）。受到伤害时与来源判定（双方亲自出拳，平局再来一把）：赢则完全闪避本次伤害，并用尖刺刺击来源——2 伤、麻痹来源 1 回合（下回合无法行动）、永久扣除来源 1 点血量上限（最低 0.5）；输则正常受伤。只剩 1 血时无法使用闪避反击。',
  hp: 3,
  attack: 2,
  attackType: 'melee',
  attackDesc: '振翅突袭：锁定任意房间的一名敌人，自动飞抵其所在房间并造成 2 伤；目标躲藏/隐身时找不到目标，攻击无效（仍消耗行动）',
  init: () => ({ stings: 0 }),
  attackOverride: {
    validate: ({ game, actor, target }) => {
      if (target === actor) return '不能攻击自己';
      const tp = game.players[target];
      if (!tp || !tp.alive) return '目标不存在或已淘汰';
      // 塔墙隔绝：蜂群可以飞进房间，但不能穿过高塔石壁完成突袭
      if (game.towerWallBetween(actor, target)) return '高塔内外隔绝，无法飞抵目标';
      return null;
    },
    revealReason: () => '振翅突袭',
    execute: ({ game, actor, target }) => {
      const p = game.getPlayer(actor);
      const tp = game.getPlayer(target);
      const fromRoom = p.room;
      const sameRoom = game.isSameRoom(actor, target);
      const moves = sameRoom ? [] : game.relocatePlayer(actor, tp.room, game.isInTower(target));
      const presentation = { fromRoom, toRoom: tp.room, ...(moves.length ? { moves } : {}) };

      // 「若无法找到目标则无效」：躲藏/隐身目标仍可被指定，但飞过去找不到人，攻击落空且消耗行动
      if (tp.hidden || tp.invisible) {
        game.log('damage', `🐝 ${p.name} 振翅飞向 ${tp.room} 寻找 ${tp.name}，却找不到目标——攻击无效`,
          { pid: actor, target, room: tp.room, missed: true, presentation }, true);
        return;
      }

      const cd = game.charDef(actor);
      const amount = cd.attack ?? 2;
      game.log('damage', `🐝 ${p.name} 振翅突袭 ${tp.name}（伤害 ${fmtNum(amount)}，飞抵 ${tp.room}）`,
        { pid: actor, declared: true, source: actor, target, amount, room: tp.room, presentation }, true);
      const applied = game.applyDamage({
        target,
        amount,
        source: actor,
        dtype: cd.attackDtype || 'physical',
        isAttack: true,
        ...(cd.attackEffects && cd.attackEffects.length > 0 ? { effects: cd.attackEffects } : {}),
      });
      if (!applied.missed && !applied.deferred && applied.finalTarget !== actor) {
        cd.onAttackLanded?.({ game, actor, target: applied.finalTarget });
      }
    },
  },
  onBeforeDamage: ({ game, req, owner }) => {
    if (req.target !== owner) return;
    if (req.judgeResolved) return;
    const self = owner;
    const p = game.players[self];
    if (!p?.alive) return;
    // 只剩 1 血时无法使用闪避反击
    if (p.hp <= 1) return;
    // 精神秒杀不可闪避；爆炸/燃烧等环境伤害（noReflect）不触发
    if (req.instakill) return;
    if (req.noReflect) return;
    const source = req.source;
    if (!source || source === self || !game.players[source]?.alive) return;
    const throwName = (t: string) => (t === 'rock' ? '石头' : t === 'scissors' ? '剪刀' : '布');

    /** 判定成功：取消本次伤害 + 尖刺反击（2 伤 / 麻痹 1 回合 / 永久 -1 血量上限） */
    const sting = (detail: string, ties: number) => {
      const sp = game.players[source];
      const st = game.charState(self);
      st.stings = (typeof st.stings === 'number' ? st.stings : 0) + 1;
      game.log('trigger', `🐝 ${p.name} 闪避成功：${detail} → 完全闪避本次伤害，并用尖刺刺击 ${sp.name}`,
        { pid: self, source, counter: BEE_STING_DAMAGE, ties, stings: st.stings }, true);
      game.log('damage', `🐝 尖刺刺击 ${sp.name}（${fmtNum(BEE_STING_DAMAGE)} 伤）`,
        {
          pid: self, declared: true, source: self, target: source, amount: BEE_STING_DAMAGE, room: sp.room,
          presentation: { sting: true, counter: true },
        }, true);
      game.applyDamage({
        target: source,
        amount: BEE_STING_DAMAGE,
        source: self,
        dtype: 'physical',
        tag: 'sting',
        ignoreHide: true,
        // 尖刺是技能伤害：不触发太极等「受伤反弹」类被动（A-35）
        noReflect: true,
      });

      // 麻痹 + 永久削减血量上限（即使尖刺致死后复活/命数，也保留上限削减）
      if (sp.alive) {
        const drained = drainMaxHp(game, source, 1);
        if (drained > 0) {
          game.log('state', `🐝 ${sp.name} 的血量上限被永久扣除 ${fmtNum(drained)}（现为 ${fmtNum(sp.maxHp)}）`,
            { pid: source, maxHp: sp.maxHp, drained }, true);
        } else {
          game.log('state', `🐝 ${sp.name} 的血量上限已到下限（${fmtNum(sp.maxHp)}），不再扣除`,
            { pid: source, maxHp: sp.maxHp }, false);
        }
        game.addStatus(source, {
          kind: STUNNED_KIND,
          severity: 0,
          // 2 = 本回合末先扣 1，下回合生效并跳过，下回合末移除
          remainingRounds: 2,
          source: self,
        });
        if (game.hasStatus(source, STUNNED_KIND)) {
          game.log('trigger', `💫 ${sp.name} 被尖刺麻痹——下回合无法行动`, { pid: source, effect: STUNNED_KIND }, true);
        }
      }
    };

    if (game.rules.skillJudgeMode === 'serverRoll') {
      // 即时结算（AI 对局 / 测试场）：平局重掷直到分出胜负
      let result: 'win' | 'lose' | 'tie' = 'tie';
      let ties = 0;
      let guard = 0;
      let last = { a: 'rock', b: 'rock' } as { a: string; b: string };
      while (result === 'tie' && guard++ < 50) {
        const roll = game.rollJudgeThrows(self, source);
        last = { a: roll.a, b: roll.b };
        result = roll.result;
        if (result === 'tie') ties++;
      }
      const detail = `蜜蜂侠 ${throwName(last.a)} vs ${throwName(last.b)}${ties > 0 ? `（平局重掷 ${ties} 次）` : ''}`;
      if (result !== 'win') {
        game.log('trigger', `🐝 ${p.name} 受击判定失败：${detail} → 正常受伤`, { pid: self, source, result, ties }, true);
        return; // 正常承伤
      }
      sting(detail, ties);
      return 'skip'; // 本次伤害完全闪避
    }

    // player 模式：挂起本次伤害，双方亲自出拳；平局自动重赛
    req.judgeResolved = true;
    game.log('trigger', `🐝 ${p.name} 受到 ${game.players[source].name} 的伤害，进入闪避判定（双方亲自出拳，平局再来一把）`,
      { pid: self, source, isAttack: req.isAttack === true }, true);
    return {
      deferTo: {
        kind: 'bee',
        owner: self,
        opponent: source,
        rounds: 1,
        rerollTie: true,
        label: '蜜蜂侠闪避判定',
        resolve: (wins: number) => {
          if (wins > 0) {
            sting('猜拳胜利', 0);
            return;
          }
          game.log('trigger', `🐝 ${p.name} 闪避判定失败 → 正常受伤`, { pid: self, source }, true);
          game.applyDamage(req); // req.judgeResolved 已置 true，补结算不会再触发判定
        },
      },
    };
  },
  aiStrategy: ({ game, me, alive }) => {
    // 只剩 1 血时无法闪避反击，优先回血保命
    if (me.hp <= 1 && me.hp < me.maxHp) return { type: 'heal' };
    const targets = alive
      .filter((p) => !(game.players[p].hidden || game.players[p].invisible))
      .sort((a, b) => game.players[a].hp - game.players[b].hp);
    const target = targets[0];
    return target ? { type: 'attack', targetId: target } : undefined;
  },
};
