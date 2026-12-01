import { presentationMoves, type BattleEvent } from '../battle/events.js';
import type { SnapLite } from './scene.js';
import { eventPresentation, type MapPlaybackScene } from '../battle/presentation-registry.js';

export type { MapPlaybackScene } from '../battle/presentation-registry.js';

type Deferred = NonNullable<SnapLite['deferred']>[number];

/**
 * Display-only projection. Future move, HP and elimination beats can hold only the
 * fields they explain. Anything without a pending event converges to the snapshot.
 */
export function projectMapSnapshot(
  authority: SnapLite,
  remaining: readonly BattleEvent[],
  previous: SnapLite | null,
  event?: BattleEvent,
  revealFinale = false,
): SnapLite {
  const rooms = new Map<string, string>();
  const structures = new Map<string, boolean>();
  const hp = new Map<string, number>();
  const lives = new Map<string, boolean>();
  const unplayedThrows: BattleEvent[] = [];
  const unplayedBlasts = new Map<string, number>();
  for (const next of remaining) {
    if (next.kind === 'move' && next.pid && next.fromRoom && !rooms.has(next.pid)) rooms.set(next.pid, next.fromRoom);
    const origin = next.kind === 'attackDecl' && next.presentation?.mounted === true && next.presentation.fromRoom;
    if (next.sourceId && typeof origin === 'string' && !rooms.has(next.sourceId)) rooms.set(next.sourceId, origin);
    for (const move of presentationMoves(next.presentation)) {
      if (!rooms.has(move.pid)) rooms.set(move.pid, move.fromRoom);
      if (move.tower && !structures.has(move.pid)) structures.set(move.pid, move.tower === 'exit');
    }
    if (next.targetId && !hp.has(next.targetId)) {
      if (next.hpBefore !== undefined) hp.set(next.targetId, next.hpBefore);
      if (next.kind === 'revive') hp.set(next.targetId, 0);
    }
    if (next.kind === 'eliminate' && next.targetId) lives.set(next.targetId, true);
    if (next.kind === 'ivanThrow') unplayedThrows.push(next);
    if (next.kind === 'ivanBoom' && next.room) {
      unplayedBlasts.set(next.room, (unplayedBlasts.get(next.room) ?? 0) + 1);
    }
  }

  // Directed at the known room and round in the log. No membership lookup is used.
  const deferred = new Map((authority.deferred ?? []).map(d => [d.id, d]));
  for (const pending of unplayedThrows) {
    const match = Array.from(deferred.values()).reverse().find(d => d.kind === 'ivan'
      && d.room === pending.room && (pending.explodeRound === undefined || pending.explodeRound === d.explodeRound));
    if (match) deferred.delete(match.id);
  }
  let consumedBlast = false;
  for (const entry of previous?.deferred ?? []) {
    if (entry.kind !== 'ivan' || deferred.has(entry.id)) continue;
    if (!consumedBlast && event?.kind === 'ivanBoom' && event.room === entry.room) {
      consumedBlast = true;
      continue;
    }
    const inFlight = unplayedBlasts.get(entry.room) ?? 0;
    if (inFlight > 0) {
      deferred.set(entry.id, entry);
      unplayedBlasts.set(entry.room, inFlight - 1);
    }
  }
  if (event?.kind === 'ivanThrow' && event.room && event.explodeRound !== undefined && unplayedBlasts.has(event.room)
      && !Array.from(deferred.values()).some(d => d.room === event.room && d.explodeRound === event.explodeRound)) {
    const marker: Deferred = { id: `presentation-${event.seq}`, kind: 'ivan', room: event.room, explodeRound: event.explodeRound };
    deferred.set(marker.id, marker);
  }

  const actionMoves = new Map(presentationMoves(event?.presentation).map(move => [move.pid, move]));
  return {
    ...authority,
    phase: authority.phase === 'over' && !revealFinale ? 'roundEnd' : authority.phase,
    winner: revealFinale ? authority.winner : null,
    deferred: Array.from(deferred.values()),
    players: authority.players.map(p => {
      const chargeRoom = event?.kind === 'attackDecl' && event.sourceId === p.id &&
        event.presentation?.mounted === true && event.presentation.toRoom;
      const move = actionMoves.get(p.id);
      const inTower = move?.tower ? move.tower === 'enter' : structures.get(p.id);
      const shownRoom = event?.kind === 'move' && event.pid === p.id ? event.toRoom
        : typeof chargeRoom === 'string' ? chargeRoom : move?.toRoom ?? rooms.get(p.id);
      const after = event?.targetId === p.id ? event.hpAfter : undefined;
      const eliminated = event?.kind === 'eliminate' && event.targetId === p.id;
      return {
        ...p,
        char: inTower === undefined ? p.char : { ...p.char, inTower },
        room: shownRoom && authority.roomIds.includes(shownRoom) ? shownRoom : p.room,
        hp: eliminated ? 0 : after ?? hp.get(p.id) ?? p.hp,
        alive: eliminated ? false : lives.get(p.id) ?? p.alive,
      };
    }),
  };
}

export function playMapEvent(scene: MapPlaybackScene, event: BattleEvent, durationMs: number): void {
  eventPresentation(event.kind)?.play3D?.(scene, event, durationMs);
}
