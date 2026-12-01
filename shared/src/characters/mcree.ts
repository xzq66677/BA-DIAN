import type { CharActionContext, CharDef, CharacterAiContext, GameLike } from '../chardef.js';
import { registerDeferredKind } from '../deferred-registry.js';
import { AIMING_HIGH_NOON, HIGH_NOON_MARK, STUNNED_KIND } from '../statuses.js';
import { fmtNum, type PlayerId, type PlayerState } from '../types.js';

/**
 * 18. 麦克雷（《拔典2》第 13 页；分级 T）
 *
 * 规则要点：
 * - 左轮 3 格弹巢（2 发攻击弹 + 1 发治疗弹），**初始空**；消耗一次行动「装弹」装满；
 * - 普攻：远程 2 伤（可打同房间），消耗 1 发攻击弹；**每局最多 2 次**（正好耗尽两发攻击弹）；
 * - 翻滚：消耗一次行动换到任意其他房间，并同时装弹；
 * - 治疗子弹：消耗弹巢中的治疗弹，回复至满血；
 * - 被动：敌人**进入**麦克雷所在房间时被眩晕 1 回合（下回合无法行动）；
 * - 连续赢下 2 个回合判定后可发动「午时已到」（每局一次）：锁定一名可见目标，
 *   3 个回合末后开枪**必杀**（物理秒杀，无视躲藏与距离，但尊重命数）。
 *
 * 假设（见 docs/GAME_RULES.md）：
 * - A-36 原稿未给血量 → 默认 3 血；「每局 ≤ 2 次」按整局上限处理，对应两发攻击弹；
 * - A-37 「三回合瞄准」按 3 个回合末倒计时（含平局回合），期间麦克雷仍可正常行动；
 * - A-38 「必杀」为物理秒杀：无视躲藏/距离/反弹，但不无视命数（五条悟消耗一条命复活）。
 */

export const MCCREE_ID = 'mcree';
export const MCCREE_MAX_ATTACKS = 2;
export const MCCREE_HIGH_NOON_STREAK = 2;
export const MCCREE_HIGH_NOON_ROUNDS = 3;
export const HIGH_NOON_SHOT = 'mcree-highnoon';

export type McreeRound = 'attack' | 'heal';

export interface McreeState {
  /** 弹巢（顺序无关，按类型消耗） */
  chamber: McreeRound[];
  /** 本局已使用普攻次数 */
  attacksUsed: number;
  /** 连续赢下的初次判定回合数 */
  winStreak: number;
  /** 正在瞄准的「午时已到」（target + 开枪回合） */
  highNoon: { target: PlayerId; fireRound: number } | null;
  highNoonUsed: boolean;
}

export function mcreeState(game: Pick<GameLike, 'charState'>, pid: PlayerId): McreeState {
  return game.charState(pid) as unknown as McreeState;
}

const FULL_CHAMBER: McreeRound[] = ['attack', 'attack', 'heal'];

function removeRound(chamber: McreeRound[], round: McreeRound): boolean {
  const index = chamber.indexOf(round);
  if (index < 0) return false;
  chamber.splice(index, 1);
  return true;
}

function validateRollRoom(ctx: CharActionContext): string | null {
  const game = ctx.game;
  const room = ctx.params.room;
  if (!room || !game.roomIds.includes(room)) return `非法目标房间：${room}`;
  if (room === game.getPlayer(ctx.actor).room) return '翻滚需要换到其他房间';
  if (game.isMoveBlocked(ctx.actor, room)) return '该房间当前无法进入';
  return null;
}

export const mcree: CharDef = {
  id: MCCREE_ID,
  name: '麦克雷',
  desc: '血量3、攻击2。左轮弹巢 3 格（2 发攻击弹 + 1 发治疗弹），初始空：消耗一次行动「装弹」装满。普攻为远程 2 伤（可打同房间），消耗 1 发攻击弹，每局最多 2 次；「翻滚」换到任意其他房间并同时装弹；「治疗子弹」消耗治疗弹回复至满血。被动：敌人进入麦克雷所在房间时被眩晕 1 回合（下回合无法行动）。连续赢下 2 个回合判定后可发动「午时已到」（每局一次）：锁定一名可见目标，3 个回合末后开枪必杀（物理秒杀，无视躲藏与距离，但尊重命数）。',
  hp: 3,
  attack: 2,
  attackType: 'ranged',
  rangedCapable: true,
  rangedDamage: 2,
  rangedSameRoom: true,
  attackDesc: '左轮射击：远程 2 伤（可打同房间），消耗 1 发攻击弹；每局最多 2 次（弹巢空了要先装弹）',
  init: () => ({
    chamber: [],
    attacksUsed: 0,
    winStreak: 0,
    highNoon: null,
    highNoonUsed: false,
  }),
  attackUnavailableReason: ({ game, actor }) => {
    const s = mcreeState(game, actor);
    if (s.attacksUsed >= MCCREE_MAX_ATTACKS) return '本局普攻次数已用完（每局 ≤ 2 次）';
    if (!s.chamber.includes('attack')) return '弹巢里没有攻击弹：先「装弹」或「翻滚装弹」';
    return null;
  },
  /**
   * 所有难度通用：空仓先装弹（否则 AI 会一直无法开枪）。
   * 只剩治疗弹时残血先治疗，满血则装弹；本局普攻次数用完后不再空装弹。
   */
  aiPriorityAction: ({ game, pid }) => {
    const s = mcreeState(game, pid);
    const me = game.players[pid];
    // 「午时已到」不需要弹药：先让角色策略开大，不要为空仓装弹打断
    if (!s.highNoon && !s.highNoonUsed && s.winStreak >= MCCREE_HIGH_NOON_STREAK) return undefined;
    if (s.attacksUsed >= MCCREE_MAX_ATTACKS) return undefined;
    if (!s.chamber.includes('attack')) {
      if (s.chamber.includes('heal') && me.hp < me.maxHp) return { type: 'healBullet' };
      return { type: 'reload' };
    }
    return undefined;
  },
  attackOverride: {
    validate: ({ game, actor, target }) => {
      if (target === actor) return '不能攻击自己';
      const tp = game.players[target];
      if (!tp || !tp.alive) return '目标不存在或已淘汰';
      if (game.towerWallBetween(actor, target)) return '高塔内外隔绝，无法射击';
      if (tp.hidden || tp.invisible) return '目标正在躲藏/隐身，无法锁定';
      const s = mcreeState(game, actor);
      if (s.attacksUsed >= MCCREE_MAX_ATTACKS) return '本局普攻次数已用完（每局 ≤ 2 次）';
      if (!s.chamber.includes('attack')) return '弹巢里没有攻击弹：先「装弹」或「翻滚装弹」';
      return null;
    },
    revealReason: () => '开枪',
    execute: ({ game, actor, target }) => {
      const s = mcreeState(game, actor);
      removeRound(s.chamber, 'attack');
      s.attacksUsed += 1;
      const p = game.getPlayer(actor);
      const tp = game.getPlayer(target);
      const cd = game.charDef(actor);
      const amount = cd.rangedDamage ?? cd.attack ?? 2;
      const presentation = {
        chamber: [...s.chamber],
        attacksUsed: s.attacksUsed,
        maxAttacks: MCCREE_MAX_ATTACKS,
      };
      game.log('damage', `🌵 ${p.name} 拔枪射击 ${tp.name}（远程 ${fmtNum(amount)} 伤；本局第 ${s.attacksUsed}/${MCCREE_MAX_ATTACKS} 次普攻，剩余 ${s.chamber.length} 发）`,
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
  /** 靠近被动：敌人进入麦克雷所在房间 → 下回合眩晕 1 回合 */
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
      remainingRounds: 2,
      source: owner,
    });
    if (game.hasStatus(player, STUNNED_KIND)) {
      game.log('trigger', `🌵 ${me.name} 的近身压制：${other.name} 刚靠近就被眩晕——下回合无法行动`,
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
      name: 'reload',
      label: '装弹',
      desc: '消耗本次行动把左轮装满：2 发攻击弹 + 1 发治疗弹。',
      targetHint: 'none',
      typeLabel: '弹药',
      validate: (ctx) => (mcreeState(ctx.game, ctx.actor).chamber.length >= FULL_CHAMBER.length ? '弹巢已满，无需装弹' : null),
      execute: (ctx) => {
        const s = mcreeState(ctx.game, ctx.actor);
        s.chamber = [...FULL_CHAMBER];
        ctx.game.log('action', `🌵 ${ctx.game.players[ctx.actor].name} 装填左轮：2 发攻击弹 + 1 发治疗弹`,
          { pid: ctx.actor, actionName: 'reload', chamber: [...s.chamber] }, true);
      },
    },
    {
      name: 'roll',
      label: '翻滚换位',
      desc: '消耗本次行动翻滚到任意其他房间，并同时装弹（装满 3 发）。',
      targetHint: 'none',
      roomHint: true,
      roomExcludeCurrent: true,
      typeLabel: '位移',
      revealOnUse: '翻滚换位',
      validate: (ctx) => validateRollRoom(ctx),
      execute: (ctx) => {
        const s = mcreeState(ctx.game, ctx.actor);
        const p = ctx.game.getPlayer(ctx.actor);
        const from = p.room;
        const to = ctx.params.room!;
        const moves = ctx.game.relocatePlayer(ctx.actor, to);
        s.chamber = [...FULL_CHAMBER];
        ctx.present?.({ fromRoom: from, toRoom: to, chamber: [...s.chamber], ...(moves.length ? { moves } : {}) });
        ctx.game.log('action', `🌵 ${p.name} 翻滚到 ${to} 并顺势装弹（2 攻击弹 + 1 治疗弹）`,
          { pid: ctx.actor, actionName: 'roll', from, to, chamber: [...s.chamber] }, true);
      },
    },
    {
      name: 'healBullet',
      label: '治疗子弹',
      desc: '消耗弹巢中的治疗弹，回复至满血。',
      targetHint: 'none',
      typeLabel: '弹药',
      validate: (ctx) => {
        const p = ctx.game.getPlayer(ctx.actor);
        if (p.hp >= p.maxHp) return '生命值已满，无需使用治疗子弹';
        return mcreeState(ctx.game, ctx.actor).chamber.includes('heal') ? null : '弹巢里没有治疗弹：先装弹';
      },
      execute: (ctx) => {
        const s = mcreeState(ctx.game, ctx.actor);
        const p = ctx.game.getPlayer(ctx.actor);
        removeRound(s.chamber, 'heal');
        const before = p.hp;
        ctx.game.heal(ctx.actor, p.maxHp - p.hp);
        ctx.game.log('action', `🌵 ${p.name} 把治疗子弹打在自己身上：${fmtNum(before)} → ${fmtNum(p.hp)}（回满）`,
          { pid: ctx.actor, actionName: 'healBullet', chamber: [...s.chamber] }, true);
      },
    },
    {
      name: 'highNoon',
      label: '午时已到',
      desc: '连续赢下 2 个回合后可发动（每局一次）：锁定一名可见目标，3 个回合末后开枪必杀（物理秒杀，无视躲藏与距离，但尊重命数）。',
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
        game.log('action', `🌇 ${p.name} 发动「午时已到」，锁定 ${target.name}——第 ${fireRound} 回合末开枪（3 回合瞄准）`,
          { pid: ctx.actor, actionName: 'highNoon', target: targetId, fireRound, presentation: { targetId, fireRound } }, true);
      },
    },
  ],
  aiStrategy: ({ game, pid, me, alive, st }) => mcreeAi(game, pid, me, alive, st as unknown as McreeState),
};

/**
 * 麦克雷 AI：先保证有弹 → 残血先治疗 → 能开大就开大 → 有攻击弹就点射可见残血 → 空仓装弹。
 * 被敌人贴脸时优先翻滚拉开（被动会在对方靠近时先眩晕他一回合）。
 */
export function mcreeAi(
  game: CharacterAiContext['game'],
  pid: PlayerId,
  me: Pick<PlayerState, 'hp' | 'maxHp' | 'room'>,
  alive: PlayerId[],
  s: McreeState,
): ReturnType<NonNullable<CharDef['aiStrategy']>> {
  const visible = alive
    .filter((p) => p !== pid && !(game.players[p].hidden || game.players[p].invisible))
    .sort((a, b) => game.players[a].hp - game.players[b].hp);
  const weakest = visible[0];

  // 1) 能开大：直接锁定最脆弱目标
  if (s.winStreak >= MCCREE_HIGH_NOON_STREAK && !s.highNoonUsed && !s.highNoon && weakest) {
    return { type: 'highNoon', targetId: weakest };
  }

  // 2) 残血且有治疗弹：先回满
  if (me.hp <= me.maxHp / 2 && s.chamber.includes('heal')) return { type: 'healBullet' };

  // 3) 有攻击弹：点射血量最低的可见目标（远程 2 伤可补刀）
  if (s.chamber.includes('attack') && s.attacksUsed < MCCREE_MAX_ATTACKS && weakest) {
    return { type: 'attack', targetId: weakest };
  }

  // 4) 空仓：装弹；被贴脸时改为翻滚装弹拉开距离
  if (!s.chamber.includes('attack')) {
    const crowded = game.roomMembers(me.room).some((p) => p !== pid && game.players[p].alive);
    if (crowded) {
      const safe = game.roomIds
        .filter((room) => room !== me.room && !game.isMoveBlocked(pid, room))
        .sort((a, b) => game.roomMembers(a).length - game.roomMembers(b).length)[0];
      if (safe) return { type: 'roll', room: safe };
    }
    return { type: 'reload' };
  }
  return undefined;
}

/** 午时已到：延迟开枪（3 回合后），目标已死/来源已死则哑火 */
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
  game.log('deferred', `🌇 ${shooter.name} 的「午时已到」开枪——${target.name} 被一枪毙命（物理秒杀，无视躲藏/距离，尊重命数）`,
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
    ignoreHide: true,
    noReflect: true,
  });
});
