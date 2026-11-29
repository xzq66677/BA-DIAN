// @vitest-environment jsdom
/**
 * 潮汐钟楼小地图与对局面板测试（Issue #131：对局可视化 + 规则可读）
 *  - 桥四态（开放/封闭/涌浪/已加固）在小地图上以不同样式呈现
 *  - 下回合预告以虚线叠加层呈现（关闭桥/喷汽/补给漂移/核心移动/涌浪/新危险区）
 *  - 玩家位置点随公开 room 展示，淘汰者不显示，本地玩家高亮
 *  - 「我的位置」风险提示根据公开状态推算（防护/持有核心）
 *  - 对局页：小地图悬浮在战场左下角（TidalMiniMapOverlay，可折叠）；面板保持紧凑文本
 *  - 回放页（inlineMap）：小地图内联在面板中
 *  - 玩法说明按机制分组并包含伤害叠算示例；图例常驻
 */

import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

afterEach(cleanup);

import { MapConditions } from '../../client/src/battle/map-conditions.js';
import { TidalMiniMapOverlay } from '../../client/src/battle/tidal-minimap.js';
import { createTidalTopology } from '../../shared/src/tidal-clocktower.js';
import type { TidalMapState } from '../../shared/src/map-state.js';

const topology = createTidalTopology(4);
const bridgeIds = topology.bridges.map(bridge => bridge.id);
const open = (id: string) => ({ id, open: true, repaired: false, surge: false });

const baseState: TidalMapState = {
  kind: 'tidal-clocktower',
  bridges: [
    { id: 'spoke-1', open: true, repaired: false, surge: true }, // 涌浪桥
    { id: 'spoke-2', open: true, repaired: true, surge: false }, // 已加固
    ...bridgeIds.filter(id => id !== 'spoke-1' && id !== 'spoke-2').map(id =>
      id === 'ring-2' ? { id, open: false, repaired: false, surge: false } : open(id)),
  ],
  steam: { room: 'dock-n', vented: false, braced: ['p2'] },
  supply: { room: 'dock-ne', kind: 'attack', available: true },
  charges: { p3: ['repair'] },
  core: { room: 'lighthouse', holder: 'p1' },
  dangerRooms: ['dock-se'],
  forecast: {
    round: 2, closeBridge: 'ring-1', openDiagonal: null, reinforced: false,
    steamRoom: 'dock-se', supply: { room: 'dock-se', kind: 'shield' },
    coreRoom: 'dock-n', surgeBridge: 'spoke-3', newDangerRoom: null,
  },
};

const players = [
  { id: 'p1', name: '阿光', room: 'lighthouse', alive: true },
  { id: 'p2', name: '小雾', room: 'dock-n', alive: true },
  { id: 'p3', name: '老潮', room: 'dock-ne', alive: true },
  { id: 'p4', name: '沉舟', room: 'dock-se', alive: false },
];

type PanelProps = Parameters<typeof MapConditions>[0];

function renderPanel(overrides: Partial<PanelProps> = {}) {
  return render(
    <MapConditions
      mapState={baseState}
      mapTopology={topology}
      players={players}
      phase="act"
      {...overrides}
    />,
  );
}

describe('潮汐钟楼小地图（图形状态）', () => {
  it('渲染概览 aria 与全部区域节点', () => {
    const { container } = renderPanel({ inlineMap: true });
    const svg = container.querySelector('.tm-map') as SVGSVGElement;
    expect(svg).toBeTruthy();
    expect(svg.getAttribute('aria-label')).toContain('潮汐钟楼小地图');
    expect(svg.getAttribute('aria-label')).toContain('1 个危险区');
    expect(container.querySelectorAll('[data-zone]').length).toBe(topology.zones.length);
    // 灯塔在中心，码头有罗盘短名
    expect(container.querySelector('[data-zone="lighthouse"] .tm-node-label')!.textContent).toBe('塔');
    expect(container.querySelector('[data-zone="dock-n"] .tm-node-label')!.textContent).toBe('北');
  });

  it('桥状态以不同类名呈现：封闭 / 涌浪 / 已加固', () => {
    const { container } = renderPanel({ inlineMap: true });
    const lines = [...container.querySelectorAll('.tm-bridge')] as SVGLineElement[];
    expect(lines.length).toBe(bridgeIds.length);
    expect(lines.find(line => line.getAttribute('class')?.includes('is-closed'))).toBeTruthy(); // ring-2 关闭
    expect(lines.find(line => line.getAttribute('class')?.includes('is-surge'))).toBeTruthy(); // spoke-1 涌浪
    expect(lines.find(line => line.getAttribute('class')?.includes('is-repaired'))).toBeTruthy(); // spoke-2 加固
  });

  it('下回合预告以虚线叠加层呈现', () => {
    const { container } = renderPanel({ inlineMap: true });
    expect(container.querySelector('[data-fx="close"]')).toBeTruthy(); // 关闭桥预览
    expect(container.querySelector('[data-fx="close"] .tm-fx-x')).toBeTruthy(); // × 标记（未加固）
    expect(container.querySelector('[data-fx="steam"]')).toBeTruthy(); // 喷汽预告圈
    expect(container.querySelector('[data-fx="supply"] .tm-fx-arrow')).toBeTruthy(); // 补给漂移箭头
    expect(container.querySelector('[data-fx="core"] .tm-fx-arrow')).toBeTruthy(); // 核心移动箭头
    expect(container.querySelector('[data-fx="surge"]')).toBeTruthy(); // 涌浪桥预告
  });

  it('加固后的预告不显示 ×，补给同位时不画漂移箭头', () => {
    const { container } = render(
      <MapConditions
        mapState={{ ...baseState, forecast: { ...baseState.forecast, reinforced: true, supply: { room: 'dock-ne', kind: 'attack' } } }}
        mapTopology={topology} players={players} phase="act" inlineMap
      />,
    );
    expect(container.querySelector('[data-fx="close"] .tm-fx-x')).toBeFalsy();
    expect(container.querySelector('[data-fx="close"]')).toBeTruthy();
    expect(container.querySelector('[data-fx="supply"] .tm-fx-arrow')).toBeFalsy();
    expect(container.querySelector('[data-fx="supply"]')).toBeTruthy();
  });

  it('玩家位置点：淘汰者不显示，本地玩家高亮', () => {
    const { container } = renderPanel({ myId: 'p2', inlineMap: true });
    const dots = [...container.querySelectorAll('.tm-dot')] as SVGGElement[];
    expect(dots.length).toBe(3); // p4 已淘汰
    expect(container.querySelector('[data-player="p4"]')).toBeFalsy();
    expect(container.querySelector('[data-player="p2"]')?.getAttribute('class')).toContain('is-me');
    expect(container.querySelector('[data-player="p2"] .tm-dot-me')).toBeTruthy();
    expect(dots.every(dot => dot.querySelector('title')?.textContent?.includes('@'))).toBe(true);
  });
});

describe('对局页悬浮小地图（TidalMiniMapOverlay）', () => {
  it('悬浮层渲染小地图且可折叠', () => {
    const { container } = render(
      <TidalMiniMapOverlay mapState={baseState} mapTopology={topology} players={players} myId="p2" />,
    );
    const overlay = container.querySelector('.tm-overlay') as HTMLElement;
    expect(overlay).toBeTruthy();
    expect(overlay.getAttribute('data-open')).toBe('true');
    expect(container.querySelector('.tm-overlay-map .tm-map')).toBeTruthy();
    const toggle = screen.getByRole('button', { name: '收起潮汐钟楼小地图' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    expect(container.querySelector('[data-open="false"]')).toBeTruthy();
    expect(container.querySelector('.tm-overlay-map')).toBeFalsy(); // 折叠后地图隐藏
    expect(screen.getByRole('button', { name: '展开潮汐钟楼小地图' })).toBeTruthy();
  });

  it('非潮汐图或缺少拓扑时不渲染悬浮层', () => {
    const { container } = render(<TidalMiniMapOverlay mapState={undefined} mapTopology={undefined} players={players} />);
    expect(container.querySelector('.tm-overlay')).toBeFalsy();
  });

  it('对局面板默认不带内联小地图（紧凑文本），回放 inlineMap 才带', () => {
    const compact = renderPanel();
    expect(compact.container.querySelector('.tm-map')).toBeFalsy();
    expect(compact.container.querySelector('.map-top')).toBeFalsy();
    compact.unmount();
    const inline = renderPanel({ inlineMap: true });
    expect(inline.container.querySelector('.map-top .tm-map')).toBeTruthy();
  });
});

describe('潮汐钟楼面板：规则可读性', () => {
  it('图例常驻展示配色含义', () => {
    renderPanel();
    expect(screen.getByLabelText('地图图例')).toBeTruthy();
    expect(screen.getByText(/虚线 = 下回合预告/)).toBeTruthy();
  });

  it('玩法说明按机制分组并包含叠算示例', () => {
    renderPanel();
    expect(screen.getByText('玩法说明')).toBeTruthy();
    expect(screen.getByText(/叠算/)).toBeTruthy();
    expect(screen.getByText(/基础伤 \+1\.5/)).toBeTruthy();
    expect(screen.getByText(/排汽保全员、格挡只保自己/)).toBeTruthy();
    expect(screen.getByText(/离开或淘汰后易主/)).toBeTruthy();
  });

  it('「我的位置」根据公开状态推算风险与防护', () => {
    // p2 在喷汽区且已格挡 → 显示已防护
    const { container, unmount } = renderPanel({ myId: 'p2' });
    expect(container.querySelector('.map-mine')!.textContent).toContain('已对你防护');
    unmount();
    // p1 持有核心
    const a = renderPanel({ myId: 'p1' });
    expect(a.container.querySelector('.map-mine')!.textContent).toContain('你持有核心');
    a.unmount();
    // p4 已淘汰 → 不显示个人提示
    const b = renderPanel({ myId: 'p4' });
    expect(b.container.querySelector('.map-mine')).toBeFalsy();
    b.unmount();
    // 不传 myId（回放）→ 不显示个人提示
    const c = renderPanel();
    expect(c.container.querySelector('.map-mine')).toBeFalsy();
  });

  it('mapState 缺失时面板不渲染', () => {
    const { container } = render(
      <MapConditions mapState={undefined} mapTopology={undefined} players={players} phase="act" />,
    );
    expect(container.querySelector('.map-conditions')).toBeFalsy();
  });
});
