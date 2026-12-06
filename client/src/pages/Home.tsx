import { useEffect, useState } from 'react';
import { net, type RoomListEntry } from '../net.js';
import { MAX_ROOM_SEATS } from '../../../shared/src/room-limits.js';
import { roomMapConfig, type MapConfig } from '../../../shared/src/map-config.js';
import { RoomMapSelect } from '../components/RoomMapSelect.js';
import { CHARACTER_LIST } from '../../../shared/src/characters/index.js';
import { thumbOf, cardMeta, extraCardIds, CARD_META } from '../cards.js';

/** 创建/加入被服务端拒绝时携带的占用房间码（B-029 逃生口） */
interface RoomOpResult {
  ok: boolean;
  code?: string;
  seats?: { playerId: string; name: string; token: string }[];
  error?: string;
  activeCode?: string;
}

export default function Home({ onEnter, onArena }: {
  onEnter: (code: string, identities: { playerId: string; name: string; token: string }[]) => void;
  onArena: () => void;
}) {
  const [name, setName] = useState(() => localStorage.getItem('badian-name') || '');
  const [joinCode, setJoinCode] = useState('');
  const [localCount, setLocalCount] = useState(1);
  const [aiCount, setAiCount] = useState(0);
  const [weather, setWeather] = useState(true);
  const [mapId, setMapId] = useState<MapConfig['id']>('floating-ruins');
  const [charId, setCharId] = useState('default');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** 服务端提示「你已在房间 X 中」时的占用房间码：展示 回到房间 / 退出旧房间 逃生口 */
  const [stuckCode, setStuckCode] = useState<string | null>(null);
  const [rooms, setRooms] = useState<RoomListEntry[]>([]);
  const [showRules, setShowRules] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);

  useEffect(() => {
    const off = net.onLobbyRooms(setRooms);
    if (net.connected) void net.requestLobbyRooms();
    return off;
  }, []);

  const charOptions = CHARACTER_LIST.filter((c) => c.id !== 'default' || true);
  // 本机玩家 + AI 合计占用房间席位；改本机人数时自动收紧 AI 可选项。
  const maxAi = MAX_ROOM_SEATS - localCount;
  const changeLocalCount = (n: number) => {
    setLocalCount(n);
    setAiCount((prev) => Math.min(prev, MAX_ROOM_SEATS - n));
  };

  async function wrap(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await fn(); } catch (e) { setError(String(e)); }
    setBusy(false);
  }

  async function createRoom(autoStart: boolean) {
    if (!name.trim()) { setError('请先填写昵称'); return; }
    if (localCount + aiCount > MAX_ROOM_SEATS) {
      setError(`房间最多 ${MAX_ROOM_SEATS} 人，请减少本机玩家或 AI 数量`);
      return;
    }
    await wrap(async () => {
      localStorage.setItem('badian-name', name.trim());
      await net.connect();
      const myName = name.trim() || '玩家1';
      const localNames = Array.from({ length: localCount }, (_, i) => (localCount === 1 ? myName : `${myName}${i + 1}`));
      const r = await net.createRoom(myName, localNames, charId, roomMapConfig(mapId, weather)) as unknown as RoomOpResult;
      if (!r.ok || !r.code || !r.seats) {
        setError(r.error || '创建失败');
        if (r.activeCode) setStuckCode(r.activeCode);
        return;
      }
      setStuckCode(null);
      onEnter(r.code, r.seats.map((s) => ({ playerId: s.playerId, name: s.name, token: s.token })));
      if (autoStart) {
        const me = r.seats[0];
        if (aiCount > 0) await net.addAI(r.code, me.playerId, me.token, aiCount);
        const s = await net.start(r.code, me.playerId, me.token) as { ok: boolean; error?: string };
        if (!s.ok) setError(s.error || '开始失败');
      }
    });
  }

  async function joinRoom(code?: string) {
    if (!name.trim()) { setError('请先填写昵称'); return; }
    await wrap(async () => {
      localStorage.setItem('badian-name', name.trim());
      await net.connect();
      const target = (code || joinCode).trim().toUpperCase();
      const r = await net.joinRoom(target, name.trim() || '玩家', charId) as unknown as RoomOpResult;
      if (!r.ok || !r.code || !r.seats) {
        setError(r.error || '加入失败');
        if (r.activeCode) setStuckCode(r.activeCode);
        return;
      }
      setStuckCode(null);
      const mine = r.seats[r.seats.length - 1];
      onEnter(r.code, [{ playerId: mine.playerId, name: mine.name, token: mine.token }]);
    });
  }

  /** 被占用房间逃生口①：回到该房间（仅当本地会话与该房间匹配——用令牌恢复身份） */
  async function resumeStuck() {
    if (!stuckCode) return;
    await wrap(async () => {
      const raw = localStorage.getItem('badian-session');
      if (!raw) { setError('本设备没有该房间的会话凭证，请用「退出旧房间」解除占用'); return; }
      const s = JSON.parse(raw) as { code: string; identities: { playerId: string; name: string; token: string }[] };
      if (s.code !== stuckCode || !s.identities?.length) { setError('本设备没有该房间的会话凭证，请用「退出旧房间」解除占用'); return; }
      await net.connect();
      const main = s.identities[0];
      const r = await net.reconnect(stuckCode, main.playerId, main.token) as { ok: boolean; error?: string };
      if (!r.ok) { setError(`恢复失败：${r.error || '房间可能已解散'}，请用「退出旧房间」解除占用`); return; }
      setStuckCode(null);
      setError('');
      onEnter(stuckCode, s.identities);
    });
  }

  /** 被占用房间逃生口②：以当前连接为凭证退出旧房间（服务端移除本设备全部身份），然后重试 */
  async function detachStuck() {
    if (!stuckCode) return;
    await wrap(async () => {
      localStorage.removeItem('badian-session');
      const r = await net.detach() as { ok: boolean; error?: string };
      if (!r.ok) { setError(r.error || '退出旧房间失败'); return; }
      setStuckCode(null);
      setError('已退出旧房间，可重新创建/加入');
    });
  }

  const detailMeta = detail ? cardMeta(detail) : null;
  const detailChar = detail ? CHARACTER_LIST.find((c) => c.id === detail) : null;
  // 未入册角色（卡面先行收录）用 CARD_META 自带的名字与面板；入册角色以花名册为准
  const detailName = detailChar?.name ?? detailMeta?.name ?? detail ?? '';
  const detailPanel = detailChar
    ? `（HP ${detailChar.hp ?? 3} / 攻 ${detailChar.attack ?? 1}）`
    : detailMeta?.panel ? `（${detailMeta.panel}）` : '';

  return (
    <div className="tcg-app tcg-lobby">
      <h1 className="hall-title">拔 典</h1>
      <p className="hall-sub">多人房间制生存游戏 · 石头剪刀布 · 卡桌对决 · 最后一名存活者获胜</p>

      {/* 角色卡展示墙 */}
      <div className="tcg-panel">
        <h2>🃏 角色卡池（点击查看卡面）</h2>
        <div className="char-showcase">
          {CHARACTER_LIST.map((c) => (
            thumbOf(c.id) ? (
              <img key={c.id} src={thumbOf(c.id)} alt={c.name} title={c.name}
                onClick={() => setDetail(c.id)}
                style={{ cursor: 'pointer' }}
              />
            ) : (
              <div key={c.id} className="showcase-ph" title={c.name} onClick={() => setDetail(c.id)}>
                <span>{c.name.slice(0, 1)}</span>
                <small>{c.name}</small>
              </div>
            )
          ))}
          {/* 未实装入册但已收录卡面的角色（图鉴补位，如 Issue #95 水蛭 Q 版） */}
          {extraCardIds(CHARACTER_LIST.map((c) => c.id)).map((id) => {
            const m = CARD_META[id];
            const label = m.name ?? id;
            return m.thumb ? (
              <img key={id} src={m.thumb} alt={label} title={label}
                onClick={() => setDetail(id)}
                style={{ cursor: 'pointer' }}
              />
            ) : (
              <div key={id} className="showcase-ph" title={label} onClick={() => setDetail(id)}>
                <span>{label.slice(0, 1)}</span>
                <small>{label}</small>
              </div>
            );
          })}
        </div>
        <p className="muted" style={{ fontSize: 12 }}>
          ⚔ 每回合所有存活玩家隐藏出拳 → 胜者获得行动资格 → 再判定行动顺序（输者先动）→ 依次移动 / 攻击 / 回复 / 发动技能 → HP归零淘汰 → 最后一人获胜
        </p>
      </div>

      <div className="hall-grid">
        <div className="tcg-panel">
          <h2>🎴 开启对局</h2>
          <label className="field">
            <span>① 昵称（必填，本设备会记住）</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="输入昵称" maxLength={12} />
          </label>
          <label className="field">
            <span>选择角色卡</span>
            <select value={charId} onChange={(e) => setCharId(e.target.value)}>
              {charOptions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}（血{c.hp ?? 3} 攻{c.attack ?? 1}）</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>单设备多人（本机玩家数）</span>
            <select value={localCount} onChange={(e) => changeLocalCount(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="field">
            <span>AI 数量（单人游戏填 1 以上）</span>
            <select value={aiCount} onChange={(e) => setAiCount(Number(e.target.value))}>
              {Array.from({ length: maxAi + 1 }, (_, i) => i).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <p className="room-cap-hint">共 {localCount + aiCount} / {MAX_ROOM_SEATS} 人（房间上限 {MAX_ROOM_SEATS} 人）</p>
          <RoomMapSelect value={mapId} onChange={setMapId} className="field" />
          {mapId === 'floating-ruins' && (
            <label className="field">
              <span>悬浮遗迹：天气与泥潭</span>
              <select value={weather ? 'on' : 'off'} onChange={(e) => setWeather(e.target.value === 'on')}>
                <option value="on">开启（天气、泥潭和泄水闸）</option>
                <option value="off">关闭</option>
              </select>
            </label>
          )}
          <div className="btn-row">
            <button className="tcg-btn" disabled={busy || !name.trim()} onClick={() => createRoom(true)}>
              {aiCount > 0 ? '⚔ 单人开局（+AI）' : '⚔ 创建房间'}
            </button>
            <button className="tcg-btn ghost" disabled={busy || !name.trim()} onClick={() => createRoom(false)}>仅创建（邀请好友）</button>
            <button className="tcg-btn ghost" onClick={() => setShowRules(true)}>📖 规则</button>
          </div>
          <hr className="sep" />
          <label className="field">
            <span>加入房间（邀请码）</span>
            <input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="4位邀请码" maxLength={4} />
          </label>
          <button className="tcg-btn" disabled={busy || joinCode.trim().length < 4 || !name.trim()} onClick={() => joinRoom()}>加入房间</button>
          <button className="tcg-btn ghost" onClick={onArena}>🧪 机制测试场</button>
          {stuckCode && (
            <div className="stuck-panel">
              <div>🔒 你在该设备的连接仍占用着房间 <b>{stuckCode}</b></div>
              <div className="btn-row" style={{ marginTop: 8 }}>
                <button className="tcg-btn" disabled={busy} onClick={resumeStuck}>↩ 回到房间 {stuckCode}</button>
                <button className="tcg-btn danger" disabled={busy} onClick={detachStuck}>🚪 退出旧房间并继续</button>
              </div>
            </div>
          )}
          {error && <div className="error-text">{error}</div>}
        </div>

        <div className="tcg-panel">
          <h2>🎴 房间列表 <button className="tcg-btn ghost" style={{ float: 'right', padding: '2px 10px', fontSize: 11 }} onClick={() => net.connect().then(() => net.requestLobbyRooms())}>刷新</button></h2>
          <div className="room-list">
            {rooms.length === 0 && <div className="zone-empty" style={{ minHeight: 80 }}>暂无房间 · 创建一个吧</div>}
            {rooms.filter((r) => r.state !== 'over').map((r) => (
              <div key={r.code} className="room-item">
                <div>
                  <div className="ri-code">{r.code}</div>
                  <div className="ri-meta">房主 {r.hostName} · {r.seatCount}人（真人{r.humans}）</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={`ri-state ${r.state}`}>{r.state === 'lobby' ? '等待中' : r.state === 'playing' ? '对战中' : '已结束'}</span>
                  {r.state === 'lobby' && (
                    <button className="tcg-btn" style={{ padding: '5px 12px', fontSize: 12 }} disabled={busy || !name.trim()} title={name.trim() ? '' : '请先填写昵称'} onClick={() => joinRoom(r.code)}>加入</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {showRules && (
        <div className="card-detail" onClick={() => setShowRules(false)}>
          <div className="card-detail-inner" onClick={(e) => e.stopPropagation()}>
            <h3>拔典 · 对局规则</h3>
            <ol className="cd-mech" style={{ paddingLeft: 20 }}>
              <li><b>隐藏出拳</b>：每回合所有存活玩家同时出拳（拳种保密），服务端统一揭示判定；平局/三人循环全员重判。</li>
              <li><b>行动资格</b>：胜者（可多名）获得行动资格，败者本回合不行动。</li>
              <li><b>行动顺序</b>：资格者再判定排序，<b>输者先行动</b>；不剥夺资格。</li>
              <li><b>行动</b>：依次执行一次 —— 移动（任意初始房间）/ 攻击（默认同房间近战）/ 回复（满血）/ 喝牛奶（嘲讽）/ 躲藏 / 找出来 / 角色技能。</li>
              <li><b>躲藏</b>：指向性攻击无法锁定；AOE 与无视躲避攻击仍可命中；移动/攻击后现身。</li>
              <li><b>回合末</b>：延迟事件结算（如大伊万爆炸，按爆炸时房间成员动态判定）。</li>
              <li><b>胜负</b>：HP归零立即淘汰；最后一名存活玩家获胜。</li>
            </ol>
            <button className="tcg-btn" style={{ marginTop: 14, width: '100%' }} onClick={() => setShowRules(false)}>明白了</button>
          </div>
        </div>
      )}

      {detailMeta && (
        <div className="card-detail" onClick={() => setDetail(null)}>
          <div className="card-detail-inner" onClick={(e) => e.stopPropagation()}>
            {detailMeta.img && <img src={detailMeta.img} alt={detailName} />}
            <h3>No.{detailMeta.no} · {detailName}{detailPanel}</h3>
            <div className="cd-skills">{detailMeta.skills}</div>
            <div className="cd-mech">{detailMeta.mech}</div>
            {detailMeta.quote && <div className="cd-quote">「{detailMeta.quote}」</div>}
            {detailChar?.dataMissing?.length ? <div className="cd-mech" style={{ color: '#a2651a' }}>⚠ 待确认：{detailChar.dataMissing.join('；')}</div> : null}
            {!detailChar && <div className="cd-mech" style={{ color: '#a2651a' }}>⚠ 该角色尚未实装入局，卡面先行收录（HP/攻按卡面原文显示）</div>}
            <button className="tcg-btn" style={{ marginTop: 14, width: '100%' }} onClick={() => setDetail(null)}>关闭</button>
          </div>
        </div>
      )}
    </div>
  );
}
