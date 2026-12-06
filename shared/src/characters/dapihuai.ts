import type { CharDef } from '../chardef.js';
import { mentalKill } from '../mental.js';
import { pendingTriggerOf, registerRoundTrigger, setPendingTrigger } from '../round-triggers.js';

/** 9. 大屁孩：判定历史三不同→暴走（回合前结算、本人指定目标）；三同→自爆；跨回合记忆 */
export const dapihuai: CharDef = {
  id: 'dapihuai',
  name: '大屁孩',
  desc: '血量20、攻击0：唯一的输出是判定被动。连续三次判定出现三种不同结果（赢平输任意组合）→ 暴走：**回合最靠前**结算，由本人指定任意一名其他玩家，对其释放精神攻击（秒杀·无视躲藏/命数）；连续三次相同（赢赢赢/平平平/输输输）→ 自爆（同样在回合最靠前结算）。多名大屁孩同时暴走时，先做二次判定决定暴走权顺序。判定历史跨回合记忆，触发后清零。',
  hp: 20,
  attack: 0,
  attackType: 'melee',
  init: () => ({ pendingTrigger: null }),
  onJudgeAppend: (ctx) => {
    const { game, player } = ctx;
    if (!game.getPlayer(player).alive) return; // 双重保险：阵亡者不触发
    if (pendingTriggerOf(game, player)) return; // 本回合已标记，等待回合前统一结算
    const h = game.judgeHistory(player);
    if (h.length < 3) return;
    const last3 = h.slice(-3);
    const distinct = new Set(last3);
    if (distinct.size === 3) {
      game.judgeHistory(player).length = 0; // 触发后重置历史
      setPendingTrigger(game, player, 'berserk');
      game.log('trigger', `🌀 ${game.getPlayer(player).name} 判定历史 [${last3.join(',')}] 三种不同结果 → 暴走待结算（回合最靠前，本人指定目标）`, { pid: player, trigger: 'berserk' }, true);
      return;
    }
    if (distinct.size === 1) {
      game.judgeHistory(player).length = 0;
      setPendingTrigger(game, player, 'selfdestruct');
      game.log('trigger', `💥 ${game.getPlayer(player).name} 判定历史 [${last3.join(',')}] 三连相同结果 → 自爆待结算（回合最靠前）`, { pid: player, trigger: 'selfdestruct' }, true);
    }
  },
};

/** 大屁孩·自爆：回合最靠前，自身淘汰、不伤他人（「废人弱」也挂同一触发） */
registerRoundTrigger({
  kind: 'selfdestruct', label: '自爆', icon: '💥', priority: 0,
  auto: (game, pid) => {
    setPendingTrigger(game, pid, null);
    game.revealPlayer(pid, '自爆'); // 被动触发也破隐藏（先现身再结算）
    game.log('trigger', `💥 ${game.players[pid].name} 自爆！`, { pid, trigger: 'selfdestruct' }, true);
    game.eliminate(pid, 'selfdestruct');
    return `${game.players[pid].name} 自爆`;
  },
});

/** 大屁孩·暴走：持有者指定任意一名其他玩家，精神攻击（秒杀·无视躲藏/命数）；多名持有者先二次判定排序 */
registerRoundTrigger({
  kind: 'berserk', label: '暴走', icon: '🌀', priority: 1, needsTarget: true, orderPurpose: 'berserk',
  prompt: (game, pid) => `🌀 ${game.players[pid].name} 获得暴走权：选择任意一名其他玩家释放精神攻击`,
  resolve: (game, pid, target) => {
    const tp = game.players[target];
    setPendingTrigger(game, pid, null);
    game.revealPlayer(pid, '暴走'); // 被动触发也破隐藏（先现身再结算）
    game.log('trigger', `🌀 ${game.players[pid].name} 暴走：对 ${tp.name} 发动精神攻击（秒杀·无视躲藏/命数）`, { pid, target, trigger: 'berserk' }, true);
    mentalKill(game, { target, source: pid, tag: 'berserk' });
    return `${game.players[pid].name} 暴走 ${tp.name}`;
  },
});
