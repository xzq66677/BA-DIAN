/**
 * 状态效果注册表（持续效果统一入口）。
 *
 * 新增负面状态（燃烧 / 中毒 / 减速…）时：
 *  1. 在本文件注册 `StatusDef`（回合末结算、判定钩子、可提供的行动、清理）；
 *  2. 引擎负责生命周期：施加（`Game.addStatus`）、回合末推进（`tickStatuses`）、
 *     到期移除、死亡清理；
 *  3. `snapshot.ts` 只下发公开字段（`publicStatusEffects`），客户端通过
 *     `client/src/battle/status-readers.ts` 注册读取器。
 *
 * 约束：引擎与 UI 主流程不得为具体状态名写分支；状态差异只允许出现在本注册表
 * 与客户端读取器注册表里。
 *
 * 历史：此前另有一套 `PlayerState.statuses` / `player-statuses.ts`（判定处理器注册），
 * 只服务「废人弱」一个状态；已并入本注册表（`onJudgeAppend`），`statuses` 字段不再下发。
 */

import type { CharActionDef, GameLike } from './chardef.js';
import { armRoundTrigger } from './round-triggers.js';
import type { ActionLock, JudgeStep } from './types.js';
import { fmtNum, type ActiveStatusEffect, type PlayerId, type PublicStatusEffect } from './types.js';

export interface StatusTickCtx {
  game: GameLike;
  owner: PlayerId;
  effect: ActiveStatusEffect;
}

export interface StatusActionCtx {
  game: GameLike;
  owner: PlayerId;
  effect: ActiveStatusEffect;
}

/** 判定历史追加后的上下文（与 `CharDef.onJudgeAppend` 同一时机，在角色钩子之后分发） */
export interface StatusJudgeCtx extends StatusTickCtx {
  step: JudgeStep;
  stage: 'rps1' | 'rps2';
  sub: number;
}

export interface StatusDef {
  kind: string;
  label: string;
  icon: string;
  immuneTraits?: readonly string[];
  blockedActions?: readonly string[];
  endsOnDefeat?: boolean;
  announceOnApply?: boolean;
  /**
   * 硬控：持有者整个回合无法行动。
   * 眩晕类状态使用「下一次可行动回合」语义：若目标本回合本来就不能行动
   *（未获得行动资格、已经行动过、被其他效果跳过），状态保留到它下一次真正能行动时，
   * 由引擎在行动队列推进处跳过并消耗（`consumeOnSkip`）。
   */
  skipsAction?: boolean;
  /** 因该状态实际跳过一整次行动后，由引擎移除（用于「保留到下次可行动」的眩晕） */
  consumeOnSkip?: boolean;
  roomFollower?(game: GameLike, owner: PlayerId, effect: ActiveStatusEffect): PlayerId | undefined;
  /** 回合末结算（所有回合，含平局回合）；引擎在每个回合的回合末调用 */
  tick?(ctx: StatusTickCtx): void;
  /** 状态拥有者可用的附加行动 */
  actions?(ctx: StatusActionCtx): CharActionDef[];
  /** 该玩家判定历史被追加时触发（不绑定角色，任何持有者都生效） */
  onJudgeAppend?(ctx: StatusJudgeCtx): void;
  /** 状态移除/持有者淘汰时的清理（引擎调用；`effect` 在移除前传入，仍含 source/data） */
  cleanup?(ctx: { game: GameLike; owner: PlayerId; effect: ActiveStatusEffect }): void;
}

export const BURNING_KIND = 'burning';
export const POSSESSED_KIND = 'possessed';
export const POSSESSING_KIND = 'possessing';
export const MOUNTED_KIND = 'mounted';
export const INSULTED_KIND = 'insulted';
export const CRIPPLED_KIND = 'crippled';
export const SEAL_KIND = 'seal';
export const STUNNED_KIND = 'stunned';
export const HIGH_NOON_MARK = 'high-noon-mark';
export const AIMING_HIGH_NOON = 'aiming-high-noon';

export function sealEntries(effect?: ActiveStatusEffect): ActionLock[] {
  const locks = effect?.data?.locks;
  return Array.isArray(locks) ? locks : [];
}

export function statusBlockingAction(effects: readonly Pick<PublicStatusEffect, 'kind'>[] | undefined, action: string): string | undefined {
  for (const { kind } of effects ?? []) {
    const def = statusDef(kind);
    if (def?.blockedActions?.includes(action)) return def.label;
  }
}

/**
 * 硬控（眩晕等）：持有者本回合能否行动。眩晕采用「下一次真正能行动的回合」语义，
 * 不按自然回合数消耗；返回状态标签供日志/校验文案使用。
 */
export function statusSkipsAction(effects: readonly ActiveStatusEffect[] | undefined): string | undefined {
  for (const effect of effects ?? []) {
    const def = statusDef(effect.kind);
    if (!def?.skipsAction) continue;
    return def.label;
  }
}

/** 实际跳过行动后，移除所有「跳过即消耗」的硬控（如眩晕）。 */
export function consumeSkipStatusEffects(game: GameLike, player: PlayerId): void {
  for (const effect of [...(game.players[player]?.effects ?? [])]) {
    if (statusDef(effect.kind)?.consumeOnSkip) game.removeStatus(player, effect.kind);
  }
}

/** A player can be defeated even when a character rule restores their life. */
export function clearDefeatStatusEffects(game: GameLike, player: PlayerId): void {
  for (const { kind } of [...(game.players[player]?.effects ?? [])]) {
    if (statusDef(kind)?.endsOnDefeat) game.removeStatus(player, kind);
  }
}

function possessionHost(effect?: ActiveStatusEffect): PlayerId | undefined {
  return (effect?.data as { host?: PlayerId } | undefined)?.host;
}

export function acceptsStatuses(game: GameLike, player: PlayerId): boolean {
  return !!game.players[player]?.alive && game.charDef(player).ignoresStatuses?.({ game, player }) !== true;
}

export function acceptsStatusEffect(game: GameLike, player: PlayerId, kind: string): boolean {
  return acceptsStatuses(game, player) &&
    !statusDef(kind)?.immuneTraits?.some(trait => game.charDef(player).traits?.includes(trait));
}

/** 同一房间内、带指定标签的存活角色（状态/环境行动用，避免写死角色 id） */
export function findTraitInRoom(
  game: GameLike,
  room: string,
  trait: string,
  exclude?: PlayerId,
): PlayerId | undefined {
  return game.aliveIds().find((pid) => pid !== exclude
    && game.players[pid].room === room
    && (game.charDef(pid).traits ?? []).includes(trait));
}

/**
 * 燃烧：每回合 0.5 伤害（含平局回合），无限持续，直到目标消耗一次行动扑灭。
 * - 点燃当回合与扑灭当回合不结算（`appliedRound` 保护 + 移除即不发生结算）；
 * - 由状态持有者主动「扑灭」，或同房间燃烧者「引燃骷髅」施加给骷髅躯壳。
 */
const burning: StatusDef = {
  kind: BURNING_KIND,
  label: '燃烧',
  icon: '🔥',
  immuneTraits: ['undead'],
  tick: ({ game, owner, effect }) => {
    const p = game.players[owner];
    if (!p || !p.alive) return;
    if (effect.appliedRound >= game.roundNo) {
      game.log('state', `🔥 ${p.name} 本回合刚被点燃，回合末不结算燃烧伤害`, { pid: owner, effect: BURNING_KIND });
      return;
    }
    const amount = effect.severity ?? 0.5;
    game.log('state', `🔥 ${p.name} 燃烧结算：每回合 ${fmtNum(amount)} 伤害`, { pid: owner, effect: BURNING_KIND, amount }, true);
    // 燃烧不是攻击：不触发反弹/转移类判定
    game.applyDamage({
      target: owner,
      amount,
      source: effect.source,
      dtype: 'special',
      tag: 'burn',
      noReflect: true,
    });
  },
  actions: ({ game, owner, effect }) => {
    const p = game.players[owner];
    if (!p || !p.alive) return [];
    const list: CharActionDef[] = [
      {
        name: 'extinguish',
        label: '扑灭火焰',
        desc: '消耗本次行动熄灭身上的燃烧（本回合不再受到燃烧伤害）。',
        typeLabel: '状态',
        targetHint: 'none',
        validate: (ctx) => (ctx.game.getStatus(ctx.actor, BURNING_KIND) ? null : '当前没有燃烧状态'),
        execute: (ctx) => {
          const removed = ctx.game.removeStatus(ctx.actor, BURNING_KIND);
          if (removed) {
            ctx.game.log('action', `💧 ${ctx.game.players[ctx.actor].name} 扑灭了身上的火焰`, { pid: ctx.actor, effect: BURNING_KIND }, true);
          }
        },
      },
    ];
    // 燃烧的敌人与骷髅躯壳同房间时，可消耗一次行动把火引到骷髅身上
    const skeleton = findTraitInRoom(game, p.room, 'skeleton', owner);
    if (skeleton) {
      list.push({
        name: 'igniteSkeleton',
        label: '引燃骷髅',
        desc: `消耗本次行动，用身上的火焰引燃同房间的 ${game.players[skeleton].name}（使其开始燃烧，每回合受到 ${fmtNum(effect.severity ?? 0.5)} 伤害）。`,
        typeLabel: '状态',
        targetHint: 'sameRoomPlayer',
        validate: (ctx) => {
          const targetId = ctx.params.targetId;
          if (!targetId || !ctx.game.players[targetId]?.alive) return '目标不存在或已淘汰';
          if (!ctx.game.isSameRoom(ctx.actor, targetId)) return '需要与目标同房间';
          if (!(ctx.game.charDef(targetId).traits ?? []).includes('skeleton')) return '只能引燃骷髅躯壳';
          return null;
        },
        execute: (ctx) => {
          const targetId = ctx.params.targetId!;
          ctx.game.addStatus(targetId, {
            kind: BURNING_KIND,
            severity: effect.severity ?? 0.5,
            remainingRounds: null,
            source: ctx.actor,
          });
          ctx.game.log('trigger', `🔥 ${ctx.game.players[ctx.actor].name} 把身上的火焰引到了 ${ctx.game.players[targetId].name} 身上`, { pid: targetId, source: ctx.actor, effect: BURNING_KIND }, true);
        },
      });
    }
    return list;
  },
  cleanup: ({ game, owner }) => {
    game.log('state', `💧 ${game.players[owner]?.name ?? owner} 身上的燃烧消失`, { pid: owner, effect: BURNING_KIND }, false);
  },
};

/**
 * 被附身：每回合 1 点伤害（含平局回合），附身当回合与驱赶当回合不结算；
 * 被附身者可用一次行动「驱逐鬼影」解除。
 */
const possessed: StatusDef = {
  kind: POSSESSED_KIND,
  label: '被附身',
  icon: '👻',
  endsOnDefeat: true,
  roomFollower: (game, owner, effect) => {
    const ghost = effect.source;
    return ghost && possessionHost(game.getStatus(ghost, POSSESSING_KIND)) === owner ? ghost : undefined;
  },
  tick: ({ game, owner, effect }) => {
    const host = game.players[owner];
    if (!host || !host.alive) return;
    const ghost = effect.source;
    if (!ghost || !game.players[ghost]?.alive) {
      // 鬼影已不在场：附身自然消失
      game.removeStatus(owner, POSSESSED_KIND);
      return;
    }
    if (effect.appliedRound >= game.roundNo) {
      game.log('state', `👻 ${host.name} 本回合刚被附身，回合末不结算附身伤害`, { pid: owner, effect: POSSESSED_KIND });
      return;
    }
    const amount = effect.severity ?? 1;
    game.log('state', `👻 ${host.name} 被 ${game.players[ghost].name} 附身，受到 ${fmtNum(amount)} 点伤害`, { pid: owner, source: ghost, effect: POSSESSED_KIND, amount }, true);
    game.log('action', '鬼影吸取', { pid: ghost, targetId: owner, actionName: 'ghostSiphon', fx: 'skill' });
    const applied = game.applyDamage({
      target: owner,
      amount,
      source: ghost,
      dtype: 'special',
      tag: 'possess',
      noReflect: true,
      ignoreHide: true,
    });
    // 附身期间造成的伤害等量给鬼影回血
    if (!applied.missed && !applied.deferred) game.heal(ghost, applied.amount);
  },
  actions: ({ game, owner }) => [{
    name: 'expelGhost',
    label: '驱逐鬼影',
    desc: '消耗本次行动解除附身（本回合不再受到附身伤害）。',
    typeLabel: '状态',
    targetHint: 'none',
    validate: (ctx) => (ctx.game.getStatus(ctx.actor, POSSESSED_KIND) ? null : '当前没有被附身'),
    execute: (ctx) => {
      if (ctx.game.removeStatus(ctx.actor, POSSESSED_KIND)) {
        ctx.game.log('action', `🌫 ${ctx.game.players[ctx.actor].name} 花费一次行动驱散了附身的鬼影`, { pid: ctx.actor, effect: POSSESSED_KIND }, true);
      }
    },
  }],
  cleanup: ({ game, owner, effect }) => {
    // 解除附身：鬼影现形并清除它的「附身中」状态
    const ghost = effect.source;
    if (!ghost || !game.players[ghost]) return;
    const host = possessionHost(game.getStatus(ghost, POSSESSING_KIND));
    if (host && host !== owner) return;
    const gst = game.charState(ghost);
    gst.possessing = null;
    if (game.players[ghost].alive) game.players[ghost].invisible = false;
    game.removeStatus(ghost, POSSESSING_KIND);
    game.log('trigger', `🌫 鬼影 ${game.players[ghost].name} 从 ${game.players[owner]?.name ?? owner} 身上脱离，重新现形`,
      { ghost, host: owner, effect: POSSESSED_KIND }, true);
  },
};

/** 附身中的鬼影随宿主移动，可折磨、操控或主动脱离。 */
const possessing: StatusDef = {
  kind: POSSESSING_KIND,
  label: '附身中',
  icon: '👻',
  endsOnDefeat: true,
  blockedActions: ['attack', 'move', 'hide'],
  actions: ({ game, owner, effect }) => {
    const hostId = (effect.data as { host?: PlayerId } | undefined)?.host;
    if (!hostId || !game.players[hostId]?.alive) return [];
    const host = game.players[hostId];
    return [
      {
        name: 'leavePossession',
        label: '主动脱离',
        desc: '消耗本次行动，解除附身并在宿主所在房间现形。',
        typeLabel: '状态',
        targetHint: 'none',
        execute: (ctx) => { ctx.game.removeStatus(ctx.actor, POSSESSING_KIND); },
      },
      {
        name: 'possessStrike',
        label: '折磨宿主',
        desc: `消耗本次行动：对被附身的 ${host.name} 额外造成 1 点伤害（等量回血给鬼影）。`,
        typeLabel: '状态',
        targetHint: 'none',
        validate: (ctx) => {
          const hid = (ctx.game.getStatus(ctx.actor, POSSESSING_KIND)?.data as { host?: PlayerId } | undefined)?.host;
          if (!hid || !ctx.game.players[hid]?.alive) return '没有可折磨的宿主';
          return null;
        },
        execute: (ctx) => {
          const hid = (ctx.game.getStatus(ctx.actor, POSSESSING_KIND)?.data as { host?: PlayerId } | undefined)?.host;
          if (!hid) return;
          ctx.game.log('damage', `🌫 鬼影折磨 ${ctx.game.players[hid].name}（额外 1 点伤害）`, { pid: hid, source: ctx.actor, effect: POSSESSING_KIND }, true);
          const applied = ctx.game.applyDamage({ target: hid, amount: 1, source: ctx.actor, dtype: 'special', tag: 'possess-extra', noReflect: true, ignoreHide: true });
          if (!applied.missed && !applied.deferred) ctx.game.heal(ctx.actor, applied.amount);
        },
      },
      {
        name: 'possessControl',
        label: '操控宿主',
        desc: `消耗本次行动：操控被附身的 ${host.name} 攻击其同房间的一名玩家（使用宿主自身的攻击力）。`,
        typeLabel: '状态',
        targetHint: 'sameRoomPlayer',
        validate: (ctx) => {
          const hid = (ctx.game.getStatus(ctx.actor, POSSESSING_KIND)?.data as { host?: PlayerId } | undefined)?.host;
          if (!hid || !ctx.game.players[hid]?.alive) return '没有可操控的宿主';
          if (statusBlockingAction(ctx.game.players[hid].effects, 'attack')) return '宿主当前无法攻击';
          const targetId = ctx.params.targetId;
          if (!targetId || !ctx.game.players[targetId]?.alive) return '目标不存在或已淘汰';
          if (targetId === hid) return '不能操控宿主攻击自己';
          if (targetId === ctx.actor) return '不能操控宿主攻击鬼影自己';
          if (!ctx.game.isSameRoom(hid, targetId)) return '只能操控宿主攻击其同房间目标';
          return null;
        },
        execute: (ctx) => {
          const hid = (ctx.game.getStatus(ctx.actor, POSSESSING_KIND)?.data as { host?: PlayerId } | undefined)?.host;
          const targetId = ctx.params.targetId;
          if (!hid || !targetId) return;
          const hostDef = ctx.game.charDef(hid);
          const amount = hostDef.meleeDamage ?? hostDef.rangedDamage ?? hostDef.attack ?? ctx.game.rules.defaultAttack;
          ctx.game.log('damage', `🌫 鬼影操控 ${ctx.game.players[hid].name} 攻击 ${ctx.game.players[targetId].name}（伤害 ${fmtNum(amount)}）`,
            { pid: targetId, host: hid, source: ctx.actor, effect: POSSESSING_KIND }, true);
          ctx.game.applyDamage({
            target: targetId,
            amount,
            source: hid,
            dtype: hostDef.attackDtype || 'physical',
            tag: 'controlled',
            isAttack: true,
            ...(hostDef.attackEffects && hostDef.attackEffects.length > 0 ? { effects: hostDef.attackEffects } : {}),
          });
        },
      },
    ];
  },
  cleanup: ({ game, owner, effect }) => {
    // 鬼影侧清理：宿主仍有附身状态时一并解除（removeStatus 先行移除，互不递归）
    const hostId = (effect.data as { host?: PlayerId } | undefined)?.host;
    if (!hostId) return;
    if (game.getStatus(hostId, POSSESSED_KIND)?.source === owner) game.removeStatus(hostId, POSSESSED_KIND);
    const gst = game.charState(owner);
    gst.possessing = null;
    if (game.players[owner]?.alive) game.players[owner].invisible = false;
  },
};

/** 骑乘中（狂猎）：攻击强化与位移由角色攻击钩子读取；剩余回合由引擎统一递减 */
const mounted: StatusDef = {
  kind: MOUNTED_KIND,
  label: '骑乘中',
  icon: '🐎',
  cleanup: ({ game, owner }) => {
    const st = game.charState(owner);
    st.mounted = false;
    st.mountExpiresRound = 0;
    if (game.players[owner]?.alive) {
      game.log('trigger', `🐎 ${game.players[owner].name} 结束骑乘，下马`, { pid: owner, effect: MOUNTED_KIND }, true);
    }
  },
};

/**
 * 眩晕（麦克雷靠近被动 / 蜜蜂侠尖刺麻痹等通用硬控）：
 * **保留下一次真正可行动的回合**，到那一刻被行动队列整回合跳过，然后移除。
 * 如果目标本回合本来就不能行动（没赢下判定、已经行动过、被其他效果跳过），
 * 状态不会在回合末白白消耗，而是继续保留到下一次能行动时。
 */
const stunned: StatusDef = {
  kind: STUNNED_KIND,
  label: '眩晕',
  icon: '💫',
  endsOnDefeat: true,
  skipsAction: true,
  consumeOnSkip: true,
};

/** 午时已到·锁定（麦克雷）：公开标记，仅展示与清理；真正的开枪由延迟事件结算 */
const highNoonMark: StatusDef = {
  kind: HIGH_NOON_MARK,
  label: '午时已到·锁定',
  icon: '🎯',
  endsOnDefeat: true,
};

/** 午时已到·瞄准（麦克雷）：公开状态，仅展示与清理 */
const aimingHighNoon: StatusDef = {
  kind: AIMING_HIGH_NOON,
  label: '午时已到·瞄准',
  icon: '🌇',
  endsOnDefeat: true,
};

/** 被辱骂（大贱客精神攻击计数）：跟随目标的聚合状态，stacks 为全体辱骂者累计次数（Issue #134）；
 *  任何辱骂者都追加同一份计数，累计 3 次由大贱客结算精神淘汰并移除状态（重置）。永久持续，无回合递减。 */
const insulted: StatusDef = {
  kind: INSULTED_KIND,
  label: '被辱骂',
  icon: '🗯',
};

/**
 * 废人弱（老虎机侠「四把钥匙」施加，任何角色中了都生效）：
 * 初次判定（rps1）判负 → 当回合立即自爆。永久持续；持有者退场时随 `endsOnDefeat` 清理。
 * 通过 `onJudgeAppend` 实现，引擎只在判定历史追加后统一分发，不认识「废人弱」这个名字。
 */
const crippled: StatusDef = {
  kind: CRIPPLED_KIND,
  label: '废人弱',
  icon: '💀',
  endsOnDefeat: true,
  onJudgeAppend: ({ game, owner, step, stage }) => {
    if (stage !== 'rps1' || step !== 'lose') return;
    if (!game.players[owner]?.alive) return;
    // 挂起「自爆」回合前触发（注册表 round-triggers.ts）；已有挂起则不覆盖
    if (!armRoundTrigger(game, owner, 'selfdestruct')) return;
    game.log('trigger', `💥 ${game.getPlayer(owner).name} 处于「废人弱」且本回合判定输 → 立即自爆！`, { pid: owner, trigger: 'selfdestruct' }, true);
  },
};

const seal: StatusDef = {
  kind: SEAL_KIND,
  label: '封印',
  icon: '🔒',
  announceOnApply: false,
  tick: ({ game, owner, effect }) => {
    const entries = sealEntries(effect);
    for (let i = entries.length - 1; i >= 0; i--) {
      const lock = entries[i];
      if (lock.remainingRounds === undefined) continue;
      lock.remainingRounds--;
      if (lock.remainingRounds > 0) continue;
      entries.splice(i, 1);
      game.log('state', `${game.getPlayer(owner).name} 的「${lock.label}」封印已到期解除`, undefined, true);
    }
    if (entries.length === 0) game.removeStatus(owner, SEAL_KIND);
  },
};

export const STATUS_REGISTRY: Record<string, StatusDef> = {
  [BURNING_KIND]: burning,
  [POSSESSED_KIND]: possessed,
  [POSSESSING_KIND]: possessing,
  [MOUNTED_KIND]: mounted,
  [INSULTED_KIND]: insulted,
  [CRIPPLED_KIND]: crippled,
  [SEAL_KIND]: seal,
  [STUNNED_KIND]: stunned,
  [HIGH_NOON_MARK]: highNoonMark,
  [AIMING_HIGH_NOON]: aimingHighNoon,
};

export function statusDef(kind: string): StatusDef | undefined {
  return STATUS_REGISTRY[kind];
}

/** 只投影公开字段（快照用）；未知状态安全降级为 kind 本身 */
export function publicStatusEffects(effects?: ActiveStatusEffect[]): PublicStatusEffect[] {
  if (!effects || effects.length === 0) return [];
  return effects.map((effect) => {
    const view: PublicStatusEffect = { kind: effect.kind };
    if (typeof effect.severity === 'number') view.severity = effect.severity;
    if (effect.remainingRounds !== undefined) view.remainingRounds = effect.remainingRounds;
    if (typeof effect.stacks === 'number') view.stacks = effect.stacks;
    if (effect.source) view.source = effect.source;
    return view;
  });
}
