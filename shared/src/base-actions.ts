import type { GameLike } from './chardef.js';
import { mapMovementError, type BattleMap } from './maps.js';
import {
  fmtNum, type ActionRequest, type ActionResult, type AttackDeclEventData,
  type HealEventData, type MoveEventData, type PlayerId,
} from './types.js';

const hideUnavailable = (game: GameLike, pid: PlayerId) =>
  !game.rules.allowHide ? '本局不允许躲藏' : game.players[pid].hidden ? '已在躲藏状态' : null;
const seekUnavailable = (game: GameLike) => game.rules.allowSeek ? null : '本局不允许找出来';
const skipUnavailable = (game: GameLike) => game.rules.allowSkip ? null : '本局不允许跳过';

export const BASE_ACTIONS = new Map<string, {
  label: (game: GameLike, req: ActionRequest) => string;
  execute: (game: GameLike, pid: PlayerId, req: ActionRequest, map: BattleMap) => ActionResult;
  unavailableReason?: (game: GameLike, pid: PlayerId) => string | null | undefined;
}>([
  ['move', {
    label: (_, req) => `移动到 ${req.room}`,
    execute: actMove,
  }],
  ['attack', {
    label: (game, req) => `攻击 ${req.targetId ? game.players[req.targetId].name : '?'}`,
    execute: actAttack,
    unavailableReason: (game, actor) => game.charDef(actor).attackUnavailableReason?.({ game, actor }),
  }],
  ['heal', { label: () => '回复', execute: actHeal }],
  ['hide', { label: () => '躲藏', execute: actHide, unavailableReason: hideUnavailable }],
  ['reveal', {
    label: () => '现身',
    execute: actReveal,
    unavailableReason: (game, pid) => (game.players[pid].hidden ? null : '未在躲藏状态'),
  }],
  ['seek', {
    label: (game, req) => `找出来（${req.targetId ? game.players[req.targetId].name : '?'}）`,
    execute: actSeek,
    unavailableReason: seekUnavailable,
  }],
  ['aim', {
    label: (game, req) => `瞄准（${req.targetId ? game.players[req.targetId].name : '?'}）`,
    execute: actAim,
  }],
  ['milk', { label: () => '喝牛奶（嘲讽）', execute: actMilk }],
  ['skip', {
    label: () => '跳过',
    execute: () => ({ ok: true }),
    unavailableReason: skipUnavailable,
  }],
]);

function actMove(game: GameLike, pid: PlayerId, req: ActionRequest, map: BattleMap): ActionResult {
  const p = game.players[pid];
  const room = req.room;
  if (!room || !game.roomIds.includes(room)) return { ok: false, error: `非法目标房间：${room}` };
  const movementError = mapMovementError(map, p.room, room);
  if (movementError) return { ok: false, error: movementError };
  const from = p.room;
  const wasInTower = game.isInTower(pid);
  const moves = game.relocatePlayer(pid, room);
  // 离开高塔内部：恢复为普通房间状态（塔仍留在原房间）
  if (wasInTower) {
    game.log('state', `${p.name} 离开高塔内部`);
  }
  game.revealPlayer(pid, '移动');
  const moveData: MoveEventData = { pid, from, to: room, ...(moves.length ? { presentation: { moves } } : {}) };
  game.log('move', `${p.name} 从 ${from} 移动到 ${room}`, { ...moveData }, true);
  return { ok: true };
}

type PreparedAttack = { execute(): void; revealReason?: string } | string;

function actAttack(game: GameLike, pid: PlayerId, req: ActionRequest, map: BattleMap): ActionResult {
  const attack = prepareAttack(game, pid, req, map);
  if (typeof attack === 'string') return { ok: false, error: attack };
  game.revealPlayer(pid, attack.revealReason ?? '攻击');
  attack.execute();
  return { ok: true };
}

function prepareRoomAttack(game: GameLike, pid: PlayerId, room: string | undefined, map: BattleMap): PreparedAttack {
  // 指定房间的攻击（伍六七）：立刻移动到目标房间，并在下一回合末于该房间砍出三刀。
  // 刀落结算在回合末（见 engine.endRound），先于大伊万爆炸；蓄力回合本人不能行动。
  if (!room || !game.roomIds.includes(room)) return `非法目标房间：${room}`;
  const p = game.getPlayer(pid);
  const from = p.room;
  if (from !== room) {
    const movementError = mapMovementError(map, from, room);
    if (movementError) return movementError;
  }
  return {
    execute() {
      if (from !== room) {
        const moves = game.relocatePlayer(pid, room);
        game.log('move', `${p.name} 从 ${from} 移动到 ${room}（准备三刀）`, { pid, from, to: room, presentation: { moves } }, true);
      }
      game.addDeferred({
        kind: 'wuliuqi-slash', room, source: pid,
        explodeRound: game.roundNo + 1, createdAtRound: game.roundNo,
      });
      game.log('action', `🗡️ ${p.name} 在 ${room} 蓄力：下一回合末将在此房间砍出三刀`, { pid, room }, true);
    },
  };
}

function prepareAttack(game: GameLike, pid: PlayerId, req: ActionRequest, map: BattleMap): PreparedAttack {
  const cd = game.charDef(pid);
  if (cd.attackRoomHint) return prepareRoomAttack(game, pid, req.room, map);

  const targetId = req.targetId;
  if (!targetId || !game.players[targetId]) return '目标不存在';
  const tp = game.players[targetId];
  if (!tp.alive) return '目标已淘汰';
  if (targetId === pid && !cd.allowSelfAttack) return '默认不允许攻击自己';

  const override = cd.attackOverride;
  if (override) {
    const ctx = { game, actor: pid, target: targetId, ranged: !!req.ranged };
    const error = override.validate?.(ctx);
    if (error) return error;
    return {
      revealReason: override.revealReason?.(ctx),
      execute: () => override.execute(ctx),
    };
  }

  const sameRoom = game.isSameRoom(pid, targetId);
  const ranged = req.ranged ?? !sameRoom;
  // 高塔内外隔绝：塔内与塔外不能直接互相攻击（只能靠吸/吹改变位置）
  if (game.towerWallBetween(pid, targetId)) {
    return '高塔内外隔绝，无法直接攻击';
  }
  const at = cd.attackType || 'both';
  // 远程能力：默认角色仅近战；远程需要角色具备 rangedCapable（吹箫哥/五条悟/老大爷等）
  if (ranged && !cd.rangedCapable) return '该角色无法远程攻击';
  if (!ranged && (at === 'ranged' || at === 'none')) return '该角色无法近战攻击';
  // 房间约束（用户确认规则：远程=异房间、近战=同房间）。不校验时，客户端直接提交 ranged:true
  // 就能对同房间目标造成远程伤害——吹箫哥可绕过「无法近战」，五条悟可把 1 伤的近战换成 2 伤的远程。
  // 例外：rangedSameRoom（如佝偻弓箭手）允许远程打同房间目标。
  if (ranged && sameRoom && !cd.rangedSameRoom) return '远程攻击只能针对异房间目标（同房间请用近战）';

  // 瞄准要求
  const consumesAim = ranged && cd.rangedNeedsAim && !(cd.aimExemptWhenDomain && game.charState(pid).domain === true);
  if (consumesAim) {
    const aim = game.charState(pid).aim;
    if (aim !== targetId) return '需要先瞄准该目标（使用「瞄准」行动）';
  }

  if (cd.validateAttack) {
    const err = cd.validateAttack({ game, actor: pid, target: targetId, ranged });
    if (err) return err;
  }

  // 躲藏目标校验（指向性攻击无法锁定躲藏者）
  if ((tp.hidden || tp.invisible) && !cd.ignoreHide) {
    return '目标正在躲藏/隐身，无法锁定（AOE 或无视躲避的攻击除外）';
  }

  return {
    execute: () => {
      if (consumesAim) game.charState(pid).aim = undefined;
      resolveNormalAttack(game, pid, targetId, ranged);
    },
  };
}

/** 投影与实际攻击共用预检，只有执行动作时才消耗瞄准。 */
export function attackTargetModes(game: GameLike, pid: PlayerId, map: BattleMap): Record<PlayerId, 'melee' | 'ranged'> {
  const cd = game.charDef(pid);
  if (cd.attackRoomHint) return {};
  const modes: [PlayerId, 'melee' | 'ranged'][] = [];
  for (const id of game.aliveIds()) {
    if (id === pid) continue;
    const ranged = !game.isSameRoom(pid, id) || Boolean(cd.rangedSameRoom && cd.rangedCapable);
    if (typeof prepareAttack(game, pid, { type: 'attack', targetId: id, ranged }, map) !== 'string') {
      modes.push([id, ranged ? 'ranged' : 'melee']);
    } else if (ranged && typeof prepareAttack(game, pid, { type: 'attack', targetId: id, ranged: false }, map) !== 'string'
      && game.isSameRoom(pid, id)) {
      modes.push([id, 'melee']);
    }
  }
  return Object.fromEntries(modes);
}

function resolveNormalAttack(game: GameLike, pid: PlayerId, targetId: PlayerId, ranged: boolean): void {
  const cd = game.charDef(pid);
  const tp = game.getPlayer(targetId);
  const amount = cd.dynamicDamage?.({ game, actor: pid, ranged })
    ?? (ranged
      ? (cd.rangedDamage ?? cd.attack ?? game.rules.defaultAttack)
      : (cd.meleeDamage ?? cd.attack ?? game.rules.defaultAttack));
  const decl: AttackDeclEventData = { declared: true, source: pid, target: targetId, amount, ranged, room: tp.room };
  game.log('damage', `${game.players[pid].name} ${ranged ? '远程' : '近战'}攻击 ${tp.name}（伤害 ${fmtNum(amount)}）`, { ...decl }, true);
  const applied = game.applyDamage({
    target: targetId,
    amount,
    source: pid,
    dtype: cd.attackDtype || 'physical',
    ignoreHide: cd.ignoreHide,
    isAttack: true,
    ...(cd.attackEffects && cd.attackEffects.length > 0 ? { effects: cd.attackEffects } : {}),
  });
  // 命中后的角色回调（如骷髅弓箭手打断对方取箭）；反弹/未命中不触发
  if (!applied.missed && !applied.deferred && applied.finalTarget !== pid) {
    cd.onAttackLanded?.({ game, actor: pid, target: applied.finalTarget });
  }
}

function actHeal(game: GameLike, pid: PlayerId): ActionResult {
  const p = game.players[pid];
  const before = p.hp;
  p.hp = p.maxHp;
  const data: HealEventData = {
    target: pid,
    amount: Math.round((p.hp - before) * 10000) / 10000,
    hpBefore: before, hpAfter: p.hp,
  };
  game.log('heal', `${p.name} 回复：${fmtNum(before)} → ${fmtNum(p.hp)}（满血）`, { ...data }, true);
  return { ok: true };
}

function actHide(game: GameLike, pid: PlayerId): ActionResult {
  const p = game.players[pid];
  p.hidden = true;
  game.log('state', `${p.name} 进入躲藏（指向性攻击无法锁定，AOE 与无视躲避攻击仍可命中）`);
  return { ok: true };
}

function actReveal(game: GameLike, pid: PlayerId): ActionResult {
  const p = game.players[pid];
  if (!p.hidden) return { ok: false, error: '未在躲藏状态' };
  game.revealPlayer(pid, '主动现身');
  return { ok: true };
}

function actSeek(game: GameLike, pid: PlayerId, req: ActionRequest): ActionResult {
  const targetId = req.targetId;
  if (!targetId || !game.players[targetId] || !game.players[targetId].alive) return { ok: false, error: '目标不存在或已淘汰' };
  if (!game.isSameRoom(pid, targetId)) return { ok: false, error: '只能找出同房间内躲藏的玩家' };
  const tp = game.players[targetId];
  if (!tp.hidden) return { ok: false, error: '目标未躲藏' };
  game.revealPlayer(targetId, `被 ${game.players[pid].name} 找出`);
  return { ok: true };
}

/** 瞄准（基础行动）：远程需瞄准的角色使用 */
function actAim(game: GameLike, pid: PlayerId, req: ActionRequest): ActionResult {
  const cd = game.charDef(pid);
  if (!cd.rangedNeedsAim) return { ok: false, error: '该角色无需瞄准' };
  const targetId = req.targetId;
  if (!targetId || !game.players[targetId] || !game.players[targetId].alive) return { ok: false, error: '瞄准目标不存在或已淘汰' };
  if (targetId === pid) return { ok: false, error: '不能瞄准自己' };
  game.charState(pid).aim = targetId;
  game.log('state', `${game.players[pid].name} 瞄准了 ${game.players[targetId].name}`);
  return { ok: true };
}

/** 喝牛奶：嘲讽性质，无实际作用（用户确认） */
function actMilk(game: GameLike, pid: PlayerId): ActionResult {
  game.log('action', `${game.players[pid].name} 喝了一口牛奶，向在场所有人发出嘲讽 🥛（无实际效果）`, undefined, true);
  return { ok: true };
}
