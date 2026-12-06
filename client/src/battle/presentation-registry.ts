import type { AnnounceItem } from '../../../shared/src/announce.js';
import type { SfxKind } from '../audio/sfx.js';
import { playActionPresenter } from '../battle3d/action-presenters.js';
import type { BattleScene3D } from '../battle3d/scene.js';
import { actionPresentationDuration, isMajorActionPresentation } from './action-presentation.js';
import { isExplosionDeath } from './death-presentation.js';
import { presentationMoves, type BattleEvent, type BattleEventKind, type PresentationData, type PresentationMove } from './events.js';

export interface FxView { kind: string; key: number; pid?: string; targetId?: string; room?: string; durationMs?: number; presentation?: PresentationData }
export interface DeclView { key: number; targetId: string; amount?: number; room?: string }
export interface HitView {
  key: number;
  amount: number;
  hpBefore?: number;
  hpAfter?: number;
  lethal?: boolean;
  dtype?: string;
  tag?: string;
  segment?: { index: number; total: number };
  sourceId?: string;
}
export interface HealView { key: number; amount?: number; hpBefore?: number; hpAfter?: number }
export interface DeathView { key: number; cause?: string }
export interface ReviveView { key: number; livesLeft: number }
export interface ZoneAlertView { key: number; groupId?: string; room: string; kind: 'aoe' | 'ivan' }
export interface MoveBannerView { key: number; pid: string; from: string; to: string; moves: PresentationMove[] }
export interface IvanThrowView { key: number; pid: string; room: string }
export interface IvanBoomView { key: number; room: string }

interface PlayerEffects {
  fx: FxView;
  decls: DeclView;
  hits: HitView;
  heals: HealView;
  misses: { key: number; sourceId?: string };
  deaths: DeathView;
  revives: ReviveView;
}

interface SceneEffects {
  zoneAlert: ZoneAlertView;
  moveBanner: MoveBannerView;
  ivanThrow: IvanThrowView;
  ivanBoom: IvanBoomView;
  domainDecl: { key: number; pid: string };
}

export type PresentationState = { [K in keyof PlayerEffects]: Record<string, PlayerEffects[K]> }
  & { [K in keyof SceneEffects]: SceneEffects[K] | null }
  & { globalAnnounce: AnnounceItem | null };

export const EMPTY_PRESENTATION: PresentationState = {
  fx: {}, decls: {}, hits: {}, heals: {}, misses: {}, deaths: {}, revives: {}, zoneAlert: null, moveBanner: null,
  ivanThrow: null, ivanBoom: null, domainDecl: null, globalAnnounce: null,
};

type PlayerEffect<K extends keyof PlayerEffects = keyof PlayerEffects> = {
  bucket: K; id: string; view: PlayerEffects[K]; ttlMs: number;
};
type SceneEffect<K extends keyof SceneEffects = keyof SceneEffects> = {
  bucket: K; view: SceneEffects[K]; ttlMs: number;
};
export type PresentationEffect = PlayerEffect | SceneEffect;

function playerEffect<K extends keyof PlayerEffects>(
  bucket: K, id: string, view: PlayerEffects[K], ttlMs: number,
): PlayerEffect<K> {
  return { bucket, id, view, ttlMs };
}

function sceneEffect<K extends keyof SceneEffects>(bucket: K, view: SceneEffects[K], ttlMs: number): SceneEffect<K> {
  return { bucket, view, ttlMs };
}

export function updatePresentation(state: PresentationState, effect: PresentationEffect, clear = false): PresentationState {
  if (!('id' in effect)) return { ...state, [effect.bucket]: clear ? null : effect.view };
  const bucket = { ...state[effect.bucket] };
  if (clear) delete bucket[effect.id];
  else bucket[effect.id] = effect.view;
  return { ...state, [effect.bucket]: bucket };
}

export type MapPlaybackScene = Pick<BattleScene3D,
  'playAction' | 'playAttackDecl' | 'playAreaAlert' | 'playHit' | 'playHeal' | 'playMiss' |
  'playWalk' | 'playEliminate' | 'playRevive' | 'playIvanThrow' | 'playIvanBoom' | 'playTowerHit' |
  'playTowerCollapse' | 'playDomain' | 'playTrigger'>;

interface QueueTiming {
  actionScale: number;
  damageSegmentMs: number;
  damageLethalMs: number;
}

interface EventPresentation {
  queueMs?: number;
  backlogExtraMs?(event: BattleEvent): number;
  queueDuration?(event: BattleEvent, timing: QueueTiming): number | undefined;
  closesCluster?: boolean;
  dropInFast?: boolean;
  keepAsOpener?: boolean;
  major?: true | ((event: BattleEvent) => boolean);
  sound?: { kind: SfxKind | ((event: BattleEvent) => SfxKind); major?: boolean };
  overlays?(event: BattleEvent, durationMs: number): PresentationEffect[];
  fallbackMoves?(event: BattleEvent): PresentationMove[];
  play3D?(scene: MapPlaybackScene, event: BattleEvent, durationMs: number): void;
}

function actionFx(event: BattleEvent, durationMs: number, pid: string, kind: string, ttlMs: number) {
  return playerEffect('fx', pid, {
    key: event.seq, kind: event.fx ?? kind, pid, targetId: event.targetId,
    room: event.room, presentation: event.presentation, durationMs,
  }, ttlMs);
}

/** 每类事件的节奏、叠加层、音效与场景命令。角色专属行动仍通过已有行动插件接入。 */
const PRESENTATIONS: Record<BattleEventKind, EventPresentation> = {
  action: {
    queueMs: 340,
    closesCluster: true,
    major: (event) => isMajorActionPresentation(event.fx),
    queueDuration: (event, { actionScale }) => {
      const duration = actionPresentationDuration(event.fx);
      return duration === undefined ? undefined : Math.round(duration * actionScale);
    },
    overlays: (event, durationMs) => {
      const pid = event.pid ?? event.sourceId;
      const ttlMs = Math.max(1400, actionPresentationDuration(event.fx) ?? 0, durationMs);
      return pid ? [actionFx(event, durationMs, pid, 'skill', ttlMs)] : [];
    },
    play3D: (scene, event, ms) => {
      if (event.pid && event.fx && event.fx !== 'move' && !playActionPresenter(scene, event, ms)) {
        scene.playAction(event.pid, event.fx, event.targetId);
      }
    },
  },
  attackDecl: {
    queueMs: 200,
    dropInFast: true,
    sound: { kind: 'decl' },
    overlays: (event, durationMs) => {
      const pid = event.pid ?? event.sourceId;
      if (!pid) return [];
      const fx = actionFx(event, durationMs, pid, 'attack', 420);
      if (!event.targetId) return [fx];
      return [fx, playerEffect('decls', pid, {
        key: event.seq, targetId: event.targetId, amount: event.amount, room: event.room,
      }, 520)];
    },
    play3D: (scene, event) => {
      if (!event.sourceId || !event.targetId) return;
      if (event.presentation) scene.playAttackDecl(event.sourceId, event.targetId, event.presentation);
      else scene.playAttackDecl(event.sourceId, event.targetId);
    },
  },
  area: {
    queueMs: 380,
    keepAsOpener: true,
    overlays: (event) => {
      const room = event.areaRooms?.[0];
      return room ? [sceneEffect('zoneAlert', { key: event.seq, room, kind: 'aoe' }, 1000)] : [];
    },
    play3D: (scene, event) => { scene.playAreaAlert(event.areaRooms ?? []); },
  },
  damage: {
    queueMs: 640,
    backlogExtraMs: (event) => event.lethal ? 260 : 0,
    major: (event) => !!event.lethal,
    sound: { kind: 'hit', major: true },
    queueDuration: (event, pace) => event.lethal ? pace.damageLethalMs
      : event.segment && event.segment.total > 1 ? pace.damageSegmentMs : undefined,
    overlays: (event) => event.targetId ? [playerEffect('hits', event.targetId, {
      key: event.seq, amount: event.amount ?? 0, hpBefore: event.hpBefore, hpAfter: event.hpAfter,
      lethal: event.lethal, dtype: event.dtype, tag: event.tag, segment: event.segment, sourceId: event.sourceId,
    }, event.lethal ? 1650 : 1250)] : [],
    play3D: (scene, event) => {
      if (event.targetId) scene.playHit(event.targetId, { ...event, amount: event.amount ?? 0 });
    },
  },
  heal: {
    queueMs: 620,
    sound: { kind: 'heal' },
    overlays: (event) => event.targetId ? [playerEffect('heals', event.targetId, {
      key: event.seq, amount: event.amount, hpBefore: event.hpBefore, hpAfter: event.hpAfter,
    }, 1200)] : [],
    play3D: (scene, event) => { if (event.targetId) scene.playHeal(event.targetId, event); },
  },
  miss: {
    queueMs: 340,
    dropInFast: true,
    sound: { kind: 'decl' },
    overlays: (event) => event.targetId ? [playerEffect('misses', event.targetId, {
      key: event.seq, sourceId: event.sourceId,
    }, 900)] : [],
    play3D: (scene, event) => { if (event.targetId) scene.playMiss(event.targetId); },
  },
  move: {
    queueMs: 600,
    sound: { kind: 'move' },
    fallbackMoves: (event) => event.pid && event.fromRoom && event.toRoom
      ? [{ pid: event.pid, fromRoom: event.fromRoom, toRoom: event.toRoom }] : [],
    play3D: (scene, event) => {
      if (event.pid && event.fromRoom && event.toRoom) scene.playWalk(event.pid, event.fromRoom, event.toRoom);
    },
  },
  eliminate: {
    queueMs: 850,
    major: true,
    sound: { kind: (event) => isExplosionDeath(event.cause) ? 'boom' : 'eliminate', major: true },
    overlays: (event) => event.targetId ? [playerEffect('deaths', event.targetId, { key: event.seq, cause: event.cause }, 1400)] : [],
    play3D: (scene, event) => { if (event.targetId) scene.playEliminate(event.targetId, event.cause); },
  },
  revive: {
    queueMs: 820,
    major: true,
    sound: { kind: 'revive', major: true },
    overlays: (event) => event.targetId ? [playerEffect('revives', event.targetId, {
      key: event.seq, livesLeft: event.livesLeft ?? 1,
    }, 1400)] : [],
    play3D: (scene, event) => { if (event.targetId) scene.playRevive(event.targetId, event.livesLeft ?? 1); },
  },
  ivanThrow: {
    queueMs: 1000,
    major: true,
    sound: { kind: 'throw', major: true },
    overlays: (event) => event.room && event.pid
      ? [sceneEffect('ivanThrow', { key: event.seq, room: event.room, pid: event.pid }, 1150)] : [],
    play3D: (scene, event, ms) => {
      if (event.pid && event.room) scene.playIvanThrow(event.pid, event.room, Math.max(0.12, ms * 0.00097));
    },
  },
  ivanBoom: {
    queueMs: 1100,
    major: true,
    keepAsOpener: true,
    sound: { kind: 'boom', major: true },
    overlays: (event) => event.room ? [sceneEffect('ivanBoom', { key: event.seq, room: event.room }, 1250)] : [],
    play3D: (scene, event) => { if (event.room) scene.playIvanBoom(event.room); },
  },
  towerHit: {
    play3D: (scene, event) => {
      if (event.room) scene.playTowerHit(event.room, event.amount ?? 0, event.hpAfter ?? 0);
    },
  },
  towerCollapse: {
    play3D: (scene, event) => { if (event.room) scene.playTowerCollapse(event.room); },
  },
  domain: {
    queueMs: 850,
    major: true,
    sound: { kind: 'decl', major: true },
    overlays: (event) => event.targetId ? [sceneEffect('domainDecl', { key: event.seq, pid: event.targetId }, 1100)] : [],
    play3D: (scene, event) => { if (event.targetId) scene.playDomain(event.targetId); },
  },
  fortune: {
    queueMs: 900,
    major: true,
    play3D: (scene, event) => { if (event.targetId) scene.playTrigger(event.targetId); },
  },
  trigger: { queueMs: 460, dropInFast: true },
};

export function eventPresentation(kind: BattleEventKind): EventPresentation | undefined {
  return Object.hasOwn(PRESENTATIONS, kind) ? PRESENTATIONS[kind] : undefined;
}

export const BASE_PRESENTATION_TIMINGS: Record<string, number> = Object.fromEntries(
  Object.entries(PRESENTATIONS).flatMap(([kind, { queueMs }]) => queueMs === undefined ? [] : [[kind, queueMs]]),
);

export function presentationEffects(event: BattleEvent, durationMs: number): PresentationEffect[] {
  const definition = eventPresentation(event.kind);
  const effects = definition?.overlays?.(event, durationMs) ?? [];
  const supplied = presentationMoves(event.presentation);
  const moves = supplied.length > 0 ? supplied : definition?.fallbackMoves?.(event) ?? [];
  const first = moves[0];
  if (first) effects.push(sceneEffect('moveBanner', {
    key: event.seq, pid: first.pid, from: first.fromRoom, to: first.toRoom, moves,
  }, 1300));
  return effects;
}
