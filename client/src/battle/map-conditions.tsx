import { MAP_NAMES } from '../../../shared/src/map-config.js';
import { mapZoneLabel, TIDAL_SUPPLY_NAMES, type MapSnapshotFields } from '../../../shared/src/map-state.js';
import type { GamePhase } from '../../../shared/src/types.js';

type MapConditionsProps = Pick<MapSnapshotFields, 'mapState' | 'mapTopology'> & {
  players: readonly { id: string; name: string }[];
  phase: GamePhase;
};

export function MapConditions({ mapState, mapTopology, players, phase }: MapConditionsProps) {
  if (mapState?.kind !== 'tidal-clocktower' || !mapTopology) return null;
  const zone = (room: string) => mapZoneLabel(mapTopology, room);
  const playerName = (id: string) => players.find(player => player.id === id)?.name ?? id;
  const bridgeName = (id: string) => {
    const link = mapTopology.bridges.find(bridge => bridge.id === id);
    return link ? `${zone(link.from)}—${zone(link.to)}` : id;
  };
  const { bridges, steam, core, supply, charges, dangerRooms, forecast } = mapState;
  const surge = bridges.find(bridge => bridge.surge);
  const closed = bridges.filter(bridge => !bridge.open);
  const carried = Object.entries(charges).flatMap(([id, items]) =>
    items?.length ? [`${playerName(id)}持有${items.map(kind => TIDAL_SUPPLY_NAMES[kind]).join('、')}`] : []);
  const current = [
    steam && (steam.vented ? `${zone(steam.room)}已排汽` : `${zone(steam.room)}回合末喷汽`),
    steam && !steam.vented && steam.braced.length > 0 && `已格挡 ${steam.braced.map(playerName).join('、')}`,
    core && `核心在${zone(core.room)}${core.holder ? `，${playerName(core.holder)}持有（攻伤与受伤 +0.5）` : '，无人持有'}`,
    supply && `${zone(supply.room)}${supply.available ? `可领${TIDAL_SUPPLY_NAMES[supply.kind]}` : '补给已领取'}`,
    surge && `涌浪桥 ${bridgeName(surge.id)}（跨桥攻击 +0.5）`,
    dangerRooms.length > 0 && `回合末危险区 ${dangerRooms.map(zone).join('、')}`,
  ].filter(Boolean);
  const next = [
    forecast.closeBridge && `${forecast.reinforced ? '已加固' : '将关闭'} ${bridgeName(forecast.closeBridge)}`,
    forecast.openDiagonal && `斜桥开启 ${bridgeName(forecast.openDiagonal)}`,
    forecast.steamRoom && `${zone(forecast.steamRoom)}回合末喷汽`,
    forecast.supply && `补给漂至${zone(forecast.supply.room)}（${TIDAL_SUPPLY_NAMES[forecast.supply.kind]}）`,
    forecast.coreRoom && `核心移至${zone(forecast.coreRoom)}`,
    forecast.surgeBridge && `涌浪桥 ${bridgeName(forecast.surgeBridge)}`,
    forecast.newDangerRoom && `${zone(forecast.newDangerRoom)}新增为危险区`,
  ].filter(Boolean);
  return (
    <aside className="map-conditions" aria-label="地图状态">
      <div>
        <strong>{MAP_NAMES[mapState.kind]} · 本轮</strong>
        <span>{current.join(' · ') || '本轮无额外地图效果'}</span>
      </div>
      {phase !== 'over' && next.length > 0 && (
        <div className="map-forecast" role="status">
          <strong>第 {forecast.round} 回合预告</strong>
          <span>{next.join(' · ')}</span>
        </div>
      )}
      <details className="map-rules">
        <summary>玩法说明</summary>
        <ul>
          <li>每名玩家占据一个房间，只能沿开放桥梁移动或跨桥攻击；先观察下回合预告再选择路线。</li>
          <li>每轮会关闭一座普通桥；5 人以上可开启斜桥。修桥充能可加固本轮或下轮关闭的桥。</li>
          <li>喷汽房间在回合末造成 1 点伤害；排汽保护所有留在该房间的玩家，格挡只保护自己，防喷汽充能会自动抵挡。</li>
          <li>漂移补给提供攻击强化、修桥充能或防喷汽充能；每种充能最多持有一份，攻击强化使下次攻击 +0.5。</li>
          <li>核心所在房间会归属一名玩家；核心持有者攻击与受伤均 +0.5，核心每轮移动到相邻码头。</li>
          <li>涌浪桥使跨桥攻击 +0.5；第 12 轮起每两轮新增一个危险区，停留其中会在回合末受到 1 点伤害。</li>
        </ul>
      </details>
      <details>
        <summary>桥梁通行{closed.length ? `（${closed.length} 座关闭）` : ''}</summary>
        <ul>
          {bridges.map(bridge => (
            <li key={bridge.id}>
              {bridgeName(bridge.id)} · {bridge.open ? '开放' : '关闭'}{bridge.repaired ? ' · 已修复' : ''}{bridge.surge ? ' · 涌浪' : ''}
            </li>
          ))}
        </ul>
      </details>
      {carried.length > 0 && <div><strong>持有补给</strong><span>{carried.join(' · ')}</span></div>}
    </aside>
  );
}
