import { MAP_NAMES } from '../../../shared/src/map-config.js';
import { mapZoneLabel, TIDAL_SUPPLY_NAMES, type MapSnapshotFields } from '../../../shared/src/map-state.js';
import type { GamePhase } from '../../../shared/src/types.js';
import { TidalMiniMap, TidalMiniMapLegend, type MiniPlayer } from './tidal-minimap.js';

type MapConditionsProps = Pick<MapSnapshotFields, 'mapState' | 'mapTopology'> & {
  players: readonly MiniPlayer[];
  phase: GamePhase;
  /** 本地玩家 id（回放等无本地视角场景不传）：用于「我的位置」风险提示。 */
  myId?: string;
  /** 内联小地图（回放页等无战场悬浮层的场景）；对局页改用战场左下角悬浮层。 */
  inlineMap?: boolean;
};

const SUPPLY_LABEL = (kind: keyof typeof TIDAL_SUPPLY_NAMES) => TIDAL_SUPPLY_NAMES[kind];

export function MapConditions({ mapState, mapTopology, players, phase, myId, inlineMap }: MapConditionsProps) {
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

  // 本地视角：从公开状态推算「我」的位置风险，帮助玩家理解当前机制与自身处境
  const me = myId ? players.find(player => player.id === myId) : undefined;
  const mine: string[] = [];
  if (me?.alive !== false && me?.room) {
    const room = me.room;
    if (dangerRooms.includes(room)) mine.push('你身处潮雾危险区（回合末 -1）');
    if (steam && steam.room === room && !steam.vented) {
      const guarded = steam.braced.includes(me.id) || charges[me.id]?.includes('shield');
      mine.push(guarded ? '本区域喷汽已对你防护' : '你停留在喷汽区域（回合末 -1，可排汽/格挡/离开）');
    }
    if (core?.holder === me.id) mine.push('你持有核心（攻击与受伤 +0.5）');
    if (supply?.available && supply.room === room && !charges[me.id]?.includes(supply.kind)) {
      mine.push(`你可以领取${SUPPLY_LABEL(supply.kind)}`);
    }
    if (!mine.length) mine.push('你所在区域本轮无直接风险');
  }

  const textRows = (
    <>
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
      {mine.length > 0 && (
        <div className="map-mine" role="status">
          <strong>我的位置</strong>
          <span>{mine.join(' · ')}</span>
        </div>
      )}
      {carried.length > 0 && <div><strong>持有补给</strong><span>{carried.join(' · ')}</span></div>}
    </>
  );

  return (
    <aside className="map-conditions" aria-label="地图状态">
      {inlineMap ? (
        <div className="map-top">
          <TidalMiniMap mapState={mapState} mapTopology={mapTopology} players={players} myId={myId} />
          <div className="map-top-text">{textRows}</div>
        </div>
      ) : textRows}
      <TidalMiniMapLegend />
      <details className="map-rules">
        <summary>玩法说明</summary>
        <ul className="map-rules-list">
          <li><strong>通行</strong> 每人占据一个区域，只能沿开放桥梁移动或跨桥攻击；行动前先看「回合预告」。</li>
          <li><strong>潮门</strong> 每轮关闭 1 座普通桥（不与上轮重复）；对角桥默认封闭、每轮只开放 1 条。修桥充能可加固下轮潮门或修复本轮已关的潮门，加固后当轮即可通行。</li>
          <li><strong>喷汽</strong> 每轮 1 个码头回合末对停留者造成 1 点特殊伤害（AOE、不反弹）。排汽保全员、格挡只保自己、防喷汽充能自动抵挡一次。</li>
          <li><strong>补给</strong> 三种充能补给在码头间漂移：攻击强化（下次攻击 +0.5，攻击时自动消耗）、修桥充能、防喷汽充能；每种最多持 1 份。</li>
          <li><strong>核心</strong> 占据核心所在房间的第一名存活玩家成为持有者，攻击伤害与受到伤害均 +0.5（受伤不限攻击类型）；离开或淘汰后易主。</li>
          <li><strong>涌浪桥</strong> 攻击者与目标分居涌浪桥两端时，攻击 +0.5。</li>
          <li><strong>潮雾</strong> 第 12 轮起每 2 轮新增 1 个危险区（码头全部沦陷后轮到灯塔），回合末停留者受到 1 点伤害。</li>
          <li><strong>叠算</strong> 核心攻防、攻击强化、涌浪桥均为加法叠加：一次跨涌浪桥的核心持有者强化攻击 = 基础伤 +1.5。</li>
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
    </aside>
  );
}
