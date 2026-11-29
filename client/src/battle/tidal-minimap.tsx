import { useState } from 'react';
import type { MapBridge, MapTopology, TidalMapState } from '../../../shared/src/map-state.js';

/**
 * 潮汐钟楼对局小地图：用一张 SVG 图呈现拓扑与全部公开地图状态，
 * 并叠加「下回合预告」虚线层。供对局面板（2D/3D 共用）与回放页复用。
 */

export type MiniPlayer = { id: string; name: string; room?: string; alive?: boolean };

const VIEW = 220;
const CENTER = VIEW / 2;
const RING = 78;
const LIGHTHOUSE = 'lighthouse';

interface Point { x: number; y: number }

/** 灯塔居中、码头按拓扑顺序沿环均分——与 createTidalTopology 的环形相邻顺序一致。 */
function ringLayout(topology: MapTopology): Map<string, Point> {
  const points = new Map<string, Point>();
  points.set(LIGHTHOUSE, { x: CENTER, y: CENTER });
  const docks = topology.zones.filter(zone => zone.id !== LIGHTHOUSE);
  docks.forEach((zone, index) => {
    const angle = -Math.PI / 2 + (index / Math.max(1, docks.length)) * Math.PI * 2;
    points.set(zone.id, { x: CENTER + Math.cos(angle) * RING, y: CENTER + Math.sin(angle) * RING });
  });
  return points;
}

const COMPASS: Record<string, string> = {
  n: '北', ne: '东北', se: '东南', s: '南', sw: '西南', nw: '西北',
};

function dockLabel(id: string): string {
  const key = id.replace(/^dock-/, '');
  return COMPASS[key] ?? `码头 ${key}`;
}

function zoneLabel(topology: MapTopology, id: string): string {
  return topology.zones.find(zone => zone.id === id)?.label ?? id;
}

/** 环形排布的同房间多名玩家：绕区域中心均匀分布，避免重叠。 */
function playerOffset(index: number, total: number, node: Point, radius = 13): Point {
  if (total <= 1) return { x: node.x, y: node.y - radius };
  const angle = -Math.PI / 2 + (index / total) * Math.PI * 2;
  return { x: node.x + Math.cos(angle) * radius, y: node.y + Math.sin(angle) * radius };
}

export function TidalMiniMap({
  mapState, mapTopology, players, myId,
}: {
  mapState: TidalMapState;
  mapTopology: MapTopology;
  players: readonly MiniPlayer[];
  myId?: string;
}) {
  const points = ringLayout(mapTopology);
  const { bridges, steam, core, supply, dangerRooms, forecast } = mapState;
  const statusOf = (id: string) => bridges.find(bridge => bridge.id === id);
  const node = (room: string | null | undefined) => (room ? points.get(room) : undefined);
  const byId = (id: string | null | undefined) => mapTopology.bridges.find(bridge => bridge.id === id);
  const line = (bridge: MapBridge | undefined) => {
    if (!bridge) return undefined;
    const from = points.get(bridge.from);
    const to = points.get(bridge.to);
    return from && to ? { from, to } : undefined;
  };
  const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  const alive = players.filter(player => player.alive !== false);
  const dots = alive.map(player => {
    const point = points.get(player.room ?? '');
    if (!point) return null;
    const same = alive.filter(other => other.room === player.room);
    return { player, ...playerOffset(same.indexOf(player), same.length, point) };
  }).filter(Boolean) as { player: MiniPlayer; x: number; y: number }[];

  const forecastSupply = forecast.supply ? node(forecast.supply.room) : undefined;
  const forecastCore = node(forecast.coreRoom);
  const supplyPoint = supply?.available ? node(supply.room) : undefined;
  const closeLine = line(byId(forecast.closeBridge));
  const openLine = line(byId(forecast.openDiagonal));
  const surgeNext = line(byId(forecast.surgeBridge));

  return (
    <svg
      className="tm-map"
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      role="img"
      aria-label={`潮汐钟楼小地图：${mapTopology.zones.length} 个区域、${bridges.length} 座桥${dangerRooms.length ? `，${dangerRooms.length} 个危险区` : ''}`}
    >
      {/* 桥：当前状态 */}
      {mapTopology.bridges.map(bridge => {
        const span = line(bridge);
        if (!span) return null;
        const status = statusOf(bridge.id);
        const classes = ['tm-bridge'];
        if (bridge.kind === 'diagonal') classes.push('tm-diagonal');
        if (status && !status.open) classes.push('is-closed');
        else if (status?.surge) classes.push('is-surge');
        else if (status?.repaired) classes.push('is-repaired');
        return (
          <line
            key={bridge.id} className={classes.join(' ')}
            x1={span.from.x} y1={span.from.y} x2={span.to.x} y2={span.to.y}
          >
            <title>{`${zoneLabel(mapTopology, bridge.from)}—${zoneLabel(mapTopology, bridge.to)} · ${status && !status.open ? '封闭' : status?.surge ? '涌浪桥（跨桥攻击 +0.5）' : status?.repaired ? '已加固' : '开放'}`}</title>
          </line>
        );
      })}

      {/* 预告层：虚线叠加 */}
      {closeLine && (
        <g data-fx="close" className={forecast.reinforced ? 'tm-fx-guard' : 'tm-fx-close'}>
          <line x1={closeLine.from.x} y1={closeLine.from.y} x2={closeLine.to.x} y2={closeLine.to.y} />
          {!forecast.reinforced && (() => {
            const mid = midpoint(closeLine.from, closeLine.to);
            return (
              <g transform={`translate(${mid.x} ${mid.y})`} className="tm-fx-x" aria-label={`预告：关闭${zoneLabel(mapTopology, forecast.closeBridge!)}`}>
                <line x1={-4} y1={-4} x2={4} y2={4} />
                <line x1={-4} y1={4} x2={4} y2={-4} />
              </g>
            );
          })()}
          <title>{`第 ${forecast.round} 回合预告：${forecast.reinforced ? '加固' : '封闭'} ${zoneLabel(mapTopology, forecast.closeBridge!)}`}</title>
        </g>
      )}
      {openLine && (
        <g data-fx="open" className="tm-fx-open">
          <line x1={openLine.from.x} y1={openLine.from.y} x2={openLine.to.x} y2={openLine.to.y} />
          <title>{`第 ${forecast.round} 回合预告：斜桥开启 ${zoneLabel(mapTopology, forecast.openDiagonal!)}`}</title>
        </g>
      )}
      {surgeNext && (
        <g data-fx="surge" className="tm-fx-surge">
          <line x1={surgeNext.from.x} y1={surgeNext.from.y} x2={surgeNext.to.x} y2={surgeNext.to.y} />
          <title>{`第 ${forecast.round} 回合预告：涌浪桥 ${zoneLabel(mapTopology, forecast.surgeBridge!)}`}</title>
        </g>
      )}
      {node(forecast.steamRoom) && (
        <circle data-fx="steam" className="tm-fx-room tm-fx-steam" cx={node(forecast.steamRoom)!.x} cy={node(forecast.steamRoom)!.y} r={17}>
          <title>{`第 ${forecast.round} 回合预告：${zoneLabel(mapTopology, forecast.steamRoom!)}回合末喷汽`}</title>
        </circle>
      )}
      {node(forecast.newDangerRoom) && (
        <circle data-fx="danger" className="tm-fx-room tm-fx-danger" cx={node(forecast.newDangerRoom)!.x} cy={node(forecast.newDangerRoom)!.y} r={17}>
          <title>{`第 ${forecast.round} 回合预告：${zoneLabel(mapTopology, forecast.newDangerRoom!)}新增为危险区`}</title>
        </circle>
      )}
      {forecastCore && (
        <g data-fx="core">
          {core && node(core.room) && forecast.coreRoom !== core.room && (() => {
            const from = node(core.room)!;
            return (
              <line className="tm-fx-arrow" x1={from.x} y1={from.y} x2={forecastCore.x} y2={forecastCore.y}>
                <title>{`核心将移至 ${zoneLabel(mapTopology, forecast.coreRoom!)}`}</title>
              </line>
            );
          })()}
          <rect className="tm-fx-core" x={forecastCore.x - 5} y={forecastCore.y - 5} width={10} height={10} transform={`rotate(45 ${forecastCore.x} ${forecastCore.y})`} />
          <title>{`第 ${forecast.round} 回合预告：核心移至${zoneLabel(mapTopology, forecast.coreRoom!)}`}</title>
        </g>
      )}
      {forecastSupply && (
        <g data-fx="supply">
          {supplyPoint && forecast.supply!.room !== supply?.room && (() => {
            const drift = forecast.supply!.room;
            return (
              <line className="tm-fx-arrow" x1={supplyPoint.x} y1={supplyPoint.y} x2={forecastSupply.x} y2={forecastSupply.y}>
                <title>{`补给将漂至 ${zoneLabel(mapTopology, drift)}`}</title>
              </line>
            );
          })()}
          <circle className="tm-fx-room tm-fx-supply" cx={forecastSupply.x} cy={forecastSupply.y} r={15} />
          <title>{`第 ${forecast.round} 回合预告：补给漂至${zoneLabel(mapTopology, forecast.supply!.room)}`}</title>
        </g>
      )}

      {/* 区域状态 */}
      {mapTopology.zones.map(zone => {
        const point = points.get(zone.id);
        if (!point) return null;
        const isLighthouse = zone.id === LIGHTHOUSE;
        const danger = dangerRooms.includes(zone.id);
        const steamHere = steam?.room === zone.id;
        const classes = ['tm-zone'];
        if (isLighthouse) classes.push('tm-lighthouse');
        if (danger) classes.push('is-danger');
        if (steamHere && !steam!.vented) classes.push('is-steam');
        if (steamHere && steam!.vented) classes.push('is-vented');
        return (
          <g key={zone.id} className={classes.join(' ')} data-zone={zone.id}>
            {danger && <circle className="tm-danger-ring" cx={point.x} cy={point.y} r={18} />}
            {steamHere && !steam!.vented && <circle className="tm-steam-ring" cx={point.x} cy={point.y} r={16} />}
            {core?.room === zone.id && (
              <rect
                className="tm-core-mark" data-core={core.holder ? 'held' : 'free'}
                x={point.x - 5.5} y={point.y - 5.5} width={11} height={11}
                transform={`rotate(45 ${point.x} ${point.y})`}
              />
            )}
            <circle className="tm-node" cx={point.x} cy={point.y} r={isLighthouse ? 14 : 11} />
            <text className="tm-node-label" x={point.x} y={point.y + (isLighthouse ? 3.5 : 3)} textAnchor="middle">
              {isLighthouse ? '塔' : dockLabel(zone.id)}
            </text>
            <title>{`${zoneLabel(mapTopology, zone.id)}${danger ? ' · 危险区' : ''}${steamHere ? (steam!.vented ? ' · 已排汽' : ' · 回合末喷汽') : ''}${core?.room === zone.id ? (core.holder ? ` · 核心（${players.find(player => player.id === core.holder)?.name ?? '未知'}持有）` : ' · 核心无人持有') : ''}`}</title>
          </g>
        );
      })}

      {/* 补给 */}
      {supplyPoint && supply!.available && (
        <g data-supply={supply!.kind} className={`tm-supply is-${supply!.kind}`}>
          <circle className="tm-supply-ring" cx={supplyPoint.x} cy={supplyPoint.y} r={7.5} />
          <text className="tm-supply-mark" x={supplyPoint.x} y={supplyPoint.y + 3.2} textAnchor="middle">
            {supply!.kind === 'attack' ? '攻' : supply!.kind === 'repair' ? '修' : '盾'}
          </text>
          <title>{`${zoneLabel(mapTopology, supply!.room)}：可领取${supply!.kind === 'attack' ? '攻击强化' : supply!.kind === 'repair' ? '修桥充能' : '防喷汽充能'}`}</title>
        </g>
      )}

      {/* 玩家位置（公开房间信息；淘汰者不显示） */}
      {dots.map(({ player, x, y }) => (
        <g key={player.id} className={`tm-dot ${player.id === myId ? 'is-me' : ''}`} data-player={player.id}>
          <circle className="tm-dot-ring" cx={x} cy={y} r={4.6} />
          {player.id === myId && <circle className="tm-dot-me" cx={x} cy={y} r={7.2} />}
          <title>{`${player.name}${player.room ? ` @ ${zoneLabel(mapTopology, player.room)}` : ''}${player.id === myId ? '（你）' : ''}`}</title>
        </g>
      ))}
    </svg>
  );
}

/** 图例：把配色含义作为规则的一部分常驻展示。 */
export function TidalMiniMapLegend() {
  return (
    <ul className="tm-legend" aria-label="地图图例">
      <li><i className="tm-swatch bridge" />开放桥</li>
      <li><i className="tm-swatch closed" />封闭桥</li>
      <li><i className="tm-swatch surge" />涌浪桥 +0.5</li>
      <li><i className="tm-swatch repaired" />已加固</li>
      <li><i className="tm-swatch steam" />喷汽</li>
      <li><i className="tm-swatch danger" />潮雾危险区</li>
      <li><i className="tm-swatch supply" />补给</li>
      <li><i className="tm-swatch core" />核心</li>
      <li><i className="tm-swatch forecast" />虚线 = 下回合预告</li>
    </ul>
  );
}

type OverlayProps = {
  mapState?: TidalMapState;
  mapTopology?: MapTopology;
  players: readonly MiniPlayer[];
  myId?: string;
};

/** 战场左下角悬浮小地图：不挤占战场空间，可折叠成角标。非潮汐图不渲染。 */
export function TidalMiniMapOverlay({ mapState, mapTopology, players, myId }: OverlayProps) {
  const [open, setOpen] = useState(true);
  if (mapState?.kind !== 'tidal-clocktower' || !mapTopology) return null;
  return (
    <div className={`tm-overlay ${open ? '' : 'is-collapsed'}`} data-open={open}>
      <button
        type="button"
        className="tm-overlay-toggle"
        aria-expanded={open}
        aria-label={open ? '收起潮汐钟楼小地图' : '展开潮汐钟楼小地图'}
        onClick={() => setOpen(value => !value)}
      >
        🗺 潮汐钟楼{open ? ' ▾' : ' ▸'}
      </button>
      {open && (
        <div className="tm-overlay-map">
          <TidalMiniMap mapState={mapState} mapTopology={mapTopology} players={players} myId={myId} />
        </div>
      )}
    </div>
  );
}
