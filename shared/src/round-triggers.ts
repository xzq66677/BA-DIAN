/**
 * 拔典 · 回合前触发注册表
 *
 * 回合最靠前的被动结算（大屁孩自爆 / 暴走等）统一在这里登记：
 *  - 触发的「挂起」由角色或状态写入 `charState(pid).pendingTrigger = kind`；
 *  - 引擎在每回合开始时按 priority 顺序收集持有者：无需目标的自动结算（`auto`），
 *    需要目标的进入 `trigger` 阶段等待持有者提交（`resolve`），多名持有者时先做二次判定排序；
 *  - 引擎不认识具体 kind，只按注册表驱动；日志文案由注册项提供。
 *
 * 约束：引擎不得为具体触发名写分支（AGENTS.md「功能扩展性通用要求」）。
 */

import type { Game } from './engine.js';
import type { GameLike } from './chardef.js';
import type { PlayerId } from './types.js';

export interface RoundTriggerDef {
  kind: string;
  /** 展示名（「自爆」「暴走」）：用于日志与客户端标题 */
  label: string;
  /** 图标（客户端标题用） */
  icon: string;
  /** 回合前结算顺序：小者先（自爆 0 → 需选目标的 1） */
  priority: number;
  /** 需要持有者指定目标：进入 trigger 阶段；否则由 `auto` 立即结算 */
  needsTarget?: boolean;
  /** 需选目标且多名持有者时，二次判定的用途标签（下发给 UI 决定文案） */
  orderPurpose?: 'act' | 'berserk';
  /** 自动结算（无需目标）；返回值写入回合小结 */
  auto?(game: Game, owner: PlayerId): string | void;
  /** 持有者提交目标后结算；返回值写入回合小结 */
  resolve?(game: Game, owner: PlayerId, target: PlayerId): string | void;
  /** 进入选择时的提示日志（默认「获得{label}权：选择目标」） */
  prompt?(game: Game, owner: PlayerId): string;
}

const registry = new Map<string, RoundTriggerDef>();

export function registerRoundTrigger(def: RoundTriggerDef): void {
  registry.set(def.kind, def);
}

/** 按 priority 升序的全部注册项 */
export function roundTriggers(): RoundTriggerDef[] {
  return [...registry.values()].sort((a, b) => a.priority - b.priority);
}

export function roundTrigger(kind: string | null | undefined): RoundTriggerDef | undefined {
  return kind ? registry.get(kind) : undefined;
}

/** 角色运行态里的挂起触发（所有角色/状态共用一个槽位；kind 由本注册表解释） */
export function pendingTriggerOf(game: GameLike, pid: PlayerId): string | null {
  return (game.charState(pid) as { pendingTrigger?: string | null }).pendingTrigger ?? null;
}

export function setPendingTrigger(game: GameLike, pid: PlayerId, kind: string | null): void {
  (game.charState(pid) as { pendingTrigger?: string | null }).pendingTrigger = kind;
}

/** 挂起一个回合前触发（已有挂起时不覆盖：先挂先结算） */
export function armRoundTrigger(game: GameLike, pid: PlayerId, kind: string): boolean {
  if (pendingTriggerOf(game, pid)) return false;
  setPendingTrigger(game, pid, kind);
  return true;
}
