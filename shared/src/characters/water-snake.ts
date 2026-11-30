import type { CharDef, GameLike } from '../chardef.js';
import { clearActionLocks } from '../action-locks.js';
import { fmtNum, type PlayerId } from '../types.js';

/** 行动前压制「攻击自己」的伤害量（与引擎 applyPreActionVerdict 同一口径） */
function selfAttackAmount(game: GameLike, pid: PlayerId): number {
  const cd = game.charDef(pid);
  return cd.meleeDamage ?? cd.attack ?? game.rules.defaultAttack;
}

type WaterSnakeState = {
  /** 高塔所在的原房间（null = 未建成） */
  towerBaseRoom: string | null;
  /** 高塔剩余耐久（建成时 6，归零坍塌） */
  towerHp: number;
  /** 造塔进度：0/1/2 */
  buildProgress: number;
  /** 是否位于高塔内部 */
  inTower: boolean;
  /** 死后化为亡魂：不可被攻击，仍参与猜拳并使用吸/吹 */
  posthumous: boolean;
};

function waterSnakeState(game: GameLike, pid: PlayerId): WaterSnakeState {
  return game.charState(pid) as unknown as WaterSnakeState;
}

/** 行动目标（兼容单目标 targetId 与多目标 targetIds） */
function actionTargetIds(req: { targetId?: PlayerId; targetIds?: PlayerId[] }): PlayerId[] {
  return [...new Set([...(req.targetIds ?? []), ...(req.targetId ? [req.targetId] : [])])];
}

/** 高塔承受伤害：实际吸收量不超过剩余耐久，归零时坍塌。 */
function damageTower(
  game: GameLike,
  owner: PlayerId,
  amount: number,
  meta: { source?: PlayerId; tag?: string } = {},
): number {
  const st = waterSnakeState(game, owner);
  const base = st.towerBaseRoom;
  if (!base || !(st.towerHp > 0) || !(amount > 0)) return 0;
  const before = st.towerHp;
  const absorbed = Math.min(before, amount);
  st.towerHp = Math.max(0, Math.round((before - absorbed) * 10000) / 10000);
  game.log('trigger', `🗼 玄武岩高塔吸收 ${fmtNum(absorbed)} 点伤害：${fmtNum(before)} → ${fmtNum(st.towerHp)} 血`,
    {
      tower: base, towerHit: true, amount: absorbed,
      hpBefore: before, hpAfter: st.towerHp,
      ...(meta.source ? { source: meta.source } : {}),
      ...(meta.tag ? { tag: meta.tag } : {}),
    }, true);
  if (st.towerHp <= 0) collapseTower(game, owner, meta.source);
  return absorbed;
}

/** 高塔坍塌：塔内所有玩家被弹出塔外，塔回到未建造状态 */
function collapseTower(game: GameLike, owner: PlayerId, source?: PlayerId): void {
  const st = waterSnakeState(game, owner);
  const base = st.towerBaseRoom;
  if (!base) return;
  for (const pid of game.playerIds) {
    if (game.players[pid].char.inTower === true && game.players[pid].room === base) {
      game.relocatePlayer(pid, base);
      game.log('trigger', `🗼 高塔坍塌：${game.players[pid].name} 被弹出塔外`, { pid, tower: base }, true);
    }
  }
  st.towerBaseRoom = null;
  st.towerHp = 0;
  st.buildProgress = 0;
  st.inTower = false;
  game.log('trigger', `🗼 ${base} 的玄武岩高塔坍塌！`,
    { tower: base, towerCollapse: true, ...(source ? { source } : {}) }, true);
}

/**
 * 15. 飞天水螅（Issue #71）
 *
 * - 血量 3、攻击 1.5；
 * - 消耗一次行动造玄武岩高塔（需 2 次行动造完）：塔 6 点耐久，吸收所在房间的房间级伤害——无论塔内是否有人，
 *   房间级伤害都会击中高塔（塔内无人也会被炸塌）；塔壁只豁免塔内玩家，塔外玩家不受塔保护、正常结算；
 *   塔内外隔绝、算作新房间，建成后自身进入塔内；
 * - 自身与敌人同处塔内时，敌人行动前须判定：胜→正常行动、平→本次行动无效、负→攻击自己；
 * - 吸/吹各消耗一次行动：
 *   吸 = 其他房间→自己房间 / 自己房间→塔内；吹 = 塔内或自己房间→指定其他房间；
 * - 死后化为亡魂：不可被攻击，仍参与猜拳、可使用吸/吹。
 */
export const waterSnake: CharDef = {
  id: 'water-snake',
  name: '飞天水螅',
  desc: '血量3、攻击1.5，无法主动回复。花两次行动在当前房间建造玄武岩高塔：塔有6点耐久，吸收房间级伤害——无论塔内是否有人，伊万/三刀等房间级伤害都会击中高塔（塔内无人也会被炸塌）；塔壁只豁免塔内玩家，塔外玩家不受塔保护。塔内外隔绝，建成后自身进入塔内。与敌人同处塔内时，敌人行动前须判定，胜则正常行动，平局本次无效，输则攻击自己。吸/吹各消耗一次行动：吸把敌人拉到自己房间或吸进塔内；吹把塔内或同房间的敌人送到指定的其他房间。死后化为亡魂，仍可猜拳和使用吸/吹，且不可被攻击。',
  hp: 3,
  attack: 1.5,
  attackType: 'melee',
  attackDesc: '近战攻击同房间目标（伤害 1.5）；高塔内外隔绝，无法直接攻击塔壁另一端的目标',
  blockBaseActions: ['heal'],
  traits: ['tower'],
  ignoresStatuses: ({ game, player }) => waterSnakeState(game, player).posthumous === true,
  init: () => ({ towerBaseRoom: null, towerHp: 0, buildProgress: 0, inTower: false, posthumous: false }),
  /** 亡魂免疫：化为亡魂后不再受到伤害（也避免了被反复击杀） */
  onBeforeDamage: ({ game, req, owner }) => {
    if (req.target !== owner) return;
    const st = waterSnakeState(game, owner);
    if (st.posthumous === true) return 'skip';
  },
  /**
   * 高塔吸收所在房间的房间级伤害，塔内玩家由塔壁保护（Issue #128 最终定案 2026-11-29）：
   * 高塔是房间内的实体结构——**无论塔内是否有人**，房间级伤害（伊万/三刀/炸弹等）都会击中高塔
   * （耐久扣减、归零坍塌"爆炸"）；但塔壁**只豁免塔内玩家**，塔外玩家不受塔保护、按房间级伤害正常结算。
   */
  absorbRoomDamage: ({ game, owner, room, amount, source, tag }) => {
    const st = waterSnakeState(game, owner);
    if (st.towerBaseRoom !== room || !(st.towerHp > 0)) return false;
    damageTower(game, owner, amount, { source, tag });
    return true;
  },
  /** 首次致死 → 化为亡魂（不死亡，继续参与对局） */
  onLethalDamage: ({ game, player }) => {
    const st = waterSnakeState(game, player);
    const p = game.getPlayer(player);
    if (st.posthumous === true) {
      p.hp = 0;
      return 'prevent';
    }
    st.posthumous = true;
    game.clearStatusEffects(player);
    clearActionLocks(game, player);
    p.hp = 0;
    p.invisible = true;
    game.log('trigger', `👻 ${p.name} 被杀后化为亡魂：不可被攻击，仍参与猜拳并使用吸/吹`, { pid: player, posthumous: true }, true);
    return 'prevent';
  },
  countsAsAliveForWin: ({ game, player }) => waterSnakeState(game, player).posthumous !== true,
  /** 亡魂状态只能使用吸/吹（或跳过） */
  validateAction: ({ game, player, action }) => {
    const st = waterSnakeState(game, player);
    if (st.posthumous !== true) return null;
    if (action.type === 'inhale' || action.type === 'blow' || action.type === 'skip') return null;
    return '亡魂状态只能使用吸/吹（或跳过）';
  },
  /** 塔内压制：与飞天水螅同处塔内的敌人行动前须判定（胜=正常、平=无效、负=打自己） */
  onBeforeAction: ({ game, owner, player }) => {
    if (!game.players[owner]?.alive) return;
    const snake = waterSnakeState(game, owner);
    if (snake.towerBaseRoom == null || snake.inTower !== true) return;
    const actor = game.players[player];
    if (actor.char.inTower !== true) return;
    if (actor.room !== snake.towerBaseRoom) return;

    // player 模式（对局默认）：双方亲自出拳，判定结束后再由引擎继续本次行动
    if (game.rules.skillJudgeMode !== 'serverRoll') {
      return {
        judge: { kind: 'tower', owner, opponent: player, rounds: 1, label: '塔内压制判定' },
        onResult: (result: 'win' | 'lose' | 'tie') => (result === 'win' ? 'selfAttack' : result === 'lose' ? 'normal' : 'block'),
        describe: (verdict, g, pid) => (verdict === 'block'
          ? `🗼 ${g.getPlayer(pid).name} 的塔内判定为平局，本次行动无效`
          : `🗼 ${g.getPlayer(pid).name} 的塔内判定失败，攻击了自己（${fmtNum(selfAttackAmount(g, pid))} 伤）`),
      };
    }

    // serverRoll（AI 对局/测试场）：即时单掷，不重掷
    const throwName = (t: string) => (t === 'rock' ? '石头' : t === 'scissors' ? '剪刀' : '布');
    const roll = game.rollJudgeThrows(player, owner); // 敌人视角：win=敌人胜
    const detail = `${actor.name} ${throwName(roll.a)} vs ${game.players[owner].name} ${throwName(roll.b)}`;
    if (roll.result === 'win') {
      game.log('trigger', `🗼 塔内判定：${detail} → ${actor.name} 正常行动`, { pid: player, owner, ...roll }, true);
      return;
    }
    if (roll.result === 'tie') {
      game.log('trigger', `🗼 塔内判定：${detail} → 平局，${actor.name} 本次行动无效`, { pid: player, owner, ...roll }, true);
      return { verdict: 'block', describe: (_, g, pid) => `🗼 ${g.getPlayer(pid).name} 的行动被高塔压制，本次行动无效` };
    }
    game.log('trigger', `🗼 塔内判定：${detail} → ${actor.name} 输了，攻击自己`, { pid: player, owner, ...roll }, true);
    return {
      verdict: 'selfAttack',
      describe: (_, g, pid) => `🗼 ${g.getPlayer(pid).name} 在塔内判定失败，攻击了自己（${fmtNum(selfAttackAmount(g, pid))} 伤）`,
    };
  },
  /** 为同房间的其他玩家提供「攻击高塔」环境行动（塔内、塔外都能打） */
  extraActionsForOthers: ({ game, owner, viewer }) => {
    const snake = waterSnakeState(game, owner);
    if (snake.towerBaseRoom == null) return [];
    if (game.players[viewer]?.room !== snake.towerBaseRoom) return [];
    const base = snake.towerBaseRoom;
    return [{
      name: 'attackTower',
      label: '攻击高塔',
      desc: `消耗本次行动攻击 ${base} 的玄武岩高塔（当前 ${fmtNum(typeof snake.towerHp === 'number' ? snake.towerHp : 0)}/6 血）；塔血归零会坍塌，塔内玩家被弹出。`,
      typeLabel: '环境',
      targetHint: 'none',
      validate: (ctx) => {
        const st = waterSnakeState(ctx.game, owner);
        if (st.towerBaseRoom == null) return '高塔已经不存在';
        if (ctx.game.players[ctx.actor].room !== st.towerBaseRoom) return '需要与高塔同房间';
        return null;
      },
      execute: (ctx) => {
        const st = waterSnakeState(ctx.game, owner);
        if (!st.towerBaseRoom) return;
        const def = ctx.game.charDef(ctx.actor);
        const amount = def.meleeDamage ?? def.attack ?? ctx.game.rules.defaultAttack;
        damageTower(ctx.game, owner, amount, { source: ctx.actor, tag: 'attack-tower' });
      },
    }];
  },
  aiStrategy: ({ game, pid, alive, st }) => {
    const snake = st as unknown as WaterSnakeState;
    const visible = alive.filter((p) => p !== pid && !(game.players[p].hidden || game.players[p].invisible));
    if (snake.posthumous === true || snake.towerBaseRoom != null) {
      const outsider = visible.find((p) => game.players[p].room === game.players[pid].room && game.players[p].char.inTower !== true);
      if (outsider) return { type: 'inhale', targetId: outsider };
      const insider = visible.find((p) => game.players[p].char.inTower === true);
      const destination = game.roomIds.find((room) => room !== game.players[pid].room);
      if (insider && destination) return { type: 'blow', targetId: insider, room: destination };
      if (visible[0]) return { type: 'inhale', targetId: visible[0] };
      return undefined;
    }
    return { type: 'buildTower' };
  },
  actions: [
    {
      name: 'buildTower',
      label: '造玄武岩高塔',
      desc: '消耗本次行动建造高塔（需 2 次行动造完）：塔 6 点耐久并吸收房间级伤害（塔内无人也会被炸塌），塔内外隔绝、算作新房间；建成后自身进入塔内。',
      targetHint: 'none',
      validate: (ctx) => {
        const st = waterSnakeState(ctx.game, ctx.actor);
        if (st.towerBaseRoom != null) return '高塔已经建成';
        if (st.posthumous === true) return '亡魂状态无法造塔';
        return null;
      },
      revealOnUse: '建造高塔',
      execute: (ctx) => {
        const st = waterSnakeState(ctx.game, ctx.actor);
        const p = ctx.game.getPlayer(ctx.actor);
        st.buildProgress += 1;
        if (st.buildProgress < 2) {
          ctx.game.log('action', `🗼 ${p.name} 开始建造玄武岩高塔（1/2，需再消耗一次行动）`, { pid: ctx.actor, progress: 1 }, true);
          return;
        }
        st.buildProgress = 2;
        st.towerBaseRoom = p.room;
        st.towerHp = 6;
        ctx.present?.({ moves: ctx.game.relocatePlayer(ctx.actor, p.room, true) });
        ctx.game.log('trigger', `🗼 ${p.name} 在 ${p.room} 建成玄武岩高塔并进入塔内（塔内外隔绝、算作新房间）`,
          { pid: ctx.actor, room: p.room, towerBaseRoom: p.room }, true);
      },
    },
    {
      name: 'inhale',
      label: '吸',
      desc: '消耗本次行动，把一名或多名敌人吸近一格：其他房间 → 自己房间；自己房间 → 高塔内部。',
      targetHint: 'anyPlayer',
      multiTarget: true,
      validate: (ctx) => {
        const st = waterSnakeState(ctx.game, ctx.actor);
        const ids = actionTargetIds(ctx.params);
        const p = ctx.game.getPlayer(ctx.actor);
        if (ids.length === 0) return '请选择至少一个目标';
        for (const targetId of ids) {
          const target = ctx.game.players[targetId];
          if (!target?.alive) return '目标不存在或已淘汰';
          if (targetId === ctx.actor) return '不能吸自己';
          if (target.hidden || target.invisible) return '无法锁定躲藏/隐身的玩家';
          if (target.char.inTower === true) return '目标已经在塔内';
          if (target.room === p.room && (st.towerBaseRoom == null || st.towerBaseRoom !== p.room)) {
            return '当前房间没有高塔，无法把人吸进塔内';
          }
        }
        return null;
      },
      revealOnUse: '吸',
      execute: (ctx) => {
        const ids = actionTargetIds(ctx.params);
        const p = ctx.game.getPlayer(ctx.actor);
        const moves: { pid: string; fromRoom: string; toRoom: string; tower?: 'enter' | 'exit' }[] = [];
        for (const targetId of ids) {
          const target = ctx.game.players[targetId];
          if (!target) continue;
          if (target.room !== p.room) {
            const from = target.room;
            moves.push(...ctx.game.relocatePlayer(targetId, p.room));
            ctx.game.log('trigger', `🌀 ${p.name} 一吸：${target.name} 被从 ${from} 吸到 ${p.room}（拉近一格）`, { pid: targetId, source: ctx.actor, from, to: p.room }, true);
            continue;
          }
          moves.push(...ctx.game.relocatePlayer(targetId, target.room, true));
          ctx.game.log('trigger', `🌀 ${p.name} 一吸：${target.name} 被吸进高塔内部（塔内外隔绝）`, { pid: targetId, source: ctx.actor }, true);
        }
        ctx.present?.({ targetIds: ids, moves });
      },
    },
    {
      name: 'blow',
      label: '吹',
      desc: '消耗本次行动，把一名或多名塔内或同房间敌人统一吹到指定的其他房间。',
      targetHint: 'sameRoomOrTowerPlayer',
      roomHint: true,
      roomExcludeCurrent: true,
      multiTarget: true,
      validate: (ctx) => {
        const ids = actionTargetIds(ctx.params);
        const p = ctx.game.getPlayer(ctx.actor);
        const destination = ctx.params.room;
        if (!destination) return '请选择吹飞落点房间';
        if (!ctx.game.roomIds.includes(destination)) return '吹飞落点房间不存在';
        if (destination === p.room) return '吹飞落点不能是当前房间';
        if (ids.length === 0) return '请选择至少一个目标';
        for (const targetId of ids) {
          const target = ctx.game.players[targetId];
          if (!target?.alive) return '目标不存在或已淘汰';
          if (targetId === ctx.actor) return '不能吹自己';
          if (target.hidden || target.invisible) return '无法锁定躲藏/隐身的玩家';
          if (target.room !== p.room) return '只能吹塔内或自己房间里的敌人';
        }
        return null;
      },
      revealOnUse: '吹',
      execute: (ctx) => {
        const ids = actionTargetIds(ctx.params);
        const p = ctx.game.getPlayer(ctx.actor);
        const destination = ctx.params.room as string;
        const moves: { pid: string; fromRoom: string; toRoom: string; tower?: 'enter' | 'exit' }[] = [];
        for (const targetId of ids) {
          const target = ctx.game.players[targetId];
          if (!target) continue;
          const from = target.room;
          const wasInTower = target.char.inTower === true;
          moves.push(...ctx.game.relocatePlayer(targetId, destination));
          ctx.game.log('trigger', `🌪 ${p.name} 一吹：${target.name} 被从 ${wasInTower ? '塔内' : from} 吹到 ${destination}`, { pid: targetId, source: ctx.actor, from, to: destination, tower: wasInTower ? 'exit' : undefined }, true);
        }
        ctx.present?.({ targetIds: ids, room: destination, moves });
      },
    },
  ],
};
