/**
 * 找人判定（通用接口）
 *
 * 有些规则的判定不是「和打我的人打」，而是**先找人、再开打**：
 *  - 小撸哥「最后一个小撸哥倒下」：原稿「可对任意人进行三局判定」，要由玩家挑对手；
 *  - 马保国「不讲武德」：被击杀后与击杀者 5 局判定（对手固定，但同样要走「找对手 → 开判」这条链）。
 *
 * 这些判定都发生在别人的行动/伤害结算里，不能直接弹窗问人，所以统一成：
 *  1. `requestDuel` 先把候选算出来（存活、非自己、未超过同人使用上限）；
 *  2. 有首选对手（伤害来源 / 击杀者）且不需要询问 → 直接 `requestJudge`；
 *  3. 需要玩家挑（`ask: true` 且是真人 + player 判定模式）→ 由引擎暂停在「选对手」状态，
 *     通过 `submitDuelTarget` 由发起者指定（AI / 超时 / serverRoll 自动兜底，不会卡死）。
 *
 * 角色侧只描述「找谁」，不关心 UI 与暂停细节；引擎侧只实现一次，后续角色直接复用。
 */

import type { GameLike } from './chardef.js';
import type { DuelTargetPolicy, PlayerId, SkillJudgeKind, SkillJudgeOptions } from './types.js';

/** 一次「找人判定」请求 */
export interface DuelRequest {
  kind: SkillJudgeKind;
  label: string;
  owner: PlayerId;
  rounds: number;
  rerollTie?: boolean;
  lethalToOpponent?: boolean;
  policy: DuelTargetPolicy;
  /** 对手确定后回调（按对手记账：如小撸哥对同一人最多 2 次） */
  onTarget?: (target: PlayerId) => void;
  resolve: SkillJudgeOptions['resolve'];
  /** 真的找不到任何可判定对手时（全部用尽 / 都淘汰了） */
  onNoTarget?: () => void;
}

/** 候选人：存活、不是自己、未超过「同一对手」上限；顺序按玩家座位表稳定排序 */
export function duelCandidates(game: GameLike, owner: PlayerId, policy: DuelTargetPolicy = {}): PlayerId[] {
  const pool = policy.pool ?? game.playerIds;
  const limit = policy.perTargetLimit;
  return pool.filter((pid) => {
    if (pid === owner) return false;
    const p = game.players[pid];
    if (!p || !p.alive) return false;
    if (limit != null && (policy.usedOn?.[pid] ?? 0) >= limit) return false;
    return true;
  });
}

/** 自动兜底：首选对手可用就用它，否则按 lowestHp / seatOrder（AI、超时、serverRoll 共用） */
export function autoDuelTarget(game: GameLike, owner: PlayerId, policy: DuelTargetPolicy = {}, candidates?: PlayerId[]): PlayerId | null {
  const cands = candidates ?? duelCandidates(game, owner, policy);
  if (cands.length === 0) return null;
  if (policy.preferred && cands.includes(policy.preferred)) return policy.preferred;
  const mode = policy.auto ?? 'preferred';
  if (mode === 'seatOrder') return cands[0];
  return [...cands].sort((a, b) => (game.players[a]?.hp ?? 0) - (game.players[b]?.hp ?? 0))[0];
}

/** 规则是否要求「现场问玩家挑对手」（AI / serverRoll 不问，直接兜底） */
export function shouldAskDuelTarget(game: GameLike, owner: PlayerId, policy: DuelTargetPolicy = {}): boolean {
  if (policy.ask !== true) return false;
  if (game.rules.skillJudgeMode === 'serverRoll') return false;
  return game.players[owner]?.type === 'human';
}

/**
 * 发起一次「找人判定」。
 * 角色只需给出策略与结算回调；候选为空时走 `onNoTarget`，否则交给引擎排队。
 * `skillJudgeMode: 'serverRoll'`（自动化用例 / 机制测试场）不进交互，直接按种子结算。
 */
export function requestDuel(game: GameLike, req: DuelRequest): void {
  const candidates = duelCandidates(game, req.owner, req.policy);
  if (candidates.length === 0) {
    req.onNoTarget?.();
    return;
  }

  if (game.rules.skillJudgeMode === 'serverRoll') {
    const opponent = autoDuelTarget(game, req.owner, req.policy, candidates);
    if (!opponent) {
      req.onNoTarget?.();
      return;
    }
    req.onTarget?.(opponent);
    let wins = 0;
    let judged = 0;
    let last: 'win' | 'lose' | 'tie' = 'tie';
    // rerollTie（平局不计局数）与 requestJudge 的语义保持一致
    for (let i = 1; judged < req.rounds && i <= 1000; i++) {
      last = game.rollJudge(req.owner, opponent, `${req.label}第${i}局`);
      if (last === 'tie' && req.rerollTie) continue;
      judged++;
      if (last === 'win') wins++;
    }
    req.resolve(wins, req.rounds, last);
    return;
  }

  const ask = shouldAskDuelTarget(game, req.owner, req.policy);
  const opponent = ask ? undefined : autoDuelTarget(game, req.owner, req.policy, candidates) ?? undefined;
  game.requestJudge({
    kind: req.kind,
    label: req.label,
    owner: req.owner,
    opponent,
    targetPolicy: req.policy,
    onTarget: req.onTarget,
    rounds: req.rounds,
    ...(req.rerollTie ? { rerollTie: true } : {}),
    ...(req.lethalToOpponent ? { lethalToOpponent: true } : {}),
    resolve: req.resolve,
  });
}
