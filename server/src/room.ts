/**
 * 拔典 · 联机房间管理
 * 房间创建/加入/邀请码/房主/座位/AI/开始游戏/断线重连。
 * 所有游戏状态由服务端管理，客户端只负责展示与请求。
 *
 * 除规则引擎外，本层还负责三件「不进入规则」的事：
 *  1. AI 难度分级（休闲 / 普通 / 硬核）：AI 与真人使用同一引擎接口；
 *  2. 局内小互动（丢番茄/鸡蛋/献花）：带冷却的纯娱乐广播；
 *  3. 对局回放：按状态变化录制帧，对局结束归档最近若干局。
 */

import { randomBytes } from 'node:crypto';
import type { ChatMessage, GameSnapshot, LobbyState, RoomListEntry, RoomState } from '../../shared/src/protocol.js';
import type { MatchInput, MatchSetup } from '../../shared/src/simulation-types.js';
import { Game } from '../../shared/src/engine.js';
import { CHARACTERS } from '../../shared/src/characters/index.js';
import { buildAnnouncements, type AnnounceItem } from '../../shared/src/announce.js';
import { MAX_ROOM_SEATS } from '../../shared/src/room-limits.js';
import { parseMapConfig, type MapConfig } from '../../shared/src/map-config.js';
import type {
  PlayerId, ActionRequest, Throw, GamePlayerConfig, RuleConfig, AiDifficulty,
  InteractionEvent, InteractionKind, ReplayRecord, ReplaySummary,
  LogEntry,
} from '../../shared/src/types.js';
import { firstIndexAfter } from './log-cursor.js';
import { ReplayRecorder } from './replay-recorder.js';
import { AI_WATCHDOG_INTERVAL_MS, AiDriver } from './ai-driver.js';
import { TurnTimeouts } from './turn-timeouts.js';

export { firstIndexAfter } from './log-cursor.js';
export { MAX_REPLAYS, MAX_REPLAY_FRAMES } from './replay-recorder.js';
export type { ChatMessage, RoomState } from '../../shared/src/protocol.js';
export { aiDecideAction, aiDecideActions, aiThrow, aiBerserkTarget } from './ai.js';

export interface Seat {
  playerId: PlayerId;
  name: string;
  charId: string;
  type: 'human' | 'ai' | 'local';
  /** 人类玩家的重连令牌（AI 无） */
  token?: string;
  socketId?: string;
  /** 原始主座位标识，断线后仍可找回同一设备上的本地席位。 */
  deviceHostId?: PlayerId;
  connected: boolean;
  lastChatAt?: number;
}

export interface RoomConfig {
  map: MapConfig;
  rules?: Partial<RuleConfig>;
  seed?: number;
  turnTimeoutMs: number;
  submitTimeoutMs: number;
  aiDifficulty?: AiDifficulty;
}

/** 互动冷却（毫秒）：防止刷屏 */
export const INTERACT_COOLDOWN_MS = 2200;

const AI_DIFFICULTIES: AiDifficulty[] = ['easy', 'normal', 'hard', 'expert'];

export class Room {
  code: string;
  hostSeat: PlayerId | null = null;
  seats: Seat[] = [];
  state: RoomState = 'lobby';
  config: RoomConfig;
  game: Game | null = null;
  private snapshotCache?: { game: Game; value: GameSnapshot };
  createdAt = Date.now();
  /**
   * 最近一次「有真人在线」的时刻（全部真人离线的瞬间也记一次）。
   * 服务端据此回收无人房间：超过 IDLE_TTL_MS 仍无真人在线即解散，避免僵尸房常驻内存
   * （每房最多 5 局 × 1500 帧回放 + 整局日志，不会自行释放）。
   */
  lastHumanSeenAt = Date.now();
  private humansOnline = false;
  /** 无真人在线超过该时长即可回收（服务端定时扫描） */
  static readonly IDLE_TTL_MS = 10 * 60 * 1000;
  /** AI 看门狗轮询间隔：流水线各步已隔离异常，这里只做低频兜底 */
  static readonly AI_WATCHDOG_INTERVAL_MS = AI_WATCHDOG_INTERVAL_MS;
  /** 房间聊天记录（等待界面交流用） */
  chat: ChatMessage[] = [];
  /** AI 难度（房主可调，整局统一） */
  aiDifficulty: AiDifficulty = 'normal';
  /** 局内小互动（最近的保留，客户端按 id 增量播放动画） */
  interactions: InteractionEvent[] = [];
  /** 互动计数（给 / 收），用于座位角标与战绩面板 */
  interactionCounts: Record<PlayerId, { given: number; got: number }> = {};
  private readonly ai = new AiDriver();
  private readonly timeouts = new TurnTimeouts((game, input) => {
    if (this.game !== game || this.state !== 'playing') return;
    const result = this.applyMatchInput(input);
    if (result.ok || input.kind === 'actionTimeout') this.afterGameMutation();
  });
  /** 事件回调（由 ServerHost 注入） */
  onBroadcast: (room: Room) => void = () => {};
  onGameOver: (room: Room) => void = () => {};
  private interactSeq = 0;
  private lastInteractAt: Record<PlayerId, number> = {};
  private readonly replay: ReplayRecorder;
  /**
   * 房间内日志序号游标（跨局单调递增）。
   *
   * 引擎的 `logSeq` 是**每局**从 1 开始的；同一房间连打多局时若直接复用，
   * 第二局的 seq 会与第一局撞号，服务端增量与客户端去重都会把新日志当旧日志丢掉
   * （表现为「第二局之后战斗日志不再更新」，bug B-023）。
   * 因此每开一局把上一局的最大 seq 作为新局的起点。
   */
  private logSeqCursor = 0;
  /** 第几局（1 起；重开累加。客户端据此清空上一局日志） */
  private gameNo = 0;
  /**
   * 广播游标：已经通过 room:update 增量下发过的最大日志 seq。
   * 广播是房间级的（所有座位同一份 newLogs），因此游标挂在房间上；
   * 断线重连的补发走 catchUpLogs（按 socket 定向补发最近 N 条），不重置本游标，
   * 避免其它在线客户端重复收到历史日志。
   */
  private broadcastLogSeq = 0;
  /** 单次增量广播最多下发的日志条数（有界历史；快照始终权威，截断只影响日志展示） */
  static readonly MAX_BROADCAST_LOGS = 300;
  /** 断线重连时补发的最近日志条数 */
  static readonly RECONNECT_CATCHUP_LOGS = 300;
  /** 实时日志只供同步与重连使用，历史由回放保存。分批裁剪以避免每次输入搬移数组。 */
  static readonly MAX_LIVE_LOGS = 2400;

  constructor(code: string, config?: Partial<RoomConfig>) {
    this.code = code;
    this.replay = new ReplayRecorder(code);
    this.config = {
      turnTimeoutMs: 45000,
      submitTimeoutMs: 30000,
      ...config,
      map: parseMapConfig(config?.map),
      // 线上对局默认「二次判定 / 技能判定都由玩家亲自出拳」；显式传 serverRoll 时保留（自动化用例）
      rules: { secondJudgeMode: 'player', skillJudgeMode: 'player', ...(config?.rules ?? {}) },
    };
    if (config?.aiDifficulty && AI_DIFFICULTIES.includes(config.aiDifficulty)) {
      this.aiDifficulty = config.aiDifficulty;
    }
  }

  genToken(): string {
    return randomBytes(16).toString('base64url');
  }

  addSeat(name: string, charId: string, type: 'human' | 'ai' | 'local'): Seat {
    const playerId = `P${this.seats.length + 1}-${randomBytes(8).toString('hex')}`;
    const seat: Seat = {
      playerId,
      name,
      charId: CHARACTERS[charId] ? charId : 'default',
      type,
      connected: type === 'ai',
      token: type !== 'ai' ? this.genToken() : undefined,
    };
    this.seats.push(seat);
    if (this.hostSeat === null) this.hostSeat = playerId;
    return seat;
  }

  /**
   * 出入房或重连后刷新在线状态。从最后一名真人离线起计时。
   */
  updateHumanPresence(): void {
    const online = this.seats.some((s) => s.type !== 'ai' && s.connected && !!s.socketId);
    if (this.humansOnline && !online) this.lastHumanSeenAt = Date.now();
    this.humansOnline = online;
  }

  /** 无真人在线是否已超过 IDLE_TTL_MS（服务端房间回收依据） */
  isIdle(now: number = Date.now()): boolean {
    return !this.humansOnline && now - this.lastHumanSeenAt >= Room.IDLE_TTL_MS;
  }

  removeSeat(playerId: PlayerId): void {
    this.seats = this.seats.filter((s) => s.playerId !== playerId);
    if (this.hostSeat === playerId) {
      this.hostSeat = this.seats.find((s) => s.type === 'human')?.playerId ?? null;
    }
    this.updateHumanPresence();
  }

  seatOf(playerId: PlayerId): Seat | undefined {
    return this.seats.find((s) => s.playerId === playerId);
  }

  bindDevice(seat: Seat, socketId: string): Set<string> {
    const host = seat.deviceHostId ?? seat.playerId;
    const previous = new Set<string>();
    for (const member of this.seats) {
      if (member.playerId !== host && member.deviceHostId !== host) continue;
      if (member.socketId && member.socketId !== socketId) previous.add(member.socketId);
      member.socketId = socketId;
      member.connected = true;
    }
    this.updateHumanPresence();
    return previous;
  }

  seatBySocket(socketId: string): Seat[] {
    return this.seats.filter((s) => s.socketId === socketId);
  }

  isHost(playerId: PlayerId): boolean {
    return this.hostSeat === playerId;
  }

  humanSeats(): Seat[] {
    return this.seats.filter((s) => s.type !== 'ai');
  }

  /** 房间是否还有空位（服务端权威上限；socket 处理器在 addSeat 前统一调用） */
  canAddSeat(): boolean {
    return this.seats.length < MAX_ROOM_SEATS;
  }

  /** 设置 AI 难度（房主）。`broadcast=false` 时由调用方统一广播（如 room:addAI 加完座位再发一份） */
  setAiDifficulty(level: string, broadcast = true): { ok: boolean; error?: string } {
    if (!AI_DIFFICULTIES.includes(level as AiDifficulty)) return { ok: false, error: '未知难度' };
    this.aiDifficulty = level as AiDifficulty;
    if (broadcast) this.onBroadcast(this);
    return { ok: true };
  }

  /** 开始游戏：构造引擎（2人以上） */
  start(seed?: number): { ok: boolean; error?: string } {
    if (this.state === 'playing') return { ok: false, error: '游戏已在进行中' };
    if (this.seats.length < 2) return { ok: false, error: '至少需要 2 名玩家' };
    if (this.seats.length > MAX_ROOM_SEATS) return { ok: false, error: `房间最多 ${MAX_ROOM_SEATS} 人` };
    const players: GamePlayerConfig[] = this.seats.map((s) => ({
      id: s.playerId, name: s.name, charId: s.charId, type: s.type,
    }));
    const usedSeed = seed ?? this.config.seed ?? (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
    this.gameNo++;
    const setup: MatchSetup = {
      seed: usedSeed, players, rules: this.config.rules ?? {},
      mapId: this.config.map.id,
      mapConfig: this.config.map,
      // 续接上一局的日志序号，保证同一房间内 seq 单调递增（否则第二局日志会被当成重复丢弃）
      logSeqOffset: this.logSeqCursor,
    };
    this.game = new Game({ ...setup, chars: CHARACTERS });
    this.replay.start(this.game, setup);
    this.state = 'playing';
    this.interactions = [];
    this.interactionCounts = {};
    this.lastInteractAt = {};
    // 捕捉 AI 首次提交前的开局状态，随后与其它输入复用同一条推进链。
    this.replay.captureFrame(this.game);
    const game = this.game;
    if (this.seats.some((seat) => seat.type === 'ai')) {
      this.ai.startWatchdog(game, () => this.seats, () => {
        if (this.game === game && this.state === 'playing') this.afterGameMutation();
      });
    }
    this.afterGameMutation();
    return { ok: true };
  }

  /** 玩家提交出拳（服务端统一入口，隐藏提交；按阶段路由到回合判定 / 二次判定） */
  submitThrow(playerId: PlayerId, t: Throw): { ok: boolean; error?: string } {
    const r = this.applyMatchInput({ kind: 'throw', source: 'player', playerId, value: t });
    if (!r.ok) return r;
    this.timeouts.clearSubmit();
    this.afterGameMutation();
    return r;
  }

  submitAction(playerId: PlayerId, req: ActionRequest): { ok: boolean; error?: string } {
    const r = this.applyMatchInput({ kind: 'action', source: 'player', playerId, action: req });
    if (!r.ok) return r;
    this.timeouts.clearAction();
    this.afterGameMutation();
    return r;
  }

  /** 大屁孩暴走：持有者在「回合最靠前」的触发阶段指定任意一名其他存活玩家 */
  submitBerserk(playerId: PlayerId, targetId: PlayerId): { ok: boolean; error?: string } {
    const r = this.applyMatchInput({ kind: 'berserk', source: 'player', playerId, targetId });
    if (!r.ok) return r;
    this.afterGameMutation();
    return r;
  }

  /** 找人判定：发起者挑选判定对手（小撸哥复活 / 不讲武德等） */
  submitDuelTarget(playerId: PlayerId, targetId: PlayerId): { ok: boolean; error?: string } {
    const r = this.applyMatchInput({ kind: 'duelTarget', source: 'player', playerId, targetId });
    if (!r.ok) return r;
    this.afterGameMutation();
    return r;
  }

  private applyMatchInput(input: MatchInput) {
    this.snapshotCache = undefined;
    return this.replay.apply(input);
  }

  gameSnapshot(refresh = false): GameSnapshot | null {
    if (!this.game) return null;
    if (refresh || this.snapshotCache?.game !== this.game) {
      this.snapshotCache = { game: this.game, value: this.game.snapshot() };
    }
    return this.snapshotCache.value;
  }

  /** 删除座位并移出对局。调用方负责连接解绑与房间解散。 */
  removeParticipants(ids: PlayerId[], reason: 'left' | 'kicked' | 'removed', host?: PlayerId): boolean {
    for (const id of ids) this.removeSeat(id);
    if (this.state !== 'playing' || !this.game || ids.length === 0) return false;
    this.applyMatchInput({ kind: 'remove', ids, reason, host });
    if (this.humanSeats().length > 0) {
      this.timeouts.clearSubmit();
      this.timeouts.clearAction();
      this.afterGameMutation();
      return true;
    }
    return false;
  }

  /** 游戏状态变化后的统一处理：AI 驱动、录像、超时布防、广播 */
  private afterGameMutation(): void {
    if (!this.game) return;
    // 各步「尽力而为」：AI 驱动 / 录帧 / 广播任一步抛错都继续往后走（超时布防、终局收尾、广播）。
    // 否则一次异常就会把对局永久卡在当前阶段，只能靠看门狗低频兜底（单人 vs AI 房间甚至没有超时兜底）。
    this.runSafely('AI 驱动', () => this.kickAI());
    this.syncLogSeqCursor();
    this.replay.captureFrame(this.game);
    const logs = this.game.logs;
    if (logs.length > Room.MAX_LIVE_LOGS) {
      logs.splice(0, logs.length - Room.MAX_LIVE_LOGS + Room.RECONNECT_CATCHUP_LOGS);
      this.replay.markLogsPruned(logs[0].seq);
    }
    if (this.game.isOver()) {
      this.state = 'over';
      this.disarmAll();
      const game = this.game;
      this.runSafely('收尾录像', () => this.replay.finish(game));
      this.runSafely('广播', () => this.onBroadcast(this));
      this.runSafely('终局通知', () => this.onGameOver(this));
      return;
    }
    const multiplayer = this.seats.filter((seat) => seat.type === 'human').length >= 2;
    this.timeouts.schedule(this.game, multiplayer, this.config);
    this.runSafely('广播', () => this.onBroadcast(this));
  }

  /** 执行流水线中的一步：异常只记日志、不冒泡 */
  private runSafely(step: string, fn: () => void): void {
    try {
      fn();
    } catch (e) {
      console.error(`[room ${this.code}] ${step}异常（已跳过，对局继续）：`, e);
    }
  }

  /** 把游标推到本局当前最大日志序号（只增不减），供下一局续接 */
  private syncLogSeqCursor(): void {
    const logs = this.game?.logs;
    if (!logs || logs.length === 0) return;
    const last = logs[logs.length - 1].seq;
    if (last > this.logSeqCursor) this.logSeqCursor = last;
  }

  /**
   * 取走待广播的增量日志（seq 大于上次广播游标的部分，最多 MAX_BROADCAST_LOGS 条），
   * 并推进广播游标。每场广播只调用一次，所有座位共用同一份增量。
   */
  takeNewLogs(): LogEntry[] {
    const logs = this.game?.logs ?? [];
    if (logs.length === 0) return [];
    const start = Math.max(firstIndexAfter(logs, this.broadcastLogSeq), logs.length - Room.MAX_BROADCAST_LOGS);
    this.broadcastLogSeq = Math.max(this.broadcastLogSeq, logs[logs.length - 1].seq);
    return logs.slice(start);
  }

  /**
   * 断线重连补发：最近 N 条日志（不推进广播游标，仅对该 socket 定向下发）。
   * 客户端按 seq 去重，快照始终权威，日志只作展示与演出素材。
   */
  catchUpLogs(limit: number = Room.RECONNECT_CATCHUP_LOGS): LogEntry[] {
    const logs = this.game?.logs ?? [];
    return logs.slice(-limit);
  }

  /** 当前局玩家名映射（pid → 显示名）；无对局时回退到座位名 */
  playerNames(): Record<string, string> {
    const names: Record<string, string> = {};
    for (const s of this.seats) names[s.playerId] = s.name;
    const g = this.game;
    if (g) for (const pid of Object.keys(g.players)) names[pid] = g.players[pid].name;
    return names;
  }

  /**
   * 把一批增量日志转成**全局播报**（服务端权威）。
   *
   * 关键点：同一房间所有座位收到的是这一次调用的同一份结果——
   * 内容、顺序、`ts` 完全一致，因此「所有人看到同一句播报、同一个时间」。
   * 规则表可在 shared/src/announce.ts 扩展，服务端无需改动。
   */
  toAnnouncements(logs: readonly LogEntry[]): AnnounceItem[] {
    if (logs.length === 0) return [];
    return buildAnnouncements(logs, { names: this.playerNames(), now: Date.now() });
  }

  /** 断线重连补发：最近 N 条播报（与 catchUpLogs 同窗口，定向发送） */
  catchUpAnnouncements(limit: number = Room.RECONNECT_CATCHUP_LOGS): AnnounceItem[] {
    return this.toAnnouncements(this.catchUpLogs(limit));
  }

  /** 房间编排调用统一 AI 推进，输入照常进入回放。 */
  kickAI(): void {
    const game = this.game;
    if (!game) return;
    this.ai.run(game, this.seats, this.aiDifficulty, (input) => this.applyMatchInput(input),
      () => this.replay.captureFrame(game));
  }

  private disarmAll(): void {
    this.timeouts.clear();
    this.ai.stopWatchdog();
  }

  /**
   * 重置房间（重开游戏）。
   * @param autoStart true 时立即以原座位开局。否则回到同一房间等待选角和开局。
   */
  restart(opts?: { autoStart?: boolean }): { ok: boolean; error?: string } {
    if (this.state === 'lobby') return { ok: false, error: '房间尚未开始过' };
    // 丢弃本局前先把日志游标推到本局最大 seq，下一局续接，避免 seq 回退撞号
    this.syncLogSeqCursor();
    this.broadcastLogSeq = this.logSeqCursor;
    this.state = 'lobby';
    this.game = null;
    this.snapshotCache = undefined;
    this.replay.reset();
    this.interactions = [];
    this.interactionCounts = {};
    this.disarmAll();
    if (opts?.autoStart) {
      const started = this.start();
      if (!started.ok) this.onBroadcast(this);
      return started;
    }
    this.onBroadcast(this);
    return { ok: true };
  }

  dispose(): void {
    this.disarmAll();
  }

// ═══════════════ 局内小互动（丢番茄等，纯娱乐） ═══════════════

  /**
   * 丢番茄 / 鸡蛋 / 献花。不消耗行动、不影响任何规则判定，
   * 只受「每人 2.2 秒一次」与目标存活约束。
   */
  interact(from: PlayerId, to: PlayerId, kind: InteractionKind): { ok: boolean; error?: string } {
    if (!this.game) return { ok: false, error: '对局未开始' };
    if (this.game.isOver()) return { ok: false, error: '对局已结束' };
    const seat = this.seatOf(from);
    if (!seat) return { ok: false, error: '座位不存在' };
    if (from === to) return { ok: false, error: '不能对自己出手' };
    const target = this.game.players[to];
    if (!target) return { ok: false, error: '目标不存在' };
    if (!target.alive) return { ok: false, error: '目标已被淘汰，手下留情' };
    const k = kind === 'egg' || kind === 'flower' ? kind : 'tomato';
    const now = Date.now();
    if (now - (this.lastInteractAt[from] ?? 0) < INTERACT_COOLDOWN_MS) {
      return { ok: false, error: '手速太快了，歇一会儿再扔' };
    }
    this.lastInteractAt[from] = now;
    this.interactions.push({ id: ++this.interactSeq, from, fromName: seat.name, to, kind: k, ts: now });
    if (this.interactions.length > 40) this.interactions = this.interactions.slice(-40);
    const g1 = (this.interactionCounts[from] ??= { given: 0, got: 0 });
    g1.given++;
    const g2 = (this.interactionCounts[to] ??= { given: 0, got: 0 });
    g2.got++;
    this.onBroadcast(this);
    return { ok: true };
  }

  currentReplay(): ReplayRecord | null { return this.replay.currentReplay(); }

  replayList(): ReplaySummary[] { return this.replay.replayList(); }

  replayGet(id: string): ReplayRecord | null { return this.replay.replayGet(id); }

  get replays(): ReplayRecord[] { return this.replay.replays; }

  /** 大厅快照（不含令牌） */
  lobbySnapshot(): LobbyState {
    return {
      code: this.code,
      state: this.state,
      /** 第几局（重开累加）：客户端据此清空上一局战斗日志 */
      gameNo: this.gameNo,
      hostSeat: this.hostSeat,
      seats: this.seats.map((s) => ({
        playerId: s.playerId, name: s.name, charId: s.charId, type: s.type,
        connected: s.connected,
      })),
      chat: this.chat.slice(-50),
      config: { submitTimeoutMs: this.config.submitTimeoutMs, turnTimeoutMs: this.config.turnTimeoutMs, map: this.config.map },
      aiDifficulty: this.aiDifficulty,
      interactions: this.interactions.slice(-30),
      interactionCounts: this.interactionCounts,
      replays: this.replayList(),
    };
  }

  /** 大厅房间列表条目（公开信息） */
  listEntry(): RoomListEntry {
    const host = this.seats.find((s) => s.playerId === this.hostSeat);
    return {
      code: this.code,
      state: this.state,
      seatCount: this.seats.length,
      humans: this.seats.filter((s) => s.type !== 'ai').length,
      hostName: host?.name || '?',
      updatedAt: Date.now(),
    };
  }

  addChat(name: string, text: string): ChatMessage {
    const message = { name, text: text.slice(0, 200), ts: Date.now() };
    this.chat.push(message);
    if (this.chat.length > 50) this.chat = this.chat.slice(-50);
    return message;
  }
}
