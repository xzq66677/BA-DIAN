import type { Game } from '../../shared/src/engine.js';
import type { MatchInput } from '../../shared/src/simulation-types.js';

type TimeoutInput = Extract<MatchInput, { kind: 'throwTimeout' | 'actionTimeout' }>;

/** 只有两名或更多真人使用不同座位参与时，才为当前阶段布防。 */
export class TurnTimeouts {
  private submitTimer?: ReturnType<typeof setTimeout>;
  private actionTimer?: ReturnType<typeof setTimeout>;

  constructor(private readonly onTimeout: (game: Game, input: TimeoutInput) => void) {}

  schedule(
    game: Game,
    hasWaitingHumans: boolean,
    { submitTimeoutMs, turnTimeoutMs }: { submitTimeoutMs: number; turnTimeoutMs: number },
  ): void {
    this.clear();
    if (!hasWaitingHumans) return;
    const phase = game.phase;
    if (phase === 'act' && turnTimeoutMs > 0) {
      this.actionTimer = setTimeout(() => {
        this.actionTimer = undefined;
        if (game.phase !== phase) return;
        const playerId = game.currentActor();
        if (playerId) this.onTimeout(game, { kind: 'actionTimeout', playerId });
      }, turnTimeoutMs);
    } else if ((phase === 'rps1' || phase === 'rps2' || phase === 'judge') && submitTimeoutMs > 0) {
      this.submitTimer = setTimeout(() => {
        this.submitTimer = undefined;
        if (game.phase === phase) this.onTimeout(game, { kind: 'throwTimeout' });
      }, submitTimeoutMs);
    }
  }

  clearSubmit(): void {
    clearTimeout(this.submitTimer);
    this.submitTimer = undefined;
  }

  clearAction(): void {
    clearTimeout(this.actionTimer);
    this.actionTimer = undefined;
  }

  clear(): void {
    this.clearSubmit();
    this.clearAction();
  }
}
