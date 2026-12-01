import type { Game } from '../../shared/src/engine.js';
import { REPLAY_FORMAT_VERSION } from '../../shared/src/protocol.js';
import { MatchRecorder } from '../../shared/src/simulation.js';
import type { MatchInput, MatchSetup } from '../../shared/src/simulation-types.js';
import type { ReplayFrame, ReplayPlayer, ReplayRecord, ReplaySummary } from '../../shared/src/types.js';
import { firstIndexAfter } from './log-cursor.js';

export const MAX_REPLAYS = 5;
export const MAX_REPLAY_FRAMES = 1500;

/** 保存当前局输入与动画帧，并归档最近完成的回放。 */
export class ReplayRecorder {
  replays: ReplayRecord[] = [];
  private replaySeq = 0;
  private recording: ReplayRecord | null = null;
  private matchRecorder: MatchRecorder | null = null;
  private lastFrameSig = '';
  private lastFrameLogSeq = 0;

  constructor(private readonly roomCode: string) {}

  apply(input: MatchInput) {
    return this.matchRecorder?.apply(input) ?? { ok: false, error: '游戏未开始' };
  }

  reset(): void {
    this.matchRecorder = null;
    this.recording = null;
    this.lastFrameSig = '';
    this.lastFrameLogSeq = 0;
  }

  markLogsPruned(firstRetainedSeq: number): void {
    if (this.recording && this.lastFrameLogSeq < firstRetainedSeq - 1) this.recording.truncated = true;
  }

  start(game: Game, setup: MatchSetup): void {
    this.reset();
    this.matchRecorder = new MatchRecorder(game, setup);
    this.recording = {
      v: REPLAY_FORMAT_VERSION,
      id: `RP${Date.now().toString(36)}-${++this.replaySeq}`,
      ts: Date.now(),
      seed: game.seed,
      winner: null,
      winnerName: null,
      rounds: 1,
      frameCount: 0,
      players: game.playerIds.map((pid) => ({
        id: pid,
        name: game.players[pid].name,
        charId: game.players[pid].charId,
        charName: game.charName(pid),
      })),
      frames: [],
    };
  }

  /** 未结束的对局也能看（回放进行中） */
  currentReplay(): ReplayRecord | null {
    return this.recording;
  }

  /** 录制一帧（状态无变化则跳过，避免重复帧）。录像只是附带功能：失败只记日志，绝不打断对局流水线。 */
  captureFrame(game: Game): void {
    try {
      this.recordFrame(game);
    } catch (e) {
      console.error(`[room ${this.roomCode}] 录帧异常（已跳过，对局继续）：`, e);
    }
  }

  private recordFrame(g: Game): void {
    const rec = this.recording;
    if (!rec) return;
    const atCapacity = rec.frames.length >= MAX_REPLAY_FRAMES;
    if (atCapacity) {
      rec.truncated = true;
      if (!g.isOver()) return;
    }
    const players: ReplayPlayer[] = g.playerIds.map((pid) => {
      const p = g.players[pid];
      return {
        id: p.id, name: p.name, charId: p.charId, charName: g.charName(pid),
        hp: p.hp, maxHp: p.maxHp, room: p.room, alive: p.alive,
        hidden: p.hidden, invisible: p.invisible, type: p.type,
        stats: { ...g.stats[pid] },
      };
    });
    const reveal = g.revealInfo();
    const submitted = g.submittedIds.filter((pid) => g.players[pid]?.alive);
    const winner = g.winner ?? null;
    const map = g.mapSnapshot();
    const logSeq = g.logs.at(-1)?.seq ?? this.lastFrameLogSeq;
    const sig = [
      g.roundNo, g.subRound, g.phase, g.currentActor() ?? '-', g.actIndex, winner ?? '-',
      logSeq,
      submitted.length, reveal ? `${reveal.sub}/${reveal.outcome}` : '-',
      players.map((p) => `${p.id}:${p.hp}:${p.room}:${p.alive ? 1 : 0}:${p.hidden ? 1 : 0}:${p.invisible ? 1 : 0}`).join(','),
      JSON.stringify(map),
    ].join('|');
    if (sig === this.lastFrameSig) return;
    // 按游标二分定位增量起点（seq 单调递增），避免每次录帧全量扫描整局日志
    const logs = g.logs.slice(firstIndexAfter(g.logs, this.lastFrameLogSeq)).map((l) => ({
      seq: l.seq, type: l.type, text: l.text, important: l.important,
      ...(l.data ? { data: structuredClone(l.data) } : {}),
    }));
    const frame: ReplayFrame = {
      i: atCapacity ? rec.frames.length - 1 : rec.frames.length,
      roundNo: g.roundNo,
      phase: g.phase,
      subRound: g.subRound,
      players,
      roomIds: [...g.roomIds],
      ...map,
      reveal,
      currentActor: g.currentActor(),
      queue: [...g.queue],
      actIndex: g.actIndex,
      aliveCount: g.aliveIds().length,
      winner,
      logs,
    };
    if (atCapacity) rec.frames[frame.i] = frame;
    else rec.frames.push(frame);
    this.lastFrameSig = sig;
    this.lastFrameLogSeq = logSeq;
    rec.rounds = g.roundNo;
    rec.winner = winner;
    rec.frameCount = rec.frames.length;
  }

  finish(game: Game): void {
    const rec = this.recording;
    if (!rec) return;
    this.captureFrame(game);
    rec.rounds = game.roundNo;
    rec.frameCount = rec.frames.length;
    rec.winner = game.winner ?? null;
    rec.simulation = this.matchRecorder?.transcript;
    this.matchRecorder = null;
    const w = rec.winner;
    rec.winnerName = w ? (rec.players.find((p) => p.id === w)?.name ?? null) : null;
    this.replays.unshift(rec);
    if (this.replays.length > MAX_REPLAYS) this.replays = this.replays.slice(0, MAX_REPLAYS);
    this.recording = null;
  }

  replayList(): ReplaySummary[] {
    const list: ReplaySummary[] = this.replays.map((r) => ({
      id: r.id, ts: r.ts, seed: r.seed, winner: r.winner, winnerName: r.winnerName,
      rounds: r.rounds, frameCount: r.frameCount, players: r.players,
    }));
    return list;
  }

  replayGet(id: string): ReplayRecord | null {
    const done = this.replays.find((r) => r.id === id);
    if (done) return done;
    if (this.recording && this.recording.id === id) return this.recording;
    return null;
  }
}
