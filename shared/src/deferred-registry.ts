/**
 * 拔典 · 延迟事件注册表
 *
 * 「N 回合后结算」的效果统一在这里登记 kind（伍六七三刀、大伊万、老虎机炸弹…），
 * 引擎只负责：按 priority 排序、到期筛选、平局回合顺延、终局前让路、蓄力锁定，
 * 然后把事件交给注册的 handler 结算；不在 engine.ts 里堆角色分支
 * （AGENTS.md「功能扩展性通用要求」）。
 *
 * priority 量纲（作者确认的结算顺序）：0 = 伍六七三刀（最前）、1 = 通用延迟伤害、2 = 大伊万。
 */

import type { GameLike } from './chardef.js';
import type { DeferredEvent } from './types.js';

export type DeferredKindHandler = (game: GameLike, ev: DeferredEvent) => void;

export interface DeferredKindMeta {
  handler: DeferredKindHandler;
  /** 结算优先级：小者先 */
  priority: number;
  /** 平局回合不顺延、等到分出胜负的回合末再结算（如大伊万）；默认所有回合末都结算 */
  skipOnTie?: boolean;
  /** 本回合已到期时阻止终局判定，等它结算完再定胜负（如已激活的大伊万） */
  blocksVictory?: boolean;
  /** 来源者在事件结算前不能进行其他行动（蓄力，如伍六七三刀） */
  locksSource?: boolean;
}

const registry = new Map<string, DeferredKindMeta>();

export function registerDeferredKind(
  kind: string,
  handler: DeferredKindHandler,
  priority = 1,
  extra: Omit<DeferredKindMeta, 'handler' | 'priority'> = {},
): void {
  registry.set(kind, { handler, priority, ...extra });
}

/** 通用延迟伤害（`damage` kind）的默认优先级；无注册项的 kind 也按此结算 */
export const DEFAULT_DEFERRED_PRIORITY = 1;

export function deferredMeta(kind: string): DeferredKindMeta | undefined {
  return registry.get(kind);
}

export function deferredHandler(kind: string): DeferredKindHandler | undefined {
  return registry.get(kind)?.handler;
}

export function deferredPriority(kind: string): number {
  return registry.get(kind)?.priority ?? DEFAULT_DEFERRED_PRIORITY;
}
