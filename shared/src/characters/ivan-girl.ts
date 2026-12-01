import { characterAi } from './ai-strategies.js';
import type { CharDef } from '../chardef.js';
import { registerDeferredKind } from '../deferred-registry.js';

/** 6. 卖大伊万的小女孩：掷大伊万至任意房间（含自己），投掷后第一个分出胜负回合末爆炸（平局回合顺延），动态判定成员 */
export const xiaonuhai: CharDef = {
  id: 'ivan-girl',
  aiStrategy: characterAi.ivan,
  name: '卖大伊万的小女孩',
  desc: '掷一颗大伊万至任意房间（含自己所在房间）。扔出当回合引信未开；投掷后第一个分出胜负的回合引信激活，该回合末检测目标房间内存活者（含躲藏/隐身）全部毁灭（极高伤害，不触发反弹类被动）；平局回合顺延不消耗。炸弹先结算后判胜，可同归于尽。',
  hp: 2, // 原稿血量栏「-」，作者确认血量 2（2026-11-21，Issue #6）
  attack: 0, // 原稿攻击栏「-」，作者确认攻击 0（2026-11-21）
  attackType: 'melee',
  actions: [
    {
      name: 'throwIvan',
      label: '投掷大伊万',
      desc: '向任意房间（含自己所在房间）投掷大伊万。投掷回合不炸；投掷后第一个分出胜负的回合末爆炸（平局回合顺延），毁灭爆炸时房间内所有玩家（躲藏也算）。',
      roomHint: true,
      validate: (ctx) => {
        const room = ctx.params.room;
        if (!room || !ctx.game.roomIds.includes(room)) return `非法目标房间：${room}`;
        return null;
      },
      revealOnUse: '投掷大伊万',
      execute: (ctx) => {
        const game = ctx.game;
        const room = ctx.params.room!;
        // 最早可能引爆回合：投掷当回合引信未开，投掷后第一个分出胜负的回合末引爆；
        // 中间的平局回合会在结算处顺延（endRound 只在 roundResolved 时引燃伊万），无法提前算准具体回合。
        const explodeRound = game.roundNo + 1;
        game.addDeferred({
          kind: 'ivan', room, explodeRound,
          source: ctx.actor, createdAtRound: game.roundNo,
        });
        // 结构化 data（V3 演出链）：投掷者/目标房间/最早爆炸回合公开可见，不涉隐藏信息
        game.log('deferred', `💣 ${game.getPlayer(ctx.actor).name} 向 ${room} 投掷大伊万！预计第 ${explodeRound} 回合末爆炸（若中间出现平局回合则顺延）`,
          { pid: ctx.actor, room, explodeRound }, true);
      },
    },
  ],
};

/**
 * 大伊万爆炸（延迟事件）：只在分出胜负的回合末结算（平局回合顺延），已激活时终局判定让路。
 * 房间级毁灭：躲藏/隐身不提供保护；极高伤害数值替代专用秒杀机制（作者确认，Issue #6）。
 */
registerDeferredKind('ivan', (game, ev) => {
  const members = game.roomMembers(ev.room);
  // 结构化 data（V3 演出链）：爆炸房间 + 投掷来源，供落点/冲击波演出
  game.log('deferred', `💥 大伊万在 ${ev.room} 爆炸！爆炸时房间内成员：${members.length ? members.map((pid) => game.players[pid].name).join('、') : '（无存活玩家）'}`,
    { room: ev.room, source: ev.source ?? null }, true);
  game.absorbRoomDamage(ev.room, { amount: 999999, source: ev.source, dtype: 'special', tag: 'ivan' });
  const ivanGroup = game.nextGroupId();
  for (const pid of members) {
    game.applyDamage({
      target: pid,
      // 走普通扣血管线（HP 归零淘汰，战绩按实际损失血量计）
      amount: 999999,
      source: ev.source,
      dtype: 'special',
      aoe: true,
      noReflect: true,
      tag: 'ivan',
      groupId: ivanGroup,
    });
  }
}, 2, { skipOnTie: true, blocksVictory: true });
