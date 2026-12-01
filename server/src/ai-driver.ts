import type { Game } from '../../shared/src/engine.js';
import { randomThrow } from '../../shared/src/rng.js';
import type { MatchInput } from '../../shared/src/simulation-types.js';
import type { ActionResult, AiDifficulty, PlayerId, PlayerType } from '../../shared/src/types.js';
import { aiBerserkTarget, aiDecideActions, aiThrow } from './ai.js';

export const AI_WATCHDOG_INTERVAL_MS = 5000;

type AiSeat = { playerId: PlayerId; type: PlayerType };

/** 将 AI 意图提交到与真人共用的对局输入通道，并兜底重试被中断的推进。 */
export class AiDriver {
  private watchdog?: ReturnType<typeof setInterval>;
  private lastAttempt = '';
  private attempts = 0;

  run(
    game: Game,
    seats: readonly AiSeat[],
    difficulty: AiDifficulty,
    apply: (input: MatchInput) => ActionResult,
    capture: () => void,
  ): void {
    const seatOf = (id: PlayerId) => seats.find((seat) => seat.playerId === id);
    for (let steps = 0; steps < 800 && !game.isOver(); steps++) {
      const duel = game.duelView();
      if (duel) {
        const seat = seatOf(duel.owner);
        if (seat && seat.type !== 'ai') return;
        // AI 找人判定：挑血量最低的候选（与引擎兜底同口径）
        const targetId = [...duel.candidates].sort((a, b) => game.players[a].hp - game.players[b].hp)[0];
        if (!targetId) return;
        const res = apply({ kind: 'duelTarget', source: 'ai', playerId: duel.owner, targetId });
        capture();
        if (!res.ok) return; // 被其它流程抢先处理：交给看门狗重试，避免空转
        continue;
      }
      if (game.phase === 'trigger') {
        const trigger = game.triggerView();
        if (!trigger) return;
        const seat = seatOf(trigger.actor);
        if (seat && seat.type !== 'ai') return;
        const targetId = aiBerserkTarget(game, trigger.actor, difficulty);
        if (!targetId) return;
        apply({ kind: 'berserk', source: 'ai', playerId: trigger.actor, targetId });
        capture();
        continue;
      }
      if (game.phase === 'act') {
        const playerId = game.currentActor();
        if (!playerId || seatOf(playerId)?.type !== 'ai') return;
        const accepted = aiDecideActions(game, playerId, difficulty)
          .some((action) => apply({ kind: 'action', source: 'ai', playerId, action }).ok);
        if (!accepted) apply({ kind: 'action', source: 'ai', playerId, action: { type: 'skip' } });
        capture();
        continue;
      }

      const waiting = this.waitingThrows(game, seats);
      if (waiting.length === 0) return;
      for (const playerId of waiting) {
        const seat = seatOf(playerId);
        const value = seat ? aiThrow(game, playerId, difficulty) : randomThrow(game.rng);
        apply({ kind: 'throw', source: seat ? 'ai' : 'departure', playerId, value });
        capture();
      }
    }
  }

  private waitingThrows(game: Game, seats: readonly AiSeat[]): PlayerId[] {
    const seatType = (id: PlayerId) => seats.find((seat) => seat.playerId === id)?.type;
    switch (game.phase) {
      case 'rps1':
        return seats.filter((seat) => seat.type === 'ai' && game.players[seat.playerId]?.alive
          && !game.submittedIds.includes(seat.playerId)).map((seat) => seat.playerId);
      case 'rps2':
        return game.currentOrderGroup().filter((id) => seatType(id) === 'ai' && !game.orderSubmittedIds.includes(id));
      case 'judge':
        return (game.skillJudgeView()?.waitingIds ?? []).filter((id) => {
          const type = seatType(id);
          return type === 'ai' || type === undefined;
        });
      default:
        return [];
    }
  }

  startWatchdog(game: Game, getSeats: () => readonly AiSeat[], retry: () => void): void {
    this.stopWatchdog();
    this.watchdog = setInterval(() => {
      try {
        if (game.isOver()) return;
        const seats = getSeats();
        const actor = game.currentActor();
        const trigger = game.triggerView();
        const triggerSeat = trigger && seats.find((seat) => seat.playerId === trigger.actor);
        const aiTurn = actor && seats.some((seat) => seat.playerId === actor && seat.type === 'ai');
        const aiTrigger = trigger && (!triggerSeat || triggerSeat.type === 'ai');
        const duel = game.duelView();
        const duelSeat = duel && seats.find((seat) => seat.playerId === duel.owner);
        const aiDuel = duel && (!duelSeat || duelSeat.type === 'ai');
        const throws = this.waitingThrows(game, seats);
        if (!aiTurn && !aiTrigger && !aiDuel && !throws.length) {
          this.attempts = 0;
          return;
        }
        const signature = [
          game.phase, game.roundNo, game.subRound, game.orderSub, game.skillJudgeView()?.round,
          game.actIndex, actor, trigger?.actor, duel?.owner, throws.join(','),
        ].join('|');
        if (signature !== this.lastAttempt) {
          this.lastAttempt = signature;
          this.attempts = 0;
        }
        if (this.attempts >= 3) return;
        this.attempts++;
        retry();
      } catch (error) {
        console.error('[room] AI 看门狗异常：', error);
      }
    }, AI_WATCHDOG_INTERVAL_MS);
    this.watchdog.unref();
  }

  stopWatchdog(): void {
    clearInterval(this.watchdog);
    this.watchdog = undefined;
    this.lastAttempt = '';
    this.attempts = 0;
  }
}
