import { characterAi } from './ai-strategies.js';
import type { CharDef } from '../chardef.js';
import { mentalKill } from '../mental.js';
import { INSULTED_KIND } from '../statuses.js';
import { fmtNum } from '../types.js';

/** 8. 大贱客：在场自动吸引全场伤害（仅伤害，不转移效果；精神伤害不转移）；
 *  辱骂为跟随目标的聚合状态（Issue #134）：不同辱骂者叠加，同一目标累计 3 次精神淘汰 */
export const dajianke: CharDef = {
  id: 'dajianke',
  aiStrategy: characterAi.firstInRoom,
  name: '大贱客',
  desc: '血量3。被动：在场时自动吸引全场非精神伤害（含AOE与延迟伤害）——伤害转移至大贱客，仅转移伤害数值，不转移附加效果。精神伤害不转移。攻击为辱骂（精神）：无视距离与躲藏，不同大贱客对同一目标的辱骂会叠加，目标累计3次即被精神攻击淘汰。',
  hp: 3,
  attack: 1,
  attackType: 'both',
  attackDtype: 'mental',
  ignoreHide: true, // 辱骂无视躲藏/隐身（作者确认 2026-11-21，A-06 定案）
  attackAllRooms: true, // 辱骂无视距离：任意房间的目标均可选（作者确认 2026-11-21）
  attackDesc: '辱骂（精神攻击）：无视距离与躲藏，不同辱骂者对同一目标叠加计数，累计3次直接精神致死',
  damageHookStage: 'transfer',
  init: () => ({}),
  onBeforeDamage: (ctx) => {
    const { game, req } = ctx;
    const me = game.playerIds.find((pid) => game.charDef(pid).id === 'dajianke');
    if (!me) return;
    const dAlive = game.players[me].alive;
    // 阵亡后仅在回合末延迟事件结算窗口内继续吸收（瞬间溢出的回合末爆发，作者确认 2026-11-21）：
    // 同批剩余伤害全部由其（遗体）承担，被波及目标不受损。
    // 行动阶段的多段独立结算伤害（如伍六七三段）不在此列：大贱客死亡即停止吸收。
    if (!dAlive && game.settlingDeferred !== true) return;
    if (req.target === me) return; // 已指向自己的伤害不转移
    if (req.dtype === 'mental') return; // 精神伤害不转移
    if (req.transferred) return; // 已转移伤害不再转移
    if (dAlive) {
      game.log('trigger', `🧲 大贱客被动：${game.players[req.target].name} 承受的 ${fmtNum(req.amount)} 伤害（${req.tag || '普通'}）被吸引至大贱客（不转移附加效果）`, undefined, true);
    } else {
      game.log('trigger', `🧲 大贱客（已阵亡）仍吸收本次回合末爆发的伤害：${game.players[req.target].name} 承受的 ${fmtNum(req.amount)} 伤害（${req.tag || '普通'}）由其承担，目标不受损`, undefined, true);
    }
    req.target = me;
    req.transferred = true;
    req.ignoreHide = true; // 转移后视为直击大贱客——无视其自身躲藏/隐身（作者确认 2026-11-21）
    req.effects = undefined; // 仅转移伤害，不转移效果
  },
  attackOverride: {
    // 辱骂无视距离（任意房间目标均可）与躲藏/隐身（作者确认 2026-11-21，A-06 定案）
    revealReason: () => '辱骂',
    execute: ({ game, actor, target: targetId }) => {
      const tp = game.players[targetId];
      // 聚合计数跟随目标（Issue #134）：任何辱骂者都追加同一份 stacks，不同大贱客之间叠加
      const existing = game.getStatus(targetId, INSULTED_KIND);
      const n = (typeof existing?.stacks === 'number' ? existing.stacks : 0) + 1;
      game.addStatus(targetId, { kind: INSULTED_KIND, severity: 0, remainingRounds: null, stacks: n, source: actor });
      game.log('damage', `${game.players[actor].name} 辱骂 ${tp.name}（精神攻击，累计 ${n}/3）`, { pid: actor, source: actor, target: targetId, insultCount: n }, true);
      if (n >= 3) {
        game.removeStatus(targetId, INSULTED_KIND); // 状态重置
        // 精神攻击（独立词条）：无视躲藏/隐身与命数，可被太极判定反弹
        mentalKill(game, {
          target: targetId, source: actor, tag: 'insult',
          note: `💀 ${game.players[actor].name} 辱骂累计 3 次，${tp.name} 被精神攻击击杀（无视躲藏/命数）`,
        });
      }
    },
  },
};
