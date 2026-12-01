/**
 * 小撸哥（Issue #2，原稿第 36 页 · 速查表 R29）
 *
 * 原稿（OCR）+ 2026-12-01 作者口径：
 *  - 初始 **血量 4、攻击 2**（1 个本体）；
 *  - **第一次分裂＝2 个，各 2 血、攻击 1**；**第二次分裂＝4 个，各 1 血、攻击 1**；
 *    **最多分裂两次**，之后即便有分身被打碎也不再分裂（作者 2026-12-01 二次确认）；
 *  - **受到攻击（≤4 点）会分裂**，也可主动分裂；
 *  - 分裂后的小撸哥**攻击后会减 1 血上限**，直至最后一个小撸哥的最后一滴血；
 *  - 分裂出的小撸哥会**一起攻击，伤害可分配**，**单体攻击最多同时杀死 1 个小撸哥**；
 *  - 最后一个小撸哥死亡时，可对任意人进行**三局判定**，赢满两次则扣对方 2 血，
 *    自己变回次级小撸哥（**最多使用 3 次，对同一个人最多 2 次**）。
 *
 * 实现口径（逐条对应，未写明处列入 docs/GAME_RULES.md 的 A-33）：
 *  - 本体是「一窝分身」：每个分身有自己的当前血量与血量上限，**总血量不因分裂凭空增加**——
 *    分裂只作用于**被击中的那一个分身**：它一分为二，当前血量与上限各对半，其余分身原地不动。
 *    所以 4/4 挨 1 伤 → 1.5/2 ×2；再挨 1 伤只分其中一个 → 1.5/2 + 0.25/1 ×2（3 个），
 *    把另一个 1.5 也打分裂才到 4 个（总量始终守恒，只是摊薄）。
 *  - 每个分身最多分裂两次（0→1→2 代），场上最多 4 个；主动分裂会把还能分裂的分身各分一次。
 *  - 单体伤害只落在**一个**分身身上，超出该分身剩余血量的伤害**不溢出**（因此一次单体攻击
 *    最多杀死 1 个分身）；范围伤害由分身依次承担，可以一次带走多个分身。
 *  - 受到「普通攻击」且单次伤害 ≤4、命中后该分身仍存活时，**只分裂这个分身**。
 *  - 输出按「每个分身各自出手」：**本体 2 伤、每个分身 1 伤**，总伤害 = 2 + 1 × 分身数；
 *    基础攻击打一个目标，「分身集火」可把总伤害平均分配给多名同房间目标。
 *  - **分裂出来的分身**每次攻击后血量上限 -1（最低 1，并同步压低当前血量）；本体不衰减。
 *  - 最后一个分身倒下时：通过通用「找人判定」接口（shared/src/duel.ts）挑对手——真人自己选，
 *    AI/超时/自动化取伤害来源或最弱敌人；三局两胜，赢满 2 局扣对方 2 血、
 *    自己以「次级小撸哥」（1 血、攻击 1，**最后一级，不能再分裂**）复活；失败或次数用尽（全局 3 次、
 *    同一人 2 次）则正常淘汰。
 *  - 分身靠分裂与复活续命，不能主动「回复」回满血（与骷髅、狂猎等角色的既有口径一致）。
 */

import type {
  CharActionContext, CharActionDef, CharDef, DamageHookCtx, DamagedHookCtx, LethalDamageCtx,
} from '../chardef.js';
import { fmtNum, type PlayerId } from '../types.js';
import { requestDuel } from '../duel.js';

export const LUGE_CHAR_ID = 'luge';

/** 初始分身数 */
const START_BODIES = 1;
/** 单个分身的基础血量上限 */
export const LUGE_BODY_MAX = 4;
/**
 * 每个分身最多分裂两次（0→1→2 代）与场上分身数上限：
 * 1 个 → 第一次 2 个 → 两个都分过才是 4 个；之后不再分裂。
 */
export const LUGE_MAX_SPLITS = 2;
export const LUGE_MAX_BODIES = 4;
/** 「受到攻击（≤4 点）会分裂」——超过 4 点的单次攻击压不住，不再分裂 */
const SPLIT_MAX_HIT = 4;
/** 本体出手 2 伤、每个分裂体出手 1 伤（作者 2026-12-01 口径） */
export const LUGE_ATTACK_MAIN = 2;
export const LUGE_ATTACK_CLONE = 1;
/** 复活判定：三局两胜 */
const REVIVE_ROUNDS = 3;
const REVIVE_WINS = 2;
/** 复活判定全局上限 / 同一目标上限 */
export const LUGE_REVIVE_USES = 3;
export const LUGE_REVIVE_PER_TARGET = 2;
/** 复活成功扣对方 2 血 */
const REVIVE_PENALTY = 2;

export interface LugeBody {
  hp: number;
  maxHp: number;
  /** 是否由分裂产生（分裂体攻击后会衰减血量上限；未分裂过的本体不衰减） */
  clone: boolean;
  /** 已分裂代数：0 = 未分裂，最多 LUGE_MAX_SPLITS；旧快照缺省时按 clone 推断 */
  gen?: number;
}

export interface LugeState {
  bodies: LugeBody[];
  /** onBeforeDamage → onDamaged 之间传递：本次命中的分身下标（单体） */
  hitBody: number | null;
  /** 本次是范围伤害（由分身依次承担） */
  hitAoe: boolean;
  /** 本次命中是否满足分裂条件（普通攻击、伤害 ≤4） */
  splitEligible: boolean;
  /** 复活判定已用次数（全局） */
  judgeUses: number;
  /** 对每个人的复活判定次数 */
  judgeUsedOn: Record<string, number>;
  /** 复活判定进行中（伤害结算已拦下，等出拳结果） */
  awaitingRevive: boolean;
  /** 与 CharRuntimeState 的索引签名对齐（引擎侧状态是自由字典） */
  [key: string]: unknown;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

function state(game: CharActionContext['game'], pid: PlayerId): LugeState {
  return game.charState(pid) as unknown as LugeState;
}

/** 把分身血量同步到公开的 hp / maxHp（UI、胜负与其它角色读的都是这两个字段） */
function sync(game: CharActionContext['game'], pid: PlayerId): void {
  const p = game.getPlayer(pid);
  const s = state(game, pid);
  p.hp = round3(s.bodies.reduce((sum, b) => sum + b.hp, 0));
  p.maxHp = round3(s.bodies.reduce((sum, b) => sum + b.maxHp, 0));
}

/** 单体伤害落点：血量最多的分身挡在前面（同血取座次靠前） */
function frontBody(bodies: LugeBody[]): number {
  let idx = 0;
  for (let i = 1; i < bodies.length; i++) if (bodies[i].hp > bodies[idx].hp) idx = i;
  return idx;
}

const bodyGen = (b: LugeBody) => (typeof b.gen === 'number' ? b.gen : b.clone ? 1 : 0);

/** 这个分身还能不能再分裂：自己没分满两次、场上还没到 4 个 */
function canSplitBody(s: LugeState, b: LugeBody): boolean {
  return b.hp > 0 && bodyGen(b) < LUGE_MAX_SPLITS && s.bodies.length < LUGE_MAX_BODIES;
}

/** 单个分身的出手伤害：本体 2、分裂体 1 */
const bodyAttack = (b: LugeBody) => (b.clone ? LUGE_ATTACK_CLONE : LUGE_ATTACK_MAIN);

/** 全窝总输出（不依赖引擎 dynamicDamage 的累加口径，AI 与日志共用） */
function totalAttack(s: LugeState): number {
  return s.bodies.reduce((sum, b) => sum + bodyAttack(b), 0);
}

/**
 * 单个分身一分为二：只有它自己的当前血量与上限各对半，其余分身不动（总量守恒）。
 * 例：1.5/2 挨 1 伤后是 0.5/2 → 拆成 0.25/1 + 0.25/1。
 */
function splitOne(s: LugeState, idx: number): LugeBody {
  const b = s.bodies[idx];
  const hp = round3(b.hp / 2);
  const maxHp = round3(b.maxHp / 2);
  b.hp = round3(b.hp - hp);
  b.maxHp = round3(b.maxHp - maxHp);
  b.gen = bodyGen(b) + 1;
  b.clone = true;
  const twin: LugeBody = { hp, maxHp, clone: true, gen: b.gen };
  s.bodies.push(twin);
  return twin;
}

/**
 * 主动分裂：把还能分裂的分身依次各分一次，最多补到 4 个。
 * 1 个 → 2 个；两个都还能分时再一次到 4 个；只有一个能分时只补 1 个。
 */
function splitAll(s: LugeState): number {
  const order = s.bodies.map((_, i) => i).sort((a, b) => s.bodies[b].hp - s.bodies[a].hp);
  for (const i of order) {
    if (s.bodies.length >= LUGE_MAX_BODIES) break;
    const b = s.bodies[i];
    if (b && canSplitBody(s, b)) splitOne(s, i);
  }
  return s.bodies.length;
}

/** 分裂体攻击后：血量上限 -1（最低 1），并同步压低当前血量 */
function decayClones(s: LugeState): LugeBody[] {
  const decayed: LugeBody[] = [];
  for (const b of s.bodies) {
    if (!b.clone || b.maxHp <= 1) continue;
    b.maxHp = round3(b.maxHp - 1);
    b.hp = round3(Math.min(b.hp, b.maxHp));
    decayed.push(b);
  }
  return decayed;
}

const bodySummary = (s: LugeState) => s.bodies.map((b) => `${fmtNum(b.hp)}/${fmtNum(b.maxHp)}`).join(' · ');

export const lugeChar: CharDef = {
  id: LUGE_CHAR_ID,
  name: '小撸哥',
  desc: `血量4、攻击2（1 个本体）。分裂最多两代（每个分身最多再分一次）：受击（普通攻击、单次≤4 伤、命中后该分身还活着）时，只有被打中的那个分身一分为二（血量与上限各对半，其余分身不动）；也可消耗行动主动分裂，把还能分裂的分身各分一次。4/4 挨一下变 2 个 1.5/2，再把其中一个打分裂是 3 个，两个都分过才到 4 个；总量始终守恒。单体攻击只打一个分身且伤害不溢出——最多同时杀死 1 个分身；范围伤害可一次带走多个。所有分身一起出手：初始本体 2 伤、分裂后每个分身 1 伤，基础攻击打一个目标，「分身集火」可把总伤害分配给多名同房间目标。分裂体每次攻击后血量上限 -1（最低 1 血）。最后一个分身倒下时可对任意存活玩家进行三局判定（玩家自己挑对手；赢满 2 局扣对方 2 血并变回 1 血次级小撸哥——最后一级，不能再分裂；最多 3 次，对同一人最多 2 次），判定失败即淘汰。无法主动「回复」。`,
  hp: LUGE_BODY_MAX * START_BODIES,
  attack: LUGE_ATTACK_MAIN,
  attackType: 'melee',
  meleeDamage: LUGE_ATTACK_MAIN,
  rangedCapable: false,
  /** 分身靠分裂与复活续命，不能主动「回复」回满血（同骷髅/狂猎口径） */
  blockBaseActions: ['heal'],
  traits: ['swarm'],
  init: (): LugeState => ({
    bodies: Array.from({ length: START_BODIES }, () => ({ hp: LUGE_BODY_MAX, maxHp: LUGE_BODY_MAX, clone: false, gen: 0 })),
    hitBody: null,
    hitAoe: false,
    splitEligible: false,
    judgeUses: 0,
    judgeUsedOn: {},
    awaitingRevive: false,
  }),
  aiStrategy: ({ game, st, members }) => {
    const s = st as unknown as LugeState;
    if (!Array.isArray(s.bodies) || s.bodies.length === 0) return undefined;
    const visible = members.filter((p) => !(game.players[p].hidden || game.players[p].invisible));
    const canGrow = s.bodies.length < LUGE_MAX_BODIES
      && s.bodies.some((b) => b.hp > 0 && bodyGen(b) < LUGE_MAX_SPLITS);
    if (visible.length === 0) return canGrow ? { type: 'splitBody' } : undefined;
    const weakest = [...visible].sort((a, b) => game.players[a].hp - game.players[b].hp)[0];
    // 能一刀带走先补刀；打不死就先把分身养到 2/4 个（多一个分身多 1 伤）
    if (game.players[weakest].hp <= totalAttack(s)) return { type: 'attack', targetId: weakest };
    if (canGrow) return { type: 'splitBody' };
    return { type: 'attack', targetId: weakest };
  },

  /** 所有分身一起攻击：本体 2 伤 + 每个分裂体 1 伤 */
  dynamicDamage: ({ game, actor, ranged }) => {
    if (ranged) return undefined;
    const s = state(game, actor);
    if (!Array.isArray(s.bodies) || s.bodies.length === 0) return undefined;
    return totalAttack(s);
  },

  /**
   * 伤害入口：把「一窝分身」拆成单体/范围的承受方式。
   * 单体伤害落到一个分身上并不许溢出（最多杀死 1 个），范围伤害由分身依次承担。
   */
  onBeforeDamage: (ctx: DamageHookCtx) => {
    const { game, req, owner } = ctx;
    if (req.target !== owner) return;
    const s = state(game, owner);
    if (!Array.isArray(s.bodies) || s.bodies.length === 0) return;
    // 精神攻击 / 秒杀按整团结算：直接清零总血量，交给复活判定
    if (req.dtype === 'mental' || req.instakill) return;

    if (req.aoe) {
      s.hitAoe = true;
      s.hitBody = null;
      s.splitEligible = false;
      const total = s.bodies.reduce((sum, b) => sum + b.hp, 0);
      if (req.amount > total) req.amount = round3(total);
      return;
    }

    const idx = frontBody(s.bodies);
    const body = s.bodies[idx];
    s.hitAoe = false;
    s.hitBody = idx;
    s.splitEligible = req.isAttack === true && req.amount <= SPLIT_MAX_HIT;
    if (req.amount > body.hp) {
      game.log('state', `🪵 单体伤害只落在 1 个分身身上，超出该分身剩余 ${fmtNum(body.hp)} 血的部分不溢出`, { pid: owner, bodyHp: body.hp }, true);
      req.amount = round3(body.hp);
    }
  },

  /** 伤害结算后：扣分身血量、移走被打碎的分身、满足条件就原地分裂 */
  onDamaged: (ctx: DamagedHookCtx) => {
    const { game, player, applied } = ctx;
    const s = state(game, player);
    if (!Array.isArray(s.bodies) || s.bodies.length === 0) return;

    let remaining = applied.amount;
    if (s.hitAoe) {
      // 范围伤害：残血分身先碎，伤害依次消耗（可一次带走多个分身）
      const order = s.bodies.map((_, i) => i).sort((a, b) => s.bodies[a].hp - s.bodies[b].hp);
      for (const i of order) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, s.bodies[i].hp);
        s.bodies[i].hp = round3(s.bodies[i].hp - take);
        remaining = round3(remaining - take);
      }
    } else {
      const idx = s.hitBody ?? frontBody(s.bodies);
      const body = s.bodies[idx];
      if (body) body.hp = round3(Math.max(0, body.hp - remaining));
    }

    const hit = s.hitBody != null ? s.bodies[s.hitBody] : null;
    const before = s.bodies.length;
    s.bodies = s.bodies.filter((b) => b.hp > 0);
    const broken = before - s.bodies.length;
    if (broken > 0) {
      game.log('trigger', `🪵 ${game.getPlayer(player).name} 的 ${broken} 个分身被打碎（剩余 ${s.bodies.length} 个）`,
        { pid: player, bodies: s.bodies.map((b) => ({ hp: b.hp, maxHp: b.maxHp })) }, true);
    }

    // 受击分裂：只有被打中的那个分身一分为二（其余分身原地不动）；它得活下来，且自己没分满两次
    if (s.splitEligible && applied.amount > 0 && !s.hitAoe && hit && hit.hp > 0
      && s.bodies.includes(hit) && canSplitBody(s, hit)) {
      splitOne(s, s.bodies.indexOf(hit));
      game.log('trigger', `🪵 ${game.getPlayer(player).name} 被打中的分身分裂！场上 ${s.bodies.length} 个：${bodySummary(s)}`,
        { pid: player, split: true, bodies: s.bodies.map((b) => ({ hp: b.hp, maxHp: b.maxHp, gen: bodyGen(b) })) }, true);
    }

    s.hitBody = null;
    s.hitAoe = false;
    s.splitEligible = false;
    sync(game, player);
  },

  /** 攻击命中后：分裂出来的分身血量上限 -1 */
  onAttackLanded: ({ game, actor }) => {
    const s = state(game, actor);
    if (!Array.isArray(s.bodies) || s.bodies.length === 0) return;
    const decayed = decayClones(s);
    if (decayed.length === 0) return;
    sync(game, actor);
    game.log('state', `🪵 分裂体出手后消耗自身：血量上限 -1 → ${bodySummary(s)}`,
      { pid: actor, bodies: s.bodies.map((b) => ({ hp: b.hp, maxHp: b.maxHp })) }, true);
  },

  /** 最后一个分身倒下：三局判定翻盘，赢满 2 局扣对方 2 血并变回次级小撸哥 */
  onLethalDamage: (ctx: LethalDamageCtx) => {
    const { game, player, req } = ctx;
    const s = state(game, player);
    const me = game.getPlayer(player);
    if (s.awaitingRevive) {
      me.hp = 0;
      return 'prevent'; // 判定进行中：保持倒地等待结果
    }
    if (s.judgeUses >= LUGE_REVIVE_USES) {
      game.log('trigger', `🪵 ${me.name} 的最后一个分身倒下（复活判定已用尽 ${s.judgeUses}/${LUGE_REVIVE_USES}），就此倒下`,
        { pid: player, judgeUses: s.judgeUses }, true);
      return 'die';
    }

    s.awaitingRevive = true;
    me.hp = 0;
    // 「找判定对手」是通用能力：原稿「对任意人」→ 真人由玩家自己挑（超时/AI/serverRoll 自动兜底）
    const settle = (opponent: PlayerId) => (wins: number) => {
      const st2 = state(game, player);
      st2.awaitingRevive = false;
      if (game.phase === 'over') return;
      const self = game.getPlayer(player);
      if (wins >= REVIVE_WINS) {
        st2.bodies = [{ hp: 1, maxHp: 1, clone: true, gen: LUGE_MAX_SPLITS }];
        self.alive = true;
        self.hidden = false;
        self.invisible = false;
        sync(game, player);
        game.log('trigger', `🪵 判定 ${wins}/${REVIVE_ROUNDS} 成功！${self.name} 变回次级小撸哥（1 血，最后一级，不能再分裂），${game.players[opponent].name} 被扣 ${REVIVE_PENALTY} 血`,
          { pid: player, wins, rounds: REVIVE_ROUNDS, opponent }, true);
        game.roundSummary.push(`${self.name} 复活判定成功（变回次级小撸哥）`);
        if (game.players[opponent]?.alive) {
          game.applyDamage({ target: opponent, amount: REVIVE_PENALTY, source: player, dtype: 'physical', tag: 'luge-revive' });
        }
        return;
      }
      game.log('trigger', `🪵 判定 ${wins}/${REVIVE_ROUNDS} 失败，最后一个小撸哥就此倒下`, { pid: player, wins }, true);
      game.eliminate(player, 'luge-revive-failed');
    };

    let opponent: PlayerId | null = null;
    requestDuel(game, {
      kind: 'luge',
      label: '小撸哥复活判定',
      owner: player,
      rounds: REVIVE_ROUNDS,
      policy: {
        preferred: req.source ?? null,
        ask: true, // 原稿「对任意人」：真人自己挑；AI/超时/serverRoll 取伤害来源或最弱敌人
        perTargetLimit: LUGE_REVIVE_PER_TARGET,
        usedOn: s.judgeUsedOn,
        auto: 'preferred',
      },
      resolve: (wins) => settle(opponent!)(wins),
      onNoTarget: () => {
        const st2 = state(game, player);
        st2.awaitingRevive = false;
        game.log('trigger', `🪵 ${me.name} 的最后一个分身倒下，且没有可判定的对手，就此倒下`, { pid: player }, true);
        game.eliminate(player, 'luge-revive-no-target');
      },
      onTarget: (target) => {
        opponent = target;
        s.judgeUses++;
        s.judgeUsedOn[target] = (s.judgeUsedOn[target] ?? 0) + 1;
        game.log('trigger', `🪵 最后一个小撸哥倒下……与 ${game.players[target].name} 三局判定（第 ${s.judgeUses}/${LUGE_REVIVE_USES} 次；对同一人第 ${s.judgeUsedOn[target]}/${LUGE_REVIVE_PER_TARGET} 次）：赢满 ${REVIVE_WINS} 局扣对方 ${REVIVE_PENALTY} 血并变回次级小撸哥`,
          { pid: player, opponent: target, judgeUses: s.judgeUses, usesOnTarget: s.judgeUsedOn[target] }, true);
      },
    });
    return 'prevent';
  },

  /** 倒地等判定期间不参与行动（仍计入存活、仍参与猜拳） */
  skipsAction: ({ game, player }) => state(game, player).awaitingRevive === true,

  actions: [
    {
      name: 'splitBody',
      label: '主动分裂',
      desc: `消耗一次行动，让还能分裂的分身各分一次（各自血量与上限对半，总量不变，最多补到 ${LUGE_MAX_BODIES} 个；每个分身最多两代、再分一次）。分裂体每次攻击后血量上限 -1。`,
      typeLabel: '分身',
      targetHint: 'none',
      validate: (ctx) => {
        const s = state(ctx.game, ctx.actor);
        if (!Array.isArray(s.bodies) || s.bodies.length === 0) return '当前没有分身';
        if (s.bodies.length >= LUGE_MAX_BODIES) return `分身已达上限（${LUGE_MAX_BODIES} 个）`;
        if (!s.bodies.some((b) => canSplitBody(s, b))) return '最后一级小撸哥不能再分裂';
        return null;
      },
      revealOnUse: '主动分裂',
      execute: (ctx) => {
        const game = ctx.game;
        const s = state(game, ctx.actor);
        splitAll(s);
        sync(game, ctx.actor);
        game.log('trigger', `🪵 ${game.getPlayer(ctx.actor).name} 主动分裂！场上 ${s.bodies.length} 个：${bodySummary(s)}`,
          { pid: ctx.actor, split: true, bodies: s.bodies.map((b) => ({ hp: b.hp, maxHp: b.maxHp, gen: bodyGen(b) })) }, true);
        return { presentation: { bodies: s.bodies.map((b) => ({ hp: b.hp, maxHp: b.maxHp })) } };
      },
    },
    {
      name: 'swarmStrike',
      label: '分身集火（伤害分配）',
      desc: `所有分身一起出手：本体 2 伤 + 每个分身 1 伤，总伤害平均分配给选中的同房间敌人（可选多名）。攻击后分裂体血量上限 -1。`,
      typeLabel: '分身',
      multiTarget: true,
      targetHint: 'sameRoomPlayer',
      validate: (ctx) => {
        const ids = ctx.params.targetIds ?? (ctx.params.targetId ? [ctx.params.targetId] : []);
        if (ids.length === 0) return '至少选择一名同房间目标';
        const s = state(ctx.game, ctx.actor);
        if (!Array.isArray(s.bodies) || s.bodies.length === 0) return '当前没有分身可以出手';
        for (const id of ids) {
          if (!ctx.game.players[id]) return '目标不存在';
          if (!ctx.game.players[id].alive) return '目标已淘汰';
          if (id === ctx.actor) return '不能攻击自己';
          if (!ctx.game.isSameRoom(ctx.actor, id)) return '分身集火只能打同房间目标';
          const tp = ctx.game.players[id];
          if (tp.hidden || tp.invisible) return '目标正在躲藏/隐身，无法锁定';
        }
        return null;
      },
      revealOnUse: '分身集火',
      execute: (ctx) => {
        const game = ctx.game;
        const ids = (ctx.params.targetIds ?? (ctx.params.targetId ? [ctx.params.targetId] : []))
          .filter((id, i, all) => all.indexOf(id) === i);
        const s = state(game, ctx.actor);
        const total = totalAttack(s);
        const share = round3(total / ids.length);
        const groupId = game.nextGroupId();
        game.log('action', `🪵 ${game.getPlayer(ctx.actor).name} 分身集火：${s.bodies.length} 个分身共 ${fmtNum(total)} 伤，分配给 ${ids.map((id) => game.players[id].name).join('、')}`,
          { pid: ctx.actor, total, targets: ids }, true);
        ids.forEach((id) => {
          game.applyDamage({ target: id, amount: share, source: ctx.actor, dtype: 'physical', tag: 'swarm', isAttack: true, groupId });
        });
        const decayed = decayClones(s);
        if (decayed.length > 0) {
          sync(game, ctx.actor);
          game.log('state', `🪵 分裂体出手后消耗自身：血量上限 -1 → ${bodySummary(s)}`,
            { pid: ctx.actor, bodies: s.bodies.map((b) => ({ hp: b.hp, maxHp: b.maxHp })) }, true);
        }
        return { presentation: { total, targets: ids, bodies: s.bodies.map((b) => ({ hp: b.hp, maxHp: b.maxHp })) } };
      },
    },
  ],
};

/** 供客户端状态读取器与测试复用的纯函数：把分身摘要成一句话 */
export function lugeBodyLabel(bodies: readonly { hp: number; maxHp: number }[] | undefined): string {
  if (!Array.isArray(bodies) || bodies.length === 0) return '';
  return bodies.map((b) => `${fmtNum(b.hp)}/${fmtNum(b.maxHp)}`).join(' · ');
}
