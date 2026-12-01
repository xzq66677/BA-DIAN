/**
 * 拔典 · 石头剪刀布判定算法
 *
 * 初次判定（行动资格）：
 *  - 按出拳分组。恰好两组：胜组获得行动资格，败组无资格。
 *  - 全员同拳（平局）或三拳齐全（三人循环）：本回合不分胜负（平局回合，
 *    下一回合重新判定），不得随机决定胜者。
 *  - 领域（如五条悟「无量空处」）：**平局仍然是平局**，领域不改变判定结果；
 *    领域持有者只是获得**平局回合的行动资格**（`tieAct`）。领域全场唯一，
 *    多人先后展开是覆盖关系而不是对冲。
 *
 * 二次判定（行动排序）：
 *  - 仅初次判定胜者参与。
 *  - 输者优先行动，赢者排在输者之后；同输者/同赢者递归判定；
 *    三人循环/同拳重新判定；直至确定完整顺序。
 *  - 不会剥夺行动资格。
 *
 * 判定历史：每个玩家在每个判定子轮获得一条 win/tie/lose 记录（跨回合累积），
 * 供大屁孩等角色使用。二次判定默认由服务端种子代掷（可配置）。
 */

import type { JudgeStep, JudgeRoundRecord, PlayerId, Throw } from './types.js';
import { RNG, randomThrow } from './rng.js';

const BEATS: Record<Throw, Throw> = {
  rock: 'scissors',
  scissors: 'paper',
  paper: 'rock',
};

export function beats(a: Throw, b: Throw): boolean {
  return BEATS[a] === b;
}

/**
 * 领域平局行动：返回该子轮获得「平局行动资格」的领域持有者（或 null）。
 * 注意它**不改变判定结果**——结果仍是平局，只是持有人可以在平局回合行动。
 */
export type DrawActorFn = (playerIds: PlayerId[]) => PlayerId | null;

export interface SubRoundOutcome {
  status: 'cycle' | 'alltie' | 'resolved' | 'tieAct';
  winners: PlayerId[];
  losers: PlayerId[];
}

/**
 * 解析一个判定子轮（单轮出拳）。
 * entrants 顺序即平局时的记录顺序（与提交顺序无关，按玩家列表稳定排序）。
 */
export function resolveSubRound(
  throws: Partial<Record<PlayerId, Throw>>,
  entrants: PlayerId[],
  drawActor?: DrawActorFn,
): SubRoundOutcome {
  const groups = new Map<Throw, PlayerId[]>();
  for (const pid of entrants) {
    const t = throws[pid];
    if (!t) continue;
    if (!groups.has(t)) groups.set(t, []);
    groups.get(t)!.push(pid);
  }

  const distinct = [...groups.keys()];
  const solo = entrants.length === 1;
  /**
   * 领域持有者在平局回合获得行动资格（用户确认 2026-11-24）。
   * 这只决定「谁能动」，**不改变平局这个判定结果**：胜负仍为平局。
   */
  const tieActor = (): PlayerId | null => {
    if (solo || !drawActor) return null;
    return drawActor(entrants);
  };

  if (distinct.length === 3) {
    // 三拳齐全（三人循环）：属于「平局」；有领域时持有人获得平局行动资格
    const tw = tieActor();
    if (tw) return { status: 'tieAct', winners: [tw], losers: [] };
    // 无领域：全员重新判定，不得随机决定胜者
    return { status: 'cycle', winners: [], losers: [] };
  }

  if (distinct.length === 1) {
    // 全员同拳：平局。领域持有者恰好一人时获得平局行动资格。
    if (!solo) {
      const tw = tieActor();
      if (tw) return { status: 'tieAct', winners: [tw], losers: [] };
    }
    return { status: 'alltie', winners: [], losers: [] };
  }

  // 恰好两组：必有明确胜负
  const [a, b] = distinct;
  const ga = groups.get(a)!;
  const gb = groups.get(b)!;
  if (beats(a, b)) {
    return { status: 'resolved', winners: ga, losers: gb };
  }
  return { status: 'resolved', winners: gb, losers: ga };
}

export interface JudgeHistorySink {
  /** 向玩家判定历史追加一步 */
  append(pid: PlayerId, step: JudgeStep, stage: 'rps1' | 'rps2', sub: number): void;
}

/** 为一轮判定记录历史步（全员同记录；平局与「领域平局行动」都记平，不改变结果） */
function recordRound(
  sink: JudgeHistorySink,
  outcome: SubRoundOutcome,
  entrants: PlayerId[],
  stage: 'rps1' | 'rps2',
  sub: number,
): void {
  const draw = outcome.status === 'cycle' || outcome.status === 'alltie' || outcome.status === 'tieAct';
  for (const pid of entrants) {
    if (draw) sink.append(pid, 'tie', stage, sub);
    else if (outcome.winners.includes(pid)) sink.append(pid, 'win', stage, sub);
    else if (outcome.losers.includes(pid)) sink.append(pid, 'lose', stage, sub);
    else sink.append(pid, 'tie', stage, sub);
  }
}

/**
 * 初次判定完整流程（由引擎驱动，逐子轮提交）。
 * 引擎职责：
 *  1. 收集本子轮出拳（隐藏提交）。
 *  2. 调 resolveSubRound。
 *  3. cycle/alltie → 记录 tie，清空出拳，进入下一子轮。
 *  4. tieAct → 全员记录 tie（平局不变），只有领域持有者获得平局回合的行动资格。
 *  5. resolved → 记录 win/lose，胜者获得行动资格。
 */
export function appendHistoryForRound(
  sink: JudgeHistorySink,
  outcome: SubRoundOutcome,
  entrants: PlayerId[],
  stage: 'rps1' | 'rps2',
  sub: number,
): void {
  recordRound(sink, outcome, entrants, stage, sub);
}

/** 玩家提交和服务端代掷共用的分组、平局重试与计数逻辑。 */
export class OrderingSession {
  private pending: PlayerId[][];
  private groupSubRounds = 0;
  readonly order: PlayerId[] = [];
  sub = 0;

  constructor(players: PlayerId[], private readonly limitPerGroup = false) {
    this.pending = [[...players]];
  }

  nextGroup(isAlive: (pid: PlayerId) => boolean = () => true): PlayerId[] | undefined {
    while (this.pending.length > 0) {
      const group = this.pending.shift()!.filter(isAlive);
      if (group.length > 1) return group;
      this.order.push(...group);
    }
  }

  resolve(group: PlayerId[], throws: Partial<Record<PlayerId, Throw>>, drawActor?: DrawActorFn): SubRoundOutcome {
    this.sub++;
    this.groupSubRounds++;
    if ((this.limitPerGroup ? this.groupSubRounds : this.sub) > 10_000) {
      throw new Error('二次判定子轮数超出安全上限');
    }
    const outcome = resolveSubRound(throws, group, drawActor);
    if (outcome.status === 'cycle' || outcome.status === 'alltie') {
      this.pending.unshift(group);
    } else {
      this.groupSubRounds = 0;
      this.pending.unshift(outcome.losers, outcome.winners);
    }
    return outcome;
  }
}

/** 服务端代掷适配器：同步推进分组并收集各子轮的结果。 */
export function resolveActionOrder(
  winners: PlayerId[],
  roll: (pids: PlayerId[]) => Partial<Record<PlayerId, Throw>>,
  drawActor?: DrawActorFn,
  sink?: JudgeHistorySink,
  stage: 'rps1' | 'rps2' = 'rps2',
): { order: PlayerId[]; rounds: JudgeRoundRecord[] } {
  const rounds: JudgeRoundRecord[] = [];
  const session = new OrderingSession(winners, true);
  for (let group = session.nextGroup(); group; group = session.nextGroup()) {
    const throws = roll(group);
    const outcome = session.resolve(group, throws, drawActor);
    const sub = session.sub;
    rounds.push({ stage, sub, throws: { ...throws }, outcome: outcome.status, winners: outcome.winners, losers: outcome.losers });
    if (sink) appendHistoryForRound(sink, outcome, group, stage, sub);
  }
  return { order: session.order, rounds };
}

/** 便捷：为一批玩家按种子代掷出拳 */
export function rollThrows(pids: PlayerId[], rng: RNG): Partial<Record<PlayerId, Throw>> {
  const out: Partial<Record<PlayerId, Throw>> = {};
  for (const pid of pids) out[pid] = randomThrow(rng);
  return out;
}
