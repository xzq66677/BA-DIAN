import type { CharActionContext, CharDef, CharacterAiContext, GameLike } from '../chardef.js';
import { registerDeferredKind } from '../deferred-registry.js';
import { AIMING_HIGH_NOON, HIGH_NOON_MARK, STUNNED_KIND } from '../statuses.js';
import { fmtNum, type PlayerId, type PlayerState } from '../types.js';

/**
 * 18. 麦克雷（《拔典2》第 13 页；分级 T）
 *
 * 规则要点（2026-12-01 用户确认）：
 * - 左轮 **6 发子弹**，初始满弹；每次行动消耗 **2 发**：
 *   - 普攻：只能远程（异房间），2 伤，不限次数；
 *   - 治疗子弹：回复至满血；
 * - 「翻滚」换到任意其他房间并装满 6 发，**每局最多 2 次**（装弹夹只能2次）；
 * - 被动：敌人进入麦克雷所在房间时获得眩晕；眩晕保留到目标**下一次真正能行动**的回合，
 *   到那一刻整回合跳过并解除；若目标本回合本来就不能动（没获得行动资格/已行动/被跳过），
 *   状态不会在回合末消耗，而是继续保留；
 * - 连续赢下 2 个回合判定后可发动「午时已到」（每局一次）：锁定一名可见目标，
 *   **再过 3 个回合末**开枪；开枪时目标若已躲藏/隐身则子弹落空（不掉血），
 *   否则物理秒杀（无视距离，但尊重命数）。
 *
 * 假设（见 docs/GAME_RULES.md）：
 * - A-38 用户确认 6 发弹夹、每次消耗 2 发；血量仍为 3；
 * - A-39 「再过三回合末」从发动回合之后的 3 个回合末结算，平局回合也计时；
 * - A-40 「必杀」为物理秒杀：无视距离/反弹，但不无视命数（五条悟消耗一条命复活）；
 *   开枪时目标躲藏/隐身则落空（作者 2026-12-01 确认「躲起来就打不到」）。
 */

export const MCCREE_ID = 'mcree';
export const MCCREE_MAGAZINE = 6;
export const MCCREE_ACTION_COST = 2;
export const MCCREE_MAX_ROLL_RELOADS = 2;
export const MCCREE_HIGH_NOON_STREAK = 2;
export const MCCREE_HIGH_NOON_ROUNDS = 3;
export const HIGH_NOON_SHOT = 'mcree-highnoon';

export interface McreeState {
  /** 弹夹剩余子弹（0..6） */
  bullets: number;
  /** 本局已使用的翻滚装弹次数（0..2） */
  reloadsUsed: number;
  /** 连续赢下的初次判定回合数 */
  winStreak: number;
  /** 正在瞄准的「午时已到」（target + 开枪回合） */
  highNoon: { target: PlayerId; fireRound: number } | null;
  highNoonUsed: boolean;
}

export function mcreeState(game: Pick<GameLike, 'charState'>, pid: PlayerId): McreeState {
  return game.charState(pid) as unknown as McreeState;
}

function validateRollRoom(ctx: CharActionContext): string | null {
  const game = ctx.game;
  const room = ctx.params.room;
  if (!room || !game.roomIds.includes(room)) return `非法目标房间：${room}`;
  if (room === game.getPlayer(ctx.actor).room) return '翻滚需要换到其他房间';
  if (game.isMoveBlocked(ctx.actor, room)) return '该房间当前无法进入';
  return null;
}

function safeRollRoom(game: CharacterAiContext['game'], pid: PlayerId, me: Pick<PlayerState, 'room'>): string | undefined {
  return game.roomIds
    .filter((room) => room !== me.room && !game.isMoveBlocked(pid, room))
    .sort((a, b) => game.roomMembers(a).length - game.roomMembers(b).length)[0];
}

export const mcree: CharDef = {
  id: MCCREE_ID,
  name: '麦克雷',
  desc: '血量3、攻击2。左轮6发子弹，初始满弹；每次行动消耗2发：普攻只能远程（异房间），造成2伤，不限次数；治疗子弹回复至满血。翻滚到任意其他房间并装满6发，每局最多2次（装弹夹只能2次）。被动：敌人进入麦克雷所在房间时获得眩晕，眩晕保留到其下一次真正能行动的回合并跳过该回合；若本回合本来不能行动，则继续保留。连续赢下2个回合判定后可发动「午时已到」（每局一次）：锁定一名可见目标，再过3个回合末开枪；开枪时目标若已躲藏/隐身，子弹落空、不造成伤害，否则物理秒杀（无视距离，但尊重命数）。',
  hp: 3,
  attack: 2,
  attackType: 'ranged',
  rangedCapable: true,
  rangedDamage: 2,
  rangedSameRoom: false,
  attackDesc: '左轮射击：只能远程攻击异房间目标，造成2伤，消耗2发子弹；子弹不足时先「翻滚装弹」',
  init: () => ({
    bullets: MCCREE_MAGAZINE,
    reloadsUsed: 0,
    winStreak: 0,
    highNoon: null,
    highNoonUsed: false,
  }),
  attackUnavailableReason: ({ game, actor }) => {
    const s = mcreeState(game, actor);
    if (s.bullets < MCCREE_ACTION_COST) {
      return `子弹不足：射击需要 ${MCCREE_ACTION_COST} 发（当前 ${s.bullets}/${MCCREE_MAGAZINE} 发）`;
    }
    return null;
  },
  /** 所有难度通用：没子弹且还能翻滚装弹时先补弹。 */
  aiPriorityAction: ({ game, pid }) => {
    const s = mcreeState(game, pid);
    const me = game.players[pid];
    // 「午时已到」不需要弹药：先让角色策略开大，不要为空仓装弹打断
    if (!s.highNoon && !s.highNoonUsed && s.winStreak >= MCCREE_HIGH_NOON_STREAK) return undefined;
    if (s.bullets >= MCCREE_ACTION_COST || s.reloadsUsed >= MCCREE_MAX_ROLL_RELOADS) return undefined;
    const safe = safeRollRoom(game, pid, me);
    return safe ? { type: 'roll', room: safe } : undefined;
  },
  attackOverride: {
    validate: ({ game, actor, target }) => {
      if (target === actor) return '不能攻击自己';
      const tp = game.players[target];
      if (!tp || !tp.alive) return '目标不存在或已淘汰';
      if (game.isSameRoom(actor, target)) return '麦克雷的普攻只能远程，不能攻击同房间目标';
      if (game.towerWallBetween(actor, target)) return '高塔内外隔绝，无法射击';
      if (tp.hidden || tp.invisible) return '目标正在躲藏/隐身，无法锁定';
      const s = mcreeState(game, actor);
      if (s.bullets < MCCREE_ACTION_COST) {
        return `子弹不足：射击需要 ${MCCREE_ACTION_COST} 发（当前 ${s.bullets}/${MCCREE_MAGAZINE} 发）`;
      }
      return null;
    },
    revealReason: () => '开枪',
    execute: ({ game, actor, target }) => {
      const s = mcreeState(game, actor);
      s.bullets -= MCCREE_ACTION_COST;
      const p = game.getPlayer(actor);
      const tp = game.getPlayer(target);
      const cd = game.charDef(actor);
      const amount = cd.rangedDamage ?? cd.attack ?? 2;
      const shotsLeft = Math.floor(s.bullets / MCCREE_ACTION_COST);
      const presentation = {
        bullets: s.bullets,
        shotsLeft,
        reloadsUsed: s.reloadsUsed,
        maxRollReloads: MCCREE_MAX_ROLL_RELOADS,
      };
      game.log('damage', `🌵 ${p.name} 拔枪射击 ${tp.name}（远程 ${fmtNum(amount)} 伤；消耗 2 发，剩余 ${s.bullets}/${MCCREE_MAGAZINE} 发，还能打 ${shotsLeft} 次）`,
        { pid: actor, declared: true, source: actor, target, amount, ranged: true, room: tp.room, presentation }, true);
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
  /** 连续赢下回合判定：赢 +1，平/输清零 */
  onJudgeAppend: ({ game, player, step, stage }) => {
    if (stage !== 'rps1') return;
    if (!game.players[player]?.alive) return;
    const s = mcreeState(game, player);
    const before = s.winStreak;
    if (step === 'win') {
      s.winStreak = before + 1;
      if (before < MCCREE_HIGH_NOON_STREAK && s.winStreak >= MCCREE_HIGH_NOON_STREAK && !s.highNoonUsed) {
        game.log('trigger', `🌇 ${game.players[player].name} 连续赢下 ${MCCREE_HIGH_NOON_STREAK} 个回合，「午时已到」已就绪`,
          { pid: player, winStreak: s.winStreak }, true);
      }
      return;
    }
    s.winStreak = 0;
    if (before >= MCCREE_HIGH_NOON_STREAK && !s.highNoonUsed) {
      game.log('state', `🌇 ${game.players[player].name} 的连胜中断，「午时已到」需要重新连续赢下 ${MCCREE_HIGH_NOON_STREAK} 个回合`,
        { pid: player, step }, false);
    }
  },
  /** 靠近被动：敌人进入麦克雷所在房间 → 眩晕保留到其下一次真正能行动的回合 */
  onPlayerEnterRoom: ({ game, owner, player }) => {
    const me = game.players[owner];
    const other = game.players[player];
    if (!me?.alive || !other?.alive) return;
    if (player === owner) return;
    if (!game.isSameRoom(owner, player)) return;
    // 已处于眩晕中不重复刷新（避免多人/多次进入无限延长）
    if (game.hasStatus(player, STUNNED_KIND)) return;
    game.addStatus(player, {
      kind: STUNNED_KIND,
      severity: 0,
      source: owner,
      // 不设 remainingRounds：保留到目标下一次真正能行动的回合，跳过并消耗
    });
    if (game.hasStatus(player, STUNNED_KIND)) {
      game.log('trigger', `🌵 ${me.name} 的近身压制：${other.name} 刚靠近就被眩晕——下一次能行动时无法行动`,
        { pid: player, source: owner, effect: STUNNED_KIND }, true);
    }
  },
  onDeath: ({ game, player }) => {
    // 麦克雷倒下：解除自己的瞄准与目标身上的锁定标记，延迟开枪会哑火
    const s = mcreeState(game, player);
    if (s.highNoon) {
      game.removeStatus(s.highNoon.target, HIGH_NOON_MARK);
      s.highNoon = null;
      game.removeStatus(player, AIMING_HIGH_NOON);
    }
  },
  actions: [
    {
      name: 'roll',
      label: '翻滚装弹',
      desc: '翻滚到任意其他房间并装满6发子弹；每局最多2次（装弹夹只能2次）。',
      targetHint: 'none',
      roomHint: true,
      roomExcludeCurrent: true,
      typeLabel: '位移/装弹',
      revealOnUse: '翻滚装弹',
      validate: (ctx) => {
        const s = mcreeState(ctx.game, ctx.actor);
        if (s.reloadsUsed >= MCCREE_MAX_ROLL_RELOADS) return '翻滚装弹次数已用完（每局最多2次）';
        return validateRollRoom(ctx);
      },
      execute: (ctx) => {
        const s = mcreeState(ctx.game, ctx.actor);
        const p = ctx.game.getPlayer(ctx.actor);
        const from = p.room;
        const to = ctx.params.room!;
        const moves = ctx.game.relocatePlayer(ctx.actor, to);
        s.bullets = MCCREE_MAGAZINE;
        s.reloadsUsed += 1;
        ctx.present?.({ fromRoom: from, toRoom: to, bullets: s.bullets, reloadsUsed: s.reloadsUsed, moves });
        ctx.game.log('action', `🌵 ${p.name} 翻滚到 ${to} 并装填 ${MCCREE_MAGAZINE} 发（本局第 ${s.reloadsUsed}/${MCCREE_MAX_ROLL_RELOADS} 次翻滚装弹）`,
          { pid: ctx.actor, actionName: 'roll', from, to, bullets: s.bullets, reloadsUsed: s.reloadsUsed }, true);
      },
    },
    {
      name: 'healBullet',
      label: '治疗子弹',
      desc: '消耗2发子弹，回复至满血。',
      targetHint: 'none',
      typeLabel: '弹药',
      validate: (ctx) => {
        const p = ctx.game.getPlayer(ctx.actor);
        if (p.hp >= p.maxHp) return '生命值已满，无需使用治疗子弹';
        const s = mcreeState(ctx.game, ctx.actor);
        return s.bullets >= MCCREE_ACTION_COST ? null : `子弹不足：治疗需要 ${MCCREE_ACTION_COST} 发（当前 ${s.bullets}/${MCCREE_MAGAZINE} 发）`;
      },
      execute: (ctx) => {
        const s = mcreeState(ctx.game, ctx.actor);
        const p = ctx.game.getPlayer(ctx.actor);
        s.bullets -= MCCREE_ACTION_COST;
        const before = p.hp;
        ctx.game.heal(ctx.actor, p.maxHp - p.hp);
        ctx.game.log('action', `🌵 ${p.name} 把治疗子弹打在自己身上：${fmtNum(before)} → ${fmtNum(p.hp)}（回满；剩余 ${s.bullets}/${MCCREE_MAGAZINE} 发）`,
          { pid: ctx.actor, actionName: 'healBullet', bullets: s.bullets, reloadsUsed: s.reloadsUsed }, true);
      },
    },
    {
      name: 'highNoon',
      label: '午时已到',
      desc: '连续赢下2个回合后可发动（每局一次）：锁定一名可见目标，再过3个回合末开枪；开枪时目标若已躲藏/隐身，子弹落空、不造成伤害，否则物理秒杀（无视距离，但尊重命数）。',
      targetHint: 'anyPlayer',
      typeLabel: '必杀',
      revealOnUse: '午时已到',
      unavailableReason: ({ game, actor }) => {
        const s = mcreeState(game, actor);
        if (s.highNoon) return '已经在瞄准中';
        if (s.highNoonUsed) return '本局已经使用过「午时已到」';
        if (s.winStreak < MCCREE_HIGH_NOON_STREAK) {
          return `需要连续赢下 ${MCCREE_HIGH_NOON_STREAK} 个回合（当前 ${Math.min(s.winStreak, MCCREE_HIGH_NOON_STREAK)}/${MCCREE_HIGH_NOON_STREAK}）`;
        }
        return null;
      },
      validate: (ctx) => {
        const targetId = ctx.params.targetId;
        if (!targetId || !ctx.game.players[targetId]?.alive) return '目标不存在或已淘汰';
        if (targetId === ctx.actor) return '不能锁定自己';
        if (ctx.game.towerWallBetween(ctx.actor, targetId)) return '高塔内外隔绝，无法锁定';
        const tp = ctx.game.players[targetId];
        if (tp.hidden || tp.invisible) return '无法锁定躲藏/隐身的目标';
        return null;
      },
      execute: (ctx) => {
        const game = ctx.game;
        const s = mcreeState(game, ctx.actor);
        const targetId = ctx.params.targetId!;
        const target = game.getPlayer(targetId);
        const p = game.getPlayer(ctx.actor);
        const fireRound = game.roundNo + MCCREE_HIGH_NOON_ROUNDS;
        s.highNoon = { target: targetId, fireRound };
        s.highNoonUsed = true;
        game.addStatus(targetId, {
          kind: HIGH_NOON_MARK,
          severity: 0,
          remainingRounds: MCCREE_HIGH_NOON_ROUNDS + 1,
          source: ctx.actor,
          data: { fireRound, from: ctx.actor },
        });
        game.addStatus(ctx.actor, {
          kind: AIMING_HIGH_NOON,
          severity: 0,
          remainingRounds: MCCREE_HIGH_NOON_ROUNDS + 1,
          data: { target: targetId, fireRound },
        });
        game.addDeferred({
          kind: HIGH_NOON_SHOT,
          room: target.room,
          source: ctx.actor,
          explodeRound: fireRound,
          createdAtRound: game.roundNo,
          payload: { target: targetId },
        });
        ctx.present?.({ targetId, fireRound, rounds: MCCREE_HIGH_NOON_ROUNDS });
        game.log('action', `🌇 ${p.name} 发动「午时已到」，锁定 ${target.name}——再过 ${MCCREE_HIGH_NOON_ROUNDS} 个回合末开枪（第 ${fireRound} 回合末）`,
          { pid: ctx.actor, actionName: 'highNoon', target: targetId, fireRound, presentation: { targetId, fireRound } }, true);
      },
    },
  ],
  aiStrategy: ({ game, pid, me, alive, st }) => mcreeAi(game, pid, me, alive, st as unknown as McreeState),
};

/**
 * 麦克雷 AI：能开大先开大 → 残血且有2发先治疗 → 有2发点射异房间可见残血 →
 * 没子弹时翻滚装弹（每局最多2次）。
 */
export function mcreeAi(
  game: CharacterAiContext['game'],
  pid: PlayerId,
  me: Pick<PlayerState, 'hp' | 'maxHp' | 'room'>,
  alive: PlayerId[],
  s: McreeState,
): ReturnType<NonNullable<CharDef['aiStrategy']>> {
  const visible = alive
    .filter((p) => p !== pid && !game.isSameRoom(pid, p) && !game.towerWallBetween(pid, p)
      && !(game.players[p].hidden || game.players[p].invisible))
    .sort((a, b) => game.players[a].hp - game.players[b].hp);
  const weakest = visible[0];

  // 1) 能开大：直接锁定最脆弱目标
  if (s.winStreak >= MCCREE_HIGH_NOON_STREAK && !s.highNoonUsed && !s.highNoon && weakest) {
    return { type: 'highNoon', targetId: weakest };
  }

  // 2) 残血且有2发：先回满
  if (me.hp <= me.maxHp / 2 && s.bullets >= MCCREE_ACTION_COST) return { type: 'healBullet' };

  // 3) 有2发：点射血量最低的异房间可见目标
  if (s.bullets >= MCCREE_ACTION_COST && weakest) {
    return { type: 'attack', targetId: weakest };
  }

  // 4) 没子弹：还能翻滚装弹就补弹
  if (s.bullets < MCCREE_ACTION_COST && s.reloadsUsed < MCCREE_MAX_ROLL_RELOADS) {
    const safe = safeRollRoom(game, pid, me);
    if (safe) return { type: 'roll', room: safe };
  }
  return undefined;
}

/** 午时已到：延迟到再过 3 个回合末开枪；目标已死/来源已死则哑火；目标躲藏/隐身则落空 */
registerDeferredKind(HIGH_NOON_SHOT, (game, ev) => {
  const pid = ev.source;
  const targetId = (ev.payload as { target?: PlayerId } | undefined)?.target;
  if (!pid || !targetId) return;
  const shooter = game.players[pid];
  const target = game.players[targetId];
  if (shooter) {
    const s = mcreeState(game, pid);
    if (s.highNoon?.target === targetId) s.highNoon = null;
    game.removeStatus(pid, AIMING_HIGH_NOON);
  }
  if (!shooter?.alive) {
    if (target) game.removeStatus(targetId, HIGH_NOON_MARK);
    game.log('deferred', '🌇 「午时已到」哑火：麦克雷已经不在场', { pid, target: targetId }, true);
    return;
  }
  if (!target?.alive) {
    game.log('deferred', `🌇 「午时已到」哑火：目标已经不在场`, { pid, target: targetId }, true);
    return;
  }
  game.removeStatus(targetId, HIGH_NOON_MARK);
  // 作者 2026-12-01：躲起来就打不到——开枪时目标躲藏/隐身则落空，不结算伤害。
  if (target.hidden || target.invisible) {
    game.log('deferred', `🌇 ${shooter.name} 的「午时已到」开枪——${target.name} 已${target.hidden ? '躲藏' : '隐身'}，子弹落空`,
      { pid, target: targetId, room: target.room, highNoon: true, missed: true }, true);
    return;
  }
  game.log('deferred', `🌇 ${shooter.name} 的「午时已到」开枪——${target.name} 被一枪毙命（物理秒杀，无视距离，尊重命数）`,
    { pid, target: targetId, room: target.room, highNoon: true }, true);
  game.log('damage', `🌇 午时已到·必杀 ${target.name}`, {
    pid, declared: true, source: pid, target: targetId, amount: target.hp, room: target.room,
    presentation: { highNoon: true },
  }, true);
  game.applyDamage({
    target: targetId,
    amount: target.hp,
    source: pid,
    dtype: 'physical',
    tag: 'high-noon',
    instakill: true,
    noReflect: true,
  });
});
