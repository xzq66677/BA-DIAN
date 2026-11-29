import type { Group } from 'three';
import type { BattleMapId } from '../../../shared/src/map-config.js';
import type { GameSnapshot } from '../../../shared/src/protocol.js';
import type { MapDefinition, RoomAnchor } from './layout.js';
import type { RoomLabelControls, RoomView } from './room-view.js';

export type MapSceneState = Pick<GameSnapshot, 'roomIds' | 'mapId' | 'mapRevision' | 'mapTopology' | 'mapState' | 'ruins'>;

export interface MapDiagnostics {
  state?: string;
  groups?: number;
  instances?: number;
  [key: string]: unknown;
}

export interface MapScenery {
  root: Group;
  pickRoots?: Group[];
  sync?(state: MapSceneState, layout: MapDefinition): { fogColor: number; fogDistance: number } | void;
  animate?(dt: number, elapsed: number, enabled: boolean): void;
  beforeRender?(elapsed: number, enabled: boolean): void;
  diagnostics?(): MapDiagnostics;
  dispose?(): void;
}

/** A loader can prepare a GLB and derive room anchors from the stable topology IDs. */
export interface BattleMapProvider {
  sky: number;
  ready?: Promise<void>;
  createLayout(state: MapSceneState): MapDefinition;
  createScenery(): MapScenery;
  createRoom(anchor: RoomAnchor, controls: RoomLabelControls): RoomView;
  createConnection?(anchor: RoomAnchor, anchors: readonly RoomAnchor[]): { group: Group; yaw?: number };
  diagnostics?(): MapDiagnostics;
}

type MapProviderLoader = () => Promise<BattleMapProvider>;
const loadRuins = async () => (await import('./ruins-map-provider.js')).createRuinsMapProvider();
const loadTidal = async () => (await import('./tidal-map-provider.js')).tidalMapProvider;

const MAP_PROVIDERS: Partial<Record<BattleMapId, MapProviderLoader>> = {
  classic: loadRuins,
  'floating-ruins': loadRuins,
  'tidal-clocktower': loadTidal,
};

function providerLoader(mapId: BattleMapId | undefined): MapProviderLoader | undefined {
  const id = mapId ?? 'classic';
  return Object.hasOwn(MAP_PROVIDERS, id) ? MAP_PROVIDERS[id] : undefined;
}

export function hasMapProvider(mapId: BattleMapId | undefined): boolean {
  return !!providerLoader(mapId);
}

export function loadMapProvider(mapId: BattleMapId | undefined): Promise<BattleMapProvider> | undefined {
  return providerLoader(mapId)?.();
}
