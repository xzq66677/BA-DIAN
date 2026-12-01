import type { CharDef, GameLike } from '../chardef.js';
import { fmtNum, type PlayerId } from '../types.js';

/** 狂猎骑乘：上马 rounds 回合（当回合不消耗，下一回合起生效；最后一回合为爆发回合） */
function mountWildHunt(game: GameLike, owner: PlayerId, rounds: number): void {
  const st = game.charState(owner);
  st.mounted = true;
  st.mountExpiresRound = game.roundNo + rounds;
  // remainingRounds 交给引擎回合末递减：+1 保证当回合不被立刻扣掉
  game.addStatus(owner, { kind: 'mounted', severity: 0, remainingRounds: rounds + 1 });
  game.log('trigger', `🐎 ${game.players[owner].name} 上马 ${rounds} 回合（骑乘：攻击×2/带位移；最后一回合攻击变为 6 伤单体）`,
    { pid: owner, rounds, expiresRound: st.mountExpiresRound }, true);
}

/**
 * 14. 狂猎（Issue #71）
 *
 * - 血量 4、攻击 1；
 * - 受到**攻击**时与来源猜拳判定（平局重掷直到分出胜负）：
 *   赢 → 抵消本次伤害并反击（未骑乘：反击 1 伤并上马 3 回合；已骑乘：反击改为 6 伤，使用后下马）；
 *   输 → 正常受伤；
 * - 骑乘期间攻击无视距离并带位移（攻击后移动到目标房间）、伤害 ×2；
 *   骑乘的**最后一回合**攻击变为 6 伤单体；
 * - 可消耗一次行动主动上马 2 回合；
 * - 每次击杀敌人后攻击 ×1.5（可叠加）。
 */
export const wildHunt: CharDef = {
  id: 'wild-hunt',
  name: '狂猎',
  desc: '血量4、攻击1。受到攻击时与来源猜拳判定（双方亲自出拳，平局重掷直到分出胜负）：赢则抵消本次伤害并反击——未骑乘时反击1伤并上马3回合，已骑乘时反击改为6伤、用后下马；输则正常受伤。骑乘期间攻击无视距离并带位移（攻击后移动到目标房间）、伤害×2；骑乘的最后一回合攻击变为6伤单体（可叠加击杀加成）。可消耗一次行动主动上马2回合。每次击杀敌人后攻击×1.5（可叠加）。',
  hp: 4,
  attack: 1,
  attackType: 'melee',
  attackDesc: '近战攻击同房间目标（伤害 1）；骑乘期间可跨房间突进（攻击后移动到目标房间）、伤害×2，骑乘最后一回合攻击变为 6 伤单体（可叠加击杀加成）',
  traits: ['hunter'],
  init: () => ({ mounted: false, mountExpiresRound: 0, kills: 0 }),
  /** 受击判定：只响应普通攻击（普攻/燃烧箭/操控攻击），不响应燃烧、爆炸、精神攻击等 */
  onBeforeDamage: ({ game, req, owner }) => {
    if (req.target !== owner) return;
    if (!req.isAttack) return;
    if (req.judgeResolved) return; // 判定后补结算：不再触发受击判定
    const source = req.source;
    if (!source || source === owner || !game.players[source]?.alive) return;
    const st = game.charState(owner);
    const self = owner;
    const throwName = (t: string) => (t === 'rock' ? '石头' : t === 'scissors' ? '剪刀' : '布');

    /** 判定成功：本次伤害完全抵消 + 反击（未骑乘 1 伤+上马；已骑乘 6 伤+下马） */
    const parryWin = (detail: string, ties: number) => {
      const mountedNow = st.mounted === true;
      const counterAmount = mountedNow ? 6 : 1;
      game.log('trigger', `⚔ ${game.players[self].name} 受击判定成功：${detail} → 抵消伤害并反击 ${fmtNum(counterAmount)} 点${mountedNow ? '（用后下马）' : '（上马 3 回合）'}`,
        { pid: self, source, counter: counterAmount, mounted: mountedNow, ties }, true);
      game.log('damage', '狂猎反击', { declared: true, source: self, target: source, room: game.players[source].room,
        presentation: { mounted: mountedNow, counter: true } });
      // 反击：无视躲藏/隐身（反击不是普通攻击，不触发对方的受击判定）
      game.applyDamage({
        target: source,
        amount: counterAmount,
        source: self,
        dtype: 'physical',
        tag: 'counter',
        ignoreHide: true,
      });
      if (mountedNow) game.removeStatus(self, 'mounted');
      else mountWildHunt(game, self, 3);
    };

    if (game.rules.skillJudgeMode === 'serverRoll') {
      // 即时结算（AI 对局 / 测试场）：平局重掷，直到分出胜负（安全上限防死循环）
      let result: 'win' | 'lose' | 'tie' = 'tie';
      let ties = 0;
      let guard = 0;
      let last = { a: 'rock', b: 'rock' };
      while (result === 'tie' && guard++ < 50) {
        const roll = game.rollJudgeThrows(self, source);
        last = { a: roll.a, b: roll.b };
        result = roll.result;
        if (result === 'tie') ties++;
      }
      const detail = `狂猎 ${throwName(last.a)} vs ${throwName(last.b)}${ties > 0 ? `（平局重掷 ${ties} 次）` : ''}`;
      if (result !== 'win') {
        game.log('trigger', `⚔ ${game.players[self].name} 受击判定失败：${detail} → 正常受伤`, { pid: self, source, result, ties }, true);
        return; // 正常承伤
      }
      parryWin(detail, ties);
      return 'skip'; // 本次攻击伤害被完全抵消
    }

    // player 模式（对局默认）：挂起本次伤害，双方**亲自出拳**；平局自动重赛（再来一把）
    req.judgeResolved = true;
    game.log('trigger', `⚔ ${game.players[self].name} 受到 ${game.players[source].name} 攻击，进入受击判定（双方亲自出拳，平局再来一把）`,
      { pid: self, source, isAttack: true }, true);
    return {
      deferTo: {
        kind: 'wildhunt',
        owner: self,
        opponent: source,
        rounds: 1,
        rerollTie: true,
        label: '狂猎受击判定',
        resolve: (wins: number) => {
          if (wins > 0) {
            parryWin('猜拳胜利', 0);
            return;
          }
          game.log('trigger', `⚔ ${game.players[self].name} 受击判定失败 → 正常受伤`, { pid: self, source }, true);
          game.applyDamage(req); // req.judgeResolved 已置 true，补结算不会再触发判定
        },
      },
    };
  },
  attackOverride: {
    validate: ({ game, actor, target: targetId }) => {
      const target = game.players[targetId];
      if (game.charState(actor).mounted !== true && !game.isSameRoom(actor, targetId)) {
        return '未骑乘时只能近战同房间目标';
      }
      // 骑乘冲锋同样受高塔内外隔绝限制（Issue #97）。
      if (game.towerWallBetween(actor, targetId)) return '高塔内外隔绝，无法直接攻击';
      if (target.hidden || target.invisible) return '目标正在躲藏/隐身，无法锁定';
      return null;
    },
    revealReason: ({ game, actor }) => (game.charState(actor).mounted === true ? '骑乘冲锋' : '攻击'),
    execute: ({ game, actor, target: targetId }) => {
      const p = game.getPlayer(actor);
      const target = game.getPlayer(targetId);
      const st = game.charState(actor);
      const mounted = st.mounted === true;
      const fromRoom = p.room;
      // 位移落到目标所在位置：塔状态取目标侧（冲锋只发生在墙的同侧，见上方校验）
      const moves = mounted ? game.relocatePlayer(actor, target.room, game.isInTower(targetId)) : [];
      const expires = typeof st.mountExpiresRound === 'number' ? st.mountExpiresRound : 0;
      const finalRound = mounted && game.roundNo >= expires;
      const kills = typeof st.kills === 'number' ? st.kills : 0;
      const cd = game.charDef(actor);
      // 击杀加成 1.5^kills；骑乘 ×2；骑乘最后一回合 6 伤单体（同样吃击杀加成）
      const amount = finalRound
        ? Math.round(6 * Math.pow(1.5, kills) * 10000) / 10000
        : Math.round((cd.attack ?? 1) * (mounted ? 2 : 1) * Math.pow(1.5, kills) * 10000) / 10000;
      game.log('damage', `🌪 ${p.name} ${mounted ? (finalRound ? '在骑乘最后一回合发动致命冲锋' : '骑乘突进') : '攻击'} ${target.name}（伤害 ${fmtNum(amount)}${mounted ? '，位移至目标房间' : ''}）`,
        { pid: actor, declared: true, source: actor, target: targetId, amount, mounted, finalRound, room: target.room,
          presentation: { mounted, fromRoom, toRoom: target.room, ...(moves.length ? { moves } : {}) } }, true);
      const applied = game.applyDamage({
        target: targetId,
        amount,
        source: actor,
        dtype: cd.attackDtype || 'physical',
        isAttack: true,
      });
      if (!applied.missed && !applied.deferred && applied.finalTarget !== actor) {
        cd.onAttackLanded?.({ game, actor, target: applied.finalTarget });
      }
    },
  },
  aiStrategy: ({ game, pid, alive, st }) => {
    if (st.mounted !== true) return { type: 'mount' };
    const target = alive
      .filter((p) => p !== pid && !(game.players[p].hidden || game.players[p].invisible)
        && !game.towerWallBetween(pid, p)) // 塔墙隔绝的目标打不到，别浪费候选
      .sort((a, b) => game.players[a].hp - game.players[b].hp)[0];
    return target ? { type: 'attack', targetId: target } : undefined;
  },
  onKill: ({ game, killer }) => {
    const st = game.charState(killer);
    const kills = (typeof st.kills === 'number' ? st.kills : 0) + 1;
    st.kills = kills;
    const mult = Math.pow(1.5, kills);
    game.log('trigger', `🩸 ${game.players[killer].name} 击杀敌人，攻击提升至 ×${fmtNum(mult)}（可叠加）`, { pid: killer, kills, mult }, true);
  },
  actions: [
    {
      name: 'mount',
      label: '上马',
      desc: '消耗本次行动主动上马 2 回合：骑乘期间攻击无视距离并带位移、伤害×2；骑乘最后一回合攻击变为 6 伤单体。',
      targetHint: 'none',
      validate: (ctx) => (ctx.game.hasStatus(ctx.actor, 'mounted') ? '已经处于骑乘中' : null),
      revealOnUse: '上马',
      execute: (ctx) => {
        mountWildHunt(ctx.game, ctx.actor, 2);
      },
    },
  ],
};
