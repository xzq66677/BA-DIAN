import { characterAi } from './ai-strategies.js';
import type { CharDef } from '../chardef.js';
import { registerDeferredKind } from '../deferred-registry.js';
import type { PlayerId } from '../types.js';

/** 5. 伍六七（五六七）：攻击=前往任意房间，下一回合末在该房间砍出三刀（1×3 AOE，不打自己） */
export const wuliuqi: CharDef = {
  id: 'wuliuqi',
  aiStrategy: characterAi.wuliuqi,
  name: '伍六七',
  desc: '血量3。攻击：立刻前往任意指定房间（可原地），下一回合末在该房间砍出三刀——每刀对刀落瞬间房间内所有其他存活玩家造成1伤（AOE 命中躲藏/隐身，不打自己），三刀独立结算、同一批内被命数复活者不再吃剩余刀；刀落排在所有行动之后、大伊万爆炸之前（平局回合同样落刀）。蓄力回合无论是否赢下判定，伍六七都不能进行其他行动。',
  hp: 3,
  attack: 1,
  attackType: 'melee',
  attackDesc: '前往任意房间，下一回合末在该房间砍出三刀（1×3，不打自己）',
  attackRoomHint: true,
};

/**
 * 伍六七三刀（延迟事件）：对「刀落瞬间」目标房间内的存活玩家逐段 1 伤（不打自己）；
 * 同一批内被致死但消耗命数复活者（五条悟）不再吃剩余刀。
 * 最先结算（priority 0）；蓄力回合来源者不能进行其他行动（locksSource）。
 */
registerDeferredKind('wuliuqi-slash', (game, ev) => {
  const source = ev.source;
  const room = ev.room;
  const excluded = new Set<PlayerId>();
  if (source) excluded.add(source); // 不打自己
  const gid = game.nextGroupId();
  const targets = game.roomMembers(room).filter((pid) => !excluded.has(pid));
  const names = targets.map((pid) => game.players[pid].name);
  game.log('deferred', `🗡️ 伍六七三刀落于 ${room}（本批目标：${names.join('、') || '无'}）`, { room, source: source ?? null, groupId: gid }, true);
  game.absorbRoomDamage(room, { amount: 3, source, dtype: 'physical', tag: 'wuliuqi-slash' });
  for (let seg = 1; seg <= 3; seg++) {
    for (const pid of targets) {
      if (excluded.has(pid) || !game.players[pid].alive) continue;
      if (game.phase === 'over') return;
      const applied = game.applyDamage({
        target: pid, amount: 1, source,
        dtype: 'physical', aoe: true,
        segment: { index: seg, total: 3 }, tag: 'wuliuqi-slash', groupId: gid,
      });
      // 本段致死但人还活着 = 消耗命数复活（五条悟）：剩余刀跳过该玩家
      if (applied.lethal && game.players[pid]?.alive) excluded.add(pid);
    }
  }
}, 0, { locksSource: true });
