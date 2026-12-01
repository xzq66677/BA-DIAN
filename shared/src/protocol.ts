import type { AnnounceItem } from './announce.js';
import type { MapConfig } from './map-config.js';
import type { MapSnapshotFields } from './map-state.js';
import type {
  ActionLock, AiDifficulty, DeferredEvent, ExtraActionView, GamePhase, InteractionEvent, JudgeRoundRecord, JudgeStep,
  LogEntry, PlayerState, PlayerStats, PlayerStatus, PublicStatusEffect, ReplaySummary, RevealInfo, SkillJudgeView,
  DuelTargetView,
} from './types.js';

/** Missing version fields identify the legacy wire format. Version 1 is additive. */
export const PROTOCOL_VERSION = 1;
export const REPLAY_FORMAT_VERSION = 1;

export function supportsProtocol(version: unknown): boolean {
  return version === undefined || version === PROTOCOL_VERSION;
}

export function supportsReplayFormat(version: unknown): boolean {
  return version === undefined || version === REPLAY_FORMAT_VERSION;
}

/**
 * 快照玩家：服务端权威状态去掉内部生命周期字段，只保留公开投影。
 * `effects` 用 PublicStatusEffect（不含 appliedRound 等私有字段）。
 */
export type SnapPlayer = Omit<PlayerState, 'effects'> & {
  charName: string;
  /** 公开的持续状态（仅公开字段） */
  effects?: PublicStatusEffect[];
  /** 从封印状态派生的公开行动列表，兼容旧客户端。 */
  actionLocks?: ActionLock[];
  /** @deprecated 旧版通用状态投影；已并入 `effects`，新快照不再下发，仅为旧回放保留 */
  statuses?: PlayerStatus[];
  /**
   * 公开的「连判」进度：该玩家最近至多 3 次已结算的回合判定结果（赢/平/输）。
   * 只来自已经揭示的判定历史，不含任何未结算的出拳或私有状态。
   */
  judgeStreak?: JudgeStep[];
};
export type SnapLog = LogEntry;
export type RoomState = 'lobby' | 'playing' | 'over';
export interface ChatMessage { name: string; text: string; ts: number }

export interface Identity {
  playerId: string;
  name: string;
  token: string;
}

export interface LobbySeat {
  playerId: string;
  name: string;
  charId: string;
  type: 'human' | 'ai' | 'local';
  connected: boolean;
}

export interface LobbyState {
  code: string;
  state: RoomState;
  /** 第几局（1 起，重开累加）：变化即代表新一局，战斗日志需清空重来 */
  gameNo?: number;
  hostSeat: string | null;
  seats: LobbySeat[];
  chat: ChatMessage[];
  config: { submitTimeoutMs: number; turnTimeoutMs: number; map?: MapConfig };
  /** AI 难度（房主可调） */
  aiDifficulty?: AiDifficulty;
  /** 局内小互动（最近若干条，客户端按 id 增量播放动画） */
  interactions?: InteractionEvent[];
  /** 互动计数：给 / 收 */
  interactionCounts?: Record<string, { given: number; got: number }>;
  /** 已完成对局回放摘要 */
  replays?: ReplaySummary[];
}

export interface RoomListEntry {
  code: string;
  state: RoomState;
  seatCount: number;
  humans: number;
  hostName: string;
  updatedAt: number;
}

export interface GameSnapshot extends MapSnapshotFields {
  v?: number;
  seed: number;
  roundNo: number;
  subRound: number;
  phase: GamePhase;
  players: SnapPlayer[];
  roomIds: string[];
  submittedIds: string[];
  pendingCount: number;
  qualified: string[];
  queue: string[];
  actIndex: number;
  currentActor: string | null;
  deferred: DeferredEvent[];
  judgeRecords: JudgeRoundRecord[];
  /** 出拳揭示：全员可见，仅在子轮结算完成后出现 */
  reveal?: RevealInfo | null;
  /** 本回合最近一次排序子轮的揭示（行动阶段用来说明行动顺序来源；无排序则 null） */
  orderReveal?: RevealInfo | null;
  /** 技能内判定（马保国系）：进行中的出拳面板数据；非判定阶段为 null */
  judge?: SkillJudgeView | null;
  /** 找人判定：等待发起者挑选对手（小撸哥复活、不讲武德等）；无则为 null */
  duel?: DuelTargetView | null;
  /** 当前行动者由状态 / 在场角色提供的附加行动（服务端权威，客户端只展示） */
  extraActions?: ExtraActionView[];
  /** 当前行动者被禁用的行动及公开原因。 */
  actionDisabledReasons?: Record<string, string>;
  /** 当前行动者的攻击目标与提交所用的远近模式。 */
  attackTargets?: Record<string, 'melee' | 'ranged'>;
  /** 当前行动者可为目标选择的封印项。 */
  sealCandidates?: Record<string, { action: string; label: string }[]>;
  /** 二次判定（rps2）：当前子轮等待出拳的玩家 / 已提交玩家 / 已确定顺序前缀 / 子轮号 */
  orderGroup?: string[];
  orderSubmittedIds?: string[];
  orderResult?: string[];
  orderSub?: number;
  /** 二次判定用途：行动排序（默认）/ 暴走权排序（多名大屁孩同时暴走）；由触发注册表的 orderPurpose 决定 */
  orderPurpose?: 'act' | 'berserk';
  /**
   * 回合前触发（大屁孩）：当前等待谁指定暴走目标、后面还有哪些持有者。
   * null/缺省表示当前没有待结算的回合前触发。
   */
  /** 回合前触发视图（等待持有者指定目标）；kind/label/icon 来自回合前触发注册表 */
  trigger?: { kind: string; label?: string; icon?: string; actor: string; queue: string[] } | null;
  /** 局内战绩（每人一份） */
  stats?: Record<string, PlayerStats>;
  /** 领域持有者（全场唯一；null 表示当前无领域生效） */
  domainHolder?: string | null;
  winner: string | null;
  aliveCount: number;
}

export interface RoomUpdate {
  v?: number;
  lobby: LobbyState;
  game: GameSnapshot | null;
  newLogs: SnapLog[];
  /**
   * 全局播报增量（与 newLogs 同批、所有座位同一份）。
   * 旧服务端不发送该字段时为 undefined —— 客户端按「无播报」安全降级。
   */
  announces?: AnnounceItem[];
  catchUp?: boolean;
  you: string | null;
}
