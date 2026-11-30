/**
 * 拔典 · 行动封印的选择、施加与查询。持续时间与清理由状态注册表维护。
 *
 * 设计约束：
 *  - 封印是**跨角色**的通用能力（钥匙等来源），不得在角色定义里写死行动名分支；
 *  - 攻击永远不可封印（规则硬约束）；
 *  - 超时兜底的强制跳过属于引擎行为，不受封印影响（避免对局无限等待）；
 *  - 生命周期：施加 → 生效 → 到期/移除 → 死亡清理。当前规则为永久，见 `ActionLock`。
 */

import type { GameLike } from './chardef.js';
import { acceptsStatuses, SEAL_KIND, sealEntries } from './statuses.js';
import type { ActionLock, ActionResult, PlayerId } from './types.js';

/** 不可封印的行动：攻击（规则硬约束） */
const UNSEALABLE = new Set<string>(['attack']);

/** 基础行动的中文标签（封印菜单展示用，不依赖 label() 的参数） */
const BASE_LABELS: Record<string, string> = {
  move: '移动',
  attack: '攻击',
  heal: '回复',
  hide: '躲藏',
  seek: '找出来',
  aim: '瞄准',
  milk: '喝牛奶',
  skip: '跳过',
};

export interface SealableAction {
  action: string;
  label: string;
}

/**
 * 该玩家当前**可被封印**的行动清单（只包含此刻确实能用的行动）。
 * UI 用它渲染封印菜单；规则层用它校验合法性，避免封一个该角色根本没有的行动。
 */
export function sealableActions(game: GameLike, pid: PlayerId): SealableAction[] {
  if (!acceptsStatuses(game, pid)) return [];
  const cd = game.charDef(pid);
  const out: SealableAction[] = [];
  const push = (action: string, label: string): void => {
    if (UNSEALABLE.has(action) || cd.blockBaseActions?.includes(action)) return;
    if (out.some((x) => x.action === action)) return;
    out.push({ action, label });
  };

  if (game.rules.allowHide) push('hide', BASE_LABELS.hide);
  if (game.rules.allowSeek) push('seek', BASE_LABELS.seek);
  if (game.rules.allowSkip) push('skip', BASE_LABELS.skip);
  push('move', BASE_LABELS.move);
  push('heal', BASE_LABELS.heal);
  push('milk', BASE_LABELS.milk);

  if (cd?.rangedNeedsAim) push('aim', BASE_LABELS.aim);
  // 地图行动（如悬浮遗迹的房间交互）
  for (const { key, label } of game.mapActionViews?.(pid) ?? []) push(key, label);
  // 角色专属技能
  for (const a of cd?.actions ?? []) push(a.name, a.label);
  return out;
}

/** 查询某人某行动是否已被封印（引擎执行前调用） */
export function sealedAction(game: GameLike, pid: PlayerId, action: string): ActionLock | undefined {
  if (UNSEALABLE.has(action)) return undefined;
  return sealEntries(game.getStatus(pid, SEAL_KIND)).find((lock) => lock.action === action);
}

export function availableSealActions(game: GameLike, target: PlayerId): SealableAction[] {
  return sealableActions(game, target).filter(({ action }) => !sealedAction(game, target, action));
}

/**
 * 施加封印。返回 `{ ok: false, error }` 时不修改任何状态（调用方的行动不消耗）。
 */
export function sealAction(
  game: GameLike,
  target: PlayerId,
  action: string,
  source?: PlayerId,
): ActionResult {
  const p = game.players[target];
  if (!p) return { ok: false, error: '目标不存在' };
  if (!p.alive) return { ok: false, error: '目标已淘汰' };
  if (UNSEALABLE.has(action)) return { ok: false, error: '攻击不可封印' };

  const allowed = sealableActions(game, target);
  const entry = allowed.find((a) => a.action === action);
  if (!entry) return { ok: false, error: '该目标无法被封印此行动' };
  if (sealedAction(game, target, action)) return { ok: false, error: `「${entry.label}」已被封印` };

  const locks = sealEntries(game.getStatus(target, SEAL_KIND));
  game.addStatus(target, { kind: SEAL_KIND, data: { locks: [...locks, {
    action,
    label: entry.label,
    ...(source ? { source } : {}),
    round: game.roundNo,
  }] } });
  return { ok: true };
}

/** 死亡 / 离场清理：封印随持有人退场一并移除（快照不再下发） */
export function clearActionLocks(game: GameLike, pid: PlayerId): void {
  game.removeStatus(pid, SEAL_KIND);
}
