import { useEffect, useState } from 'react';
import { net, type RoomListEntry } from '../net.js';
import { CHARACTER_LIST } from '../../../shared/src/characters/index.js';
import { thumbOf, cardMeta } from '../cards.js';
import CharPreview3D from '../components/CharPreview3D.js';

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
    return off;
  }, []);

  async function wrap(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await fn(); } catch (e) { setError(String(e)); }
    setBusy(false);
  }

  async function createRoom(autoStart: boolean) {
    if (!name.trim()) { setError('请先填写昵称'); return; }
    await wrap(async () => {
      localStorage.setItem('badian-name', name.trim());
      await net.connect();
      const myName = name.trim() || '玩家1';
      const localNames = Array.from({ length: localCount }, (_, i) => (localCount === 1 ? myName : `${myName}${i + 1}`));
      const r = await net.createRoom(myName, localNames, charId) as unknown as RoomOpResult;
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
      onEnter(r.code, r.seats);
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
  const selectedChar = CHARACTER_LIST.find((c) => c.id === charId);

  return (
    <div className="tcg-app tcg-lobby lobby-v2">
      <header className="lobby-hero">
        <img className="hero-art" src="./art/lobby-key-art-v1.webp" alt="" aria-hidden="true" />
        <div className="hero-veil" />
        <div className="hero-copy">
          <div className="hero-eyebrow">多人房间制 · 生存卡桌对决</div>
          <h1 className="hall-title">拔 典</h1>
          <p className="hall-sub">隐藏出拳争夺行动资格 · 悬浮遗迹上的卡桌生死局 · 最后一名存活者获胜</p>
          <div className="hero-tags">
            <span>石头剪刀布</span><span>隐藏出拳</span><span>角色技能</span><span>悬浮遗迹</span>
          </div>
        </div>
      </header>

      <div className="lobby-main">
        <section className="tcg-panel lobby-stage">
          <div className="stage-head">
            <h2>出战角色</h2>
            <button className="tcg-btn ghost" onClick={() => setDetail(charId)}>查看卡面</button>
          </div>
          <CharPreview3D charId={charId} />
          <div className="stage-meta">
            <div className="sm-name">{selectedChar?.name ?? '无名者'}</div>
            <div className="sm-stats">
              <span className="stat hp">HP {selectedChar?.hp ?? 3}</span>
              <span className="stat atk">攻 {selectedChar?.attack ?? 1}</span>
            </div>
            <div className="sm-skill">{cardMeta(charId).skills}</div>
          </div>
          <div className="char-grid">
            {CHARACTER_LIST.map((c) => (
              <button
                key={c.id}
                className={`char-chip${charId === c.id ? ' on' : ''}`}
                title={c.name}
                onClick={() => setCharId(c.id)}
              >
                {thumbOf(c.id)
                  ? <img src={thumbOf(c.id)} alt="" />
                  : <span className="chip-ph">{c.name.slice(0, 1)}</span>}
                <span className="chip-name">{c.name}</span>
                <span className="chip-stats">{c.hp ?? 3}/{c.attack ?? 1}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="lobby-side">
          <section className="tcg-panel">
            <h2>开启对局</h2>
            <label className="field">
              <span>昵称（必填，本设备会记住）</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="输入昵称" maxLength={12} />
            </label>
            <label className="field">
              <span>单设备多人（本机玩家数）</span>
              <select value={localCount} onChange={(e) => setLocalCount(Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label className="field">
              <span>AI 数量（单人游戏填 1 以上）</span>
              <select value={aiCount} onChange={(e) => setAiCount(Number(e.target.value))}>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <div className="btn-row">
              <button className="tcg-btn" disabled={busy || !name.trim()} onClick={() => createRoom(true)}>
                {aiCount > 0 ? '单人开局（+AI）' : '创建房间'}
              </button>
              <button className="tcg-btn ghost" disabled={busy || !name.trim()} onClick={() => createRoom(false)}>仅创建（邀请好友）</button>
              <button className="tcg-btn ghost" onClick={() => setShowRules(true)}>规则</button>
            </div>
            <hr className="sep" />
            <label className="field">
              <span>加入房间（邀请码）</span>
              <input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="4位邀请码" maxLength={4} />
            </label>
            <button className="tcg-btn" disabled={busy || joinCode.trim().length < 4 || !name.trim()} onClick={() => joinRoom()}>加入房间</button>
            <button className="tcg-btn ghost" onClick={onArena}>机制测试场</button>
            {stuckCode && (
              <div className="stuck-panel">
                <div>你在该设备的连接仍占用着房间 <b>{stuckCode}</b></div>
                <div className="btn-row" style={{ marginTop: 8 }}>
                  <button className="tcg-btn" disabled={busy} onClick={resumeStuck}>回到房间 {stuckCode}</button>
                  <button className="tcg-btn danger" disabled={busy} onClick={detachStuck}>退出旧房间并继续</button>
                </div>
              </div>
            )}
            {error && <div className="error-text">{error}</div>}
          </section>

          <section className="tcg-panel">
            <h2>房间列表 <button className="tcg-btn ghost" style={{ float: 'right', padding: '2px 10px', fontSize: 11 }} onClick={() => net.connect().then(() => net.requestLobbyRooms())}>刷新</button></h2>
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
          </section>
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

      {detailMeta && detailChar && (
        <div className="card-detail" onClick={() => setDetail(null)}>
          <div className="card-detail-inner" onClick={(e) => e.stopPropagation()}>
            {detailMeta.img && <img src={detailMeta.img} alt={detailChar.name} />}
            <h3>No.{detailMeta.no} · {detailChar.name}（HP {detailChar.hp ?? 3} / 攻 {detailChar.attack ?? 1}）</h3>
            <div className="cd-skills">{detailMeta.skills}</div>
            <div className="cd-mech">{detailMeta.mech}</div>
            {detailMeta.quote && <div className="cd-quote">「{detailMeta.quote}」</div>}
            {detailChar.dataMissing?.length ? <div className="cd-mech" style={{ color: '#a2651a' }}>⚠ 待确认：{detailChar.dataMissing.join('；')}</div> : null}
            <button className="tcg-btn" style={{ marginTop: 14, width: '100%' }} onClick={() => setDetail(null)}>关闭</button>
          </div>
        </div>
      )}
    </div>
  );
}
