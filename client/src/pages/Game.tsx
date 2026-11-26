import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  net, type LobbyState, type GameSnapshot, type SnapPlayer, type RevealInfo,
  type PlayerStats, type InteractionEvent, type InteractionKind, type AnnounceItem,
} from '../net.js';
import type { SessionInfo } from '../App.js';
import { CHARACTERS } from '../../../shared/src/characters/index.js';
import { canOpenSluice, mudBlocksEntry, RUINS_WEATHER_NAME } from '../../../shared/src/floating-ruins.js';
import { cardMeta } from '../cards.js';
import ReplayViewer from './Replay.js';
import {
  useBattlePresentation,
  type FxView, type HitView, type HealView, type DeathView, type ReviveView,
  type PresentationState,
} from '../battle/useBattlePresentation.js';
import { useCardRoomFlip } from '../battle/flip.js';
import { sfx } from '../audio/sfx.js';
import { Battle3D, detectWebGL, preferredRenderer, setPreferredRenderer } from '../battle3d/Battle3D.js';
import { clearSessionDegraded } from '../battle3d/gl-policy.js';
import { AnnounceDrawer, GlobalAnnounceBanner } from '../battle/announce-view.js';
import '../battle3d/battle3d.css';

const THROW_LABEL: Record<string, string> = { rock: '石头', scissors: '剪刀', paper: '布' };
const THROW_ICON: Record<string, string> = { rock: '✊', scissors: '✌️', paper: '✋' };
const AI_LABEL: Record<string, string> = { easy: '休闲', normal: '普通', hard: '硬核' };
const INTERACT_ICON: Record<InteractionKind, string> = { tomato: '🍅', egg: '🥚', flower: '🌹' };
const INTERACT_NAME: Record<InteractionKind, string> = { tomato: '丢番茄', egg: '丢鸡蛋', flower: '献花' };

interface ActionOption {
  key: string;
  label: string;
  desc: string;
  typeLabel: string;
  targetHint?: string;
  roomHint?: boolean;
  /** 本局已消耗的技能（如今日勇者运势全局一次）：卡面灰化不可再点 */
  used?: boolean;
}

export default function GamePage({ lobby, game, session, logs, announces, resync, onExit, onBackToLobby }: {
  lobby: LobbyState;
  resync?: { cursor: number };
  game: GameSnapshot | null;
  session: SessionInfo;
  logs: { seq: number; text: string; important?: boolean; type?: string; data?: Record<string, unknown> }[];
  announces?: AnnounceItem[];
  onExit: () => void;
  /** 对局结束后返回房间大厅（房间仍保留） */
  onBackToLobby?: () => void;
}) {
  if (!game) return <div className="tcg-app"><div className="tcg-panel" style={{ margin: 20 }}>等待游戏状态…</div></div>;
  return <GameInner lobby={lobby} game={game} session={session} logs={logs} announces={announces} resync={resync} onExit={onExit} onBackToLobby={onBackToLobby} />;
}

function fmtHp(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

function atkOf(p: SnapPlayer): string {
  const cd = CHARACTERS[p.charId] || CHARACTERS['default'];
  const override = p.char.attackOverride;
  if (typeof override === 'number') return fmtHp(override);
  const v = cd.meleeDamage ?? cd.attack ?? 1;
  return fmtHp(v);
}

function GameInner({ lobby, game, session, logs, announces, resync, onExit, onBackToLobby }: {
  lobby: LobbyState;
  game: GameSnapshot;
  resync?: { cursor: number };
  session: SessionInfo;
  logs: { seq: number; text: string; important?: boolean; type?: string; data?: Record<string, unknown> }[];
  announces?: AnnounceItem[];
  onExit: () => void;
  onBackToLobby?: () => void;
}) {
  const myIds = session.identities;
  const meId = myIds[0].playerId;
  const isHost = lobby.hostSeat === meId;
  const me = game.players.find((p) => p.id === meId);

  // 行动坞交互状态（纯 UI 状态；最终合法性由服务器校验）
  const [selAction, setSelAction] = useState<ActionOption | null>(null);
  const [selTarget, setSelTarget] = useState('');
  const [selRoom, setSelRoom] = useState('');
  const [actMsg, setActMsg] = useState('');

  // 战绩面板 / 回放
  const [statsOpen, setStatsOpen] = useState(false);
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayId, setReplayId] = useState<string | null>(null);
  /**
   * 回放功能（录制 + 播放器）已实现但**暂不启用**：不发布、不纳入本次改动范围。
   * 置为 true 即可恢复入口（服务端录制逻辑保持原样，历史回放数据不受影响）。
   */
  const REPLAY_ENABLED = false;

  // 横屏紧凑模式：牌桌占满一屏，战斗日志改为抽屉、发言默认收起
  const compact = useCompactLandscape();
  const narrow = useNarrowScreen();
  const [logOpen, setLogOpen] = useState(!compact && !narrow);
  const [chatOpen, setChatOpen] = useState(!compact && !narrow);
  useEffect(() => { setLogOpen(!compact && !narrow); setChatOpen(!compact && !narrow); }, [compact, narrow]);
  // 日志未读计数（抽屉收起时新增日志数）：3D 模式日志默认收起，徽标提醒「看得到入口」
  const [logUnread, setLogUnread] = useState(0);
  // 初始已见=挂载时已有日志数（重连恢复/进入对局的历史日志不算未读）
  const logSeenRef = useRef(logs.length);
  useEffect(() => {
    if (logOpen) {
      logSeenRef.current = logs.length;
      setLogUnread(0);
    } else {
      setLogUnread(Math.max(0, logs.length - logSeenRef.current));
    }
  }, [logs.length, logOpen]);

  const [announceOpen, setAnnounceOpen] = useState(false);
  const [announceUnread, setAnnounceUnread] = useState(0);
  const announceSeenSeqRef = useRef(announces?.reduce((max, item) => Math.max(max, item.seq), 0) ?? 0);
  useEffect(() => {
    const latestSeq = announces?.reduce((max, item) => Math.max(max, item.seq), 0) ?? 0;
    if (announceOpen) {
      announceSeenSeqRef.current = latestSeq;
      setAnnounceUnread(0);
    } else {
      setAnnounceUnread(Math.max(0, latestSeq - announceSeenSeqRef.current));
    }
    if (latestSeq === 0) announceSeenSeqRef.current = 0;
  }, [announces, announceOpen]);

  const headerRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const update = () => document.documentElement.style.setProperty('--app-header-h', `${header.offsetHeight}px`);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => { observer.disconnect(); document.documentElement.style.removeProperty('--app-header-h'); };
  }, []);

  // 局内小互动（丢番茄等）
  const interactions = lobby.interactions ?? [];
  const interactCounts = lobby.interactionCounts ?? {};
  const interactBusy = useRef(false);
  async function throwAt(targetId: string, kind: InteractionKind) {
    if (interactBusy.current) return;
    interactBusy.current = true;
    const r = await net.interact(lobby.code, meId, myIds[0].token, targetId, kind) as { ok: boolean; error?: string };
    if (!r.ok) setActMsg(r.error || '互动失败');
    setTimeout(() => { interactBusy.current = false; }, 400);
  }

  // ── 战斗演出（BattleEventQueue）：全部由服务端结构化事件驱动，
  //    不再用快照 HP 差分猜测伤害；快照仍是显示权威，叠加层只做视觉。
  //    终局延迟呈现：规则立即结算（快照 over），终局弹层等最后关键演出播完再登场。 ──
  const { pres, queue: queueState, api: presApi, finaleWaiting } = useBattlePresentation(logs, lobby.gameNo, game.phase, resync, announces);
  const reducedMotion = useReducedMotion();
  // 移动演出的 FLIP 卡片飞行动画（跟随快照房间变化，不依赖队列时序）
  useCardRoomFlip(game.players, reducedMotion, '.bt-room-cards .ccard[data-pid], .bt-mine-cards .ccard[data-pid]', 'flip-flying');

  // 角色详情弹层
  const [detailId, setDetailId] = useState<string | null>(null);
  const detailPlayer = detailId ? game.players.find((p) => p.id === detailId) : null;
  // 胜负判定弹层（新对局自动复位）
  const [winDismissed, setWinDismissed] = useState(false);
  useEffect(() => { if (game.phase !== 'over') setWinDismissed(false); }, [game.phase]);
  // 音效开关（localStorage 持久化）
  const [sfxMuted, setSfxMuted] = useState(sfx.isMuted());
  // 局内发言（底部常驻面板，实时显示）
  const [chatText, setChatText] = useState('');
  const chat: { name: string; text: string; ts: number }[] = (lobby as unknown as { chat?: { name: string; text: string; ts: number }[] }).chat || [];
  async function sendChat() {
    const text = chatText.trim();
    if (!text) return;
    setChatText('');
    await net.chat(lobby.code, meId, myIds[0].token, text);
  }
  async function kickPlayer(targetId: string, name: string) {
    const r = await net.kick(lobby.code, meId, myIds[0].token, targetId) as { ok: boolean; error?: string };
    if (!r.ok) setActMsg(r.error || `踢出 ${name} 失败`);
    else setDetailId(null);
  }

  // 当前行动者是否为我方身份
  const myTurnId = myIds.find((i) => i.playerId === game.currentActor);

  const actor = game.players.find(p => p.id === myTurnId?.playerId) ?? me;
  const mud = game.ruins?.mud;
  const blockedRoom = selAction?.key === 'move' && mud && actor && mudBlocksEntry(game.ruins, actor.room, mud.room) ? mud.room : '';

  // 可选行动列表（基础 + 角色）
  const options: ActionOption[] = useMemo(() => {
    if (!actor) return [];
    const cd = CHARACTERS[actor.charId] || CHARACTERS['default'];
    const list: ActionOption[] = [
      { key: 'attack', label: '攻击', desc: cd.attackDesc ?? `近战攻击同房间目标（伤害 ${atkOf(actor)}）${cd.rangedCapable ? `；可远程${cd.rangedNeedsAim ? ((cd.aimExemptWhenDomain && actor.char.domain === true) ? '（领域生效免瞄准）' : '（远程需先瞄准）') : '（默认免瞄准）'}` : ''}${cd.ignoreHide ? '；无视躲藏' : ''}`, typeLabel: '基础', targetHint: 'attack' },
      { key: 'move', label: '移动', desc: '移动到任意玩家的初始房间（移动后现身）', typeLabel: '基础', roomHint: true },
      { key: 'heal', label: '回复', desc: '回复至满血', typeLabel: '基础' },
      { key: 'milk', label: '喝牛奶', desc: '嘲讽，无实际作用', typeLabel: '基础' },
      { key: 'hide', label: '躲藏', desc: '指向性攻击无法锁定；AOE与无视躲避攻击仍可命中', typeLabel: '基础' },
    ];
    if (actor.charId === 'chuixiao') list[0].desc = '仅能远程攻击异房间目标（伤害1），无需瞄准；无法近战';
    if (canOpenSluice(game.ruins, actor.room)) {
      list.push({ key: 'openSluice', label: '开启泄水闸', desc: '排空本房积水，解除下一回合的泥潭预警。消耗本次行动。', typeLabel: '地图' });
    }
    if (hiddenSameRoomCount(game, actor.id) > 0) list.push({ key: 'seek', label: '找出来', desc: '找出同房间躲藏的玩家', typeLabel: '基础', targetHint: 'seek' });
    if (cd.rangedNeedsAim && !(cd.aimExemptWhenDomain && actor.char.domain === true)) {
      list.push({ key: 'aim', label: '瞄准', desc: '锁定一名玩家（远程攻击前必须瞄准）', typeLabel: '基础', targetHint: 'aim' });
    }
    list.push({ key: 'skip', label: '跳过', desc: '不做任何事', typeLabel: '基础' });
    for (const a of cd.actions || []) {
      // 今日勇者「抽取今日运势」全局仅一次：已用则卡面灰化（快照 char.fortuneUsed 为权威状态）
      const used = a.name === 'rollFortune' && actor.char.fortuneUsed === true;
      list.push({
        key: a.name, label: a.label,
        desc: used ? `${a.desc}（本局已使用）` : a.desc,
        typeLabel: '技能',
        // 'none' 表示自身技能（领域展开 / 抽取今日运势 / 强化攻击等）：不选目标、不设房间，直接确认发动
        targetHint: a.targetHint && a.targetHint !== 'none' ? a.targetHint : undefined,
        roomHint: a.roomHint,
        used,
      });
    }
    return list;
  }, [game, actor]);

  // 选中行动的合法目标（客户端提示；服务器重新校验）
  const validTargets: SnapPlayer[] = useMemo(() => {
    if (!actor || !selAction?.targetHint) return [];
    const others = game.players.filter((p) => p.alive && p.id !== actor.id);
    const cd = CHARACTERS[actor.charId] || CHARACTERS['default'];
    const hiddenOthers = others.filter((p) => p.room === actor.room && (p.hidden || p.invisible));
    switch (selAction.targetHint) {
      case 'attack': {
        const at = cd.attackType || 'both';
        const meleeOk = at !== 'ranged' && at !== 'none';
        const rangedOk = !!cd.rangedCapable && at !== 'none';
        // 无视距离（如大贱客辱骂）：任意房间的目标均可选，躲藏按 ignoreHide 口径放行
        if (cd.attackAllRooms) {
          return meleeOk ? others.filter((p) => !p.hidden || cd.ignoreHide) : [];
        }
        const sameRoom = meleeOk ? others.filter((p) => p.room === actor.room && (!p.hidden || cd.ignoreHide)) : [];
        const otherRoom = rangedOk ? others.filter((p) => p.room !== actor.room && !p.hidden) : [];
        return [...sameRoom, ...otherRoom];
      }
      case 'aim': return others.filter((p) => !p.hidden && !p.invisible);
      case 'seek': return hiddenOthers;
      case 'sameRoomPlayer': return others.filter((p) => p.room === actor.room);
      case 'anyPlayer': return others;
      case 'otherRoomPlayer': return others.filter((p) => p.room !== actor.room);
      default: return [];
    }
  }, [game, actor, selAction]);

  useEffect(() => { if (!selAction?.targetHint) setSelTarget(''); }, [selAction]);

  function resetSelection() {
    setSelAction(null);
    setSelTarget('');
    setActMsg('');
  }

  async function confirmAction() {
    if (!selAction || !myTurnId) return;
    setActMsg('');
    const action: Record<string, unknown> = { type: selAction.key };
    const needTarget = !!selAction.targetHint;
    const needRoom = !!selAction.roomHint || selAction.key === 'move';
    if (needTarget) {
      if (!selTarget) { setActMsg('请先选择目标'); return; }
      action.targetId = selTarget;
    }
    if (needRoom) {
      if (!selRoom) { setActMsg('请先点击战场中发绿光的房间'); return; }
      if (selRoom === blockedRoom) { setActMsg(`${selRoom} 泥潭封路，请选择其他房间`); return; }
      action.room = selRoom;
    }
    if (selAction.key === 'attack' && validTargets.find((t) => t.id === selTarget)?.room !== actor?.room) action.ranged = true;
    const r = await net.submitAction(lobby.code, myTurnId.playerId, myTurnId.token, action) as { ok: boolean; error?: string };
    if (!r.ok) { setActMsg(r.error || '行动失败'); return; }
    resetSelection();
  }

  function phaseText(): string {
    switch (game.phase) {
      case 'rps1': return `隐藏出拳 · 已提交 ${game.submittedIds.length}`;
      case 'rps2': return `行动排序出拳 · 子轮 ${(game.orderSub ?? 0) + 1} · 已提交 ${(game.orderSubmittedIds ?? []).length}/${(game.orderGroup ?? []).length}`;
      case 'judge': {
        const j = game.judge;
        return j ? `${j.label} · 第 ${j.round}/${j.rounds} 局 · 已出拳 ${j.submittedIds.length}/${j.submittedIds.length + j.waitingIds.length}` : '技能判定';
      }
      case 'act': return '行动阶段';
      case 'roundEnd': return '回合末结算';
      case 'over': return '游戏结束';
    }
  }

  const pendingLocalIds = myIds.filter((i) => game.players.find((p) => p.id === i.playerId)?.alive && !game.submittedIds.includes(i.playerId));
  // 二次判定（行动排序）：只有「当前子轮参与组」里的本机身份需要出拳
  const orderGroup = game.orderGroup ?? [];
  const orderSubmittedIds = game.orderSubmittedIds ?? [];
  const orderPendingLocalIds = myIds.filter((i) => orderGroup.includes(i.playerId)
    && game.players.find((p) => p.id === i.playerId)?.alive
    && !orderSubmittedIds.includes(i.playerId));
  // 技能内判定（马保国太极/五连鞭/不讲武德）：只有当前在等出拳的本机身份需要出拳
  const judge = game.judge ?? null;
  const judgePendingLocalIds = judge ? myIds.filter((i) => judge.waitingIds.includes(i.playerId)) : [];
  const livingCount = game.players.filter((p) => p.alive).length;
  const crowdedArena = game.roomIds.length > 10 || game.players.filter(p => p.alive && p.room === actor?.room).length > 6;

  // ── 沉浸牌桌派生值：弧形远端房间 / 我的房间成员 / 中央事件播报 ──
  const myRoom = me?.room ?? null;
  const farRooms = useMemo(() => {
    const rooms = game.roomIds.filter((r) => r !== myRoom);
    // 稳定排序：按房间内人数（多人的房间居中）与名称
    return rooms.slice().sort((a, b) => {
      const na = game.players.filter((p) => p.alive && p.room === a).length;
      const nb = game.players.filter((p) => p.alive && p.room === b).length;
      if (na !== nb) return nb - na;
      return a.localeCompare(b);
    });
  }, [game.roomIds, game.players, myRoom]);
  const roomMembersOf = (rid: string) => game.players.filter((p) => (p.alive || pres.deaths[p.id]) && p.room === rid);
  const myRoomMembers = myRoom ? roomMembersOf(myRoom) : [];
  const myRoomPendingIvan = myRoom ? game.deferred?.find((d) => d.kind === 'ivan' && d.room === myRoom) : undefined;
  const eventTicker = pres.ivanBoom
    ? '💥 大伊万爆炸！'
    : pres.ivanThrow
      ? '💣 大伊万投掷！'
      : pres.zoneAlert
        ? '⚔️ 范围事件！'
        : '';
  const tickerKey = pres.ivanBoom?.key ?? pres.ivanThrow?.key ?? pres.zoneAlert?.key ?? 0;

  function pickTargetOrDetail(pid: string) {
    if (selAction?.targetHint) {
      if (validTargets.some((t) => t.id === pid)) { setSelTarget(pid); return; }
      // 点击了不可选目标：明确说明原因（而非默默打开详情让玩家困惑）
      const p = game.players.find((x) => x.id === pid);
      const m = actor;
      if (p && p.alive && p.id !== m?.id && m) {
        const cd = CHARACTERS[m.charId] || CHARACTERS['default'];
        if (p.invisible) { setActMsg(`👻 ${p.name} 处于隐身状态，无法被选中`); return; }
        if (p.hidden) { setActMsg(`🙈 ${p.name} 正在躲藏：指向性攻击无法锁定（范围效果与无视躲藏的攻击仍可命中）`); return; }
        if (selAction.key === 'attack' && p.room !== m.room && !cd.rangedCapable) {
          setActMsg(`⚔ ${p.name} 在 ${p.room}：近战攻击无法触及异房间目标`); return;
        }
        if (selAction.key === 'attack' && p.room !== m.room && cd.rangedNeedsAim
          && !(cd.aimExemptWhenDomain && m.char.domain === true) && m.char.aim !== p.id) {
          setActMsg(`🎯 远程攻击需先瞄准：先使用「瞄准」锁定 ${p.name}，下回合攻击`); return;
        }
      }
    }
    setDetailId(pid);
  }

  // ── 3D 战场渲染器：WebGL 可用时默认 3D；?r=2d / localStorage / 舞台按钮可切回 2D 牌桌 ──
  // 挂载在 pickTargetOrDetail/validTargets 之后（依赖二者）。
  const [rendererMode, setRendererModeState] = useState<'3d' | '2d'>(() => preferredRenderer());
  const webglOk = useMemo(() => detectWebGL(), []);
  const [automaticCamera, setAutomaticCamera] = useState(true);
  const [lowEffects, setLowEffects] = useState(false);
  const [finaleCanvasDone, setFinaleCanvasDone] = useState(false);
  const finaleReady = game.phase === 'over' && !finaleWaiting;
  const targetablePids = useMemo(
    () => (selAction?.targetHint && myTurnId ? validTargets.map((t) => t.id) : []),
    [selAction, validTargets, myTurnId],
  );
  const roomPickMode = !!myTurnId && (!!selAction?.roomHint || selAction?.key === 'move');
  const sceneIds = useMemo(() => myIds.map(i => i.playerId), [myIds]);
  const battle3d = Battle3D({
    game,
    gameNo: lobby.gameNo,
    resync,
    playback: presApi,
    finaleReady,
    myIds: sceneIds,
    targetablePids,
    roomPickMode,
    selectedRoom: selRoom,
    blockedRoom,
    selectedPlayer: selTarget,
    reducedMotion,
    automaticCamera,
    lowEffects,
    // active 与 failed 分离：active 由渲染器偏好决定（2D 模式 → dispose 场景释放
    // raf/WebGL 上下文）；failed 是 WebGL 层面的失败（上下文丢失未恢复等）
    active: rendererMode === '3d' && webglOk,
    onPickPlayer: pickTargetOrDetail,
    onPickRoom: (rid) => setSelRoom(rid),
  });
  const use3d = rendererMode === '3d' && webglOk && !battle3d.failed;
  useEffect(() => {
    if (!finaleReady || !use3d || reducedMotion || !automaticCamera) return;
    const t = window.setTimeout(() => setFinaleCanvasDone(true), 760);
    return () => window.clearTimeout(t);
  }, [finaleReady, use3d, reducedMotion, automaticCamera, lobby.gameNo]);
  useEffect(() => { setFinaleCanvasDone(false); }, [lobby.gameNo]);
  const finaleCameraPending = finaleReady && use3d && !reducedMotion && automaticCamera && !finaleCanvasDone;
  const soundedFinale = useRef<number>();
  useEffect(() => {
    if (!finaleReady || !game.winner || soundedFinale.current === (lobby.gameNo ?? 0)) return;
    soundedFinale.current = lobby.gameNo ?? 0;
    sfx.play('victory', { major: true });
  }, [finaleReady, game.winner, lobby.gameNo]);
  const skipFinale = () => {
    presApi.skipFinaleWait();
    setFinaleCanvasDone(true);
  };
  // 房间预选：2D 牌桌无战场点击 → 保留下拉与默认预选；3D 模式走「点击战场房间」，
  // 不预填（防误确认移动到默认房间），确认按钮在选择前禁用
  useEffect(() => {
    if (use3d) return;
    if (!selRoom && game.roomIds.length > 0) setSelRoom(game.roomIds[0]);
  }, [game.roomIds, selRoom, use3d]);
  // 3D 模式下进入选房行动时清掉残留房间选择（必须显式点击战场房间）
  useEffect(() => {
    if (use3d && selAction && (selAction.roomHint || selAction.key === 'move')) setSelRoom('');
  }, [use3d, selAction]);
  function toggleRenderer() {
    const next = use3d ? '2d' : '3d';
    setRendererModeState(next);
    setPreferredRenderer(next);
    // 用户主动切回 3D：清除会话级降级标记（明确选择优先，重新开始丢失计数）
    if (next === '3d') clearSessionDegraded();
  }
  // 3D 沉浸模式：日志/发言默认收起（辅助层），可从顶栏展开
  useEffect(() => {
    if (use3d) { setLogOpen(false); setChatOpen(false); }
    else { setLogOpen(!compact && !narrow); setChatOpen(!compact && !narrow); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [use3d]);

  return (
    <div className={`tcg-app has-chat ${use3d ? 's3d-mode' : ''}`}>
      <header className="tcg-header" ref={headerRef}>
        <span className="tcg-logo">拔典</span>
        <span className="tcg-chip hide-sm">房间 {lobby.code}</span>
        <span className="tcg-chip">第 <b>{game.roundNo}</b> 回合</span>
        <span className="tcg-chip hot">{phaseText()}</span>
        <span className="tcg-chip">存活 {game.aliveCount}</span>
        {game.ruins && (
          <span className="tcg-chip ruins-weather-chip" data-weather={game.ruins.weather} role="status">
            {RUINS_WEATHER_NAME[game.ruins.weather]}
            {mud && <span className="ruins-mud-chip" data-active={mud.active}> · {mud.room} {mud.active ? '泥潭封路' : `第 ${mud.activeRound} 回合泥潭预警`}</span>}
          </span>
        )}
        {lobby.seats.some((s) => s.type === 'ai') && (
          <span className="tcg-chip" title="AI 难度（房主可在房间里调整）">
            🤖 AI {AI_LABEL[lobby.aiDifficulty || 'normal']}
          </span>
        )}
        <span className="tcg-chip hide-sm">种子 {game.seed}</span>
        <span style={{ flex: 1 }} />
        <button
          className={`tcg-btn ghost tiny ${sfxMuted ? 'off' : ''}`}
          title={sfxMuted ? '开启音效' : '关闭音效'}
          onClick={() => {
            const next = !sfxMuted;
            setSfxMuted(next);
            sfx.setMuted(next);
            if (!next) sfx.play('heal', { major: true }); // 开启时给一个确认反馈音
          }}
        >{sfxMuted ? '🔇' : '🔊'}</button>
        <button className="tcg-btn ghost tiny" onClick={() => setStatsOpen(true)}>📊 战绩</button>
        <button
          className={`tcg-btn ghost tiny ${announceOpen ? '' : 'off'} ${announceUnread > 0 ? 'has-unread' : ''}`}
          title="全局播报：所有公开动作、服务端时间与展示时长"
          aria-expanded={announceOpen}
          onClick={() => setAnnounceOpen((open) => !open)}
        >📣 播报{announceUnread > 0 ? <span className="unread-badge">{announceUnread > 99 ? '99+' : announceUnread}</span> : ''}</button>
        <button
          className={`tcg-btn ghost tiny ${logOpen ? '' : 'off'} ${logUnread > 0 ? 'has-unread' : ''}`}
          aria-expanded={logOpen}
          aria-controls="battle-log"
          onClick={() => setLogOpen((v) => !v)}
        >
          📜 日志{logUnread > 0 ? <span className="unread-badge">{logUnread > 99 ? '99+' : logUnread}</span> : ''}
        </button>
        <button className={`tcg-btn ghost tiny ${chatOpen ? '' : 'off'}`} onClick={() => setChatOpen((v) => !v)}>
          💬 发言{chat.length > 0 ? `（${chat.length}）` : ''}
        </button>
        {REPLAY_ENABLED && (
          <button className="tcg-btn ghost tiny" onClick={() => { setReplayId(lobby.replays?.[0]?.id ?? null); setReplayOpen(true); }}>🎬 回放</button>
        )}
        {isHost && game.phase === 'over' && (
          <button className="tcg-btn" onClick={() => net.restart(lobby.code, meId, myIds[0].token)}>重新开始</button>
        )}
        <button className="tcg-btn ghost" onClick={onExit}>退出房间</button>
      </header>

      {finaleReady && !finaleCameraPending && !winDismissed && (
        <div className="win-overlay" onClick={() => setWinDismissed(true)}>
          <div className={`win-modal anim-in ${game.winner ? '' : 'draw'}`} onClick={(e) => e.stopPropagation()}>
            {game.winner ? (
              <>
                {/* 终局舞台：聚光 + 一次性金色光屑（不常驻、reduced-motion 降级为静态） */}
                <span className="win-rays" aria-hidden />
                <span className="win-particles" aria-hidden>
                  {Array.from({ length: 12 }, (_, i) => (
                    <i key={i} style={{ ['--i' as string]: String(i) } as React.CSSProperties} />
                  ))}
                </span>
                <div className="win-title">🏆 胜 负 判 定</div>
                {(() => {
                  const wp = game.players.find((p) => p.id === game.winner);
                  const meta = wp ? cardMeta(wp.charId) : undefined;
                  return meta?.img ? <img className="win-art" src={meta.img} alt={wp?.charName} /> : null;
                })()}
                <h1 className="win-name">{game.players.find((p) => p.id === game.winner)?.name}</h1>
                <div className="win-sub">
                  使用「{game.players.find((p) => p.id === game.winner)?.charName}」 · HP {fmtHp(game.players.find((p) => p.id === game.winner)?.hp ?? 0)}
                </div>
                <div className="win-summary">
                  第 {game.roundNo} 回合终局 · {game.players.length - game.aliveCount}/{game.players.length} 人出局 · 最后存活 {game.aliveCount} 人
                </div>
              </>
            ) : (
              <>
                <div className="win-title">☠ 平 局</div>
                <h1 className="win-name">全员同时淘汰</h1>
                <div className="win-summary">第 {game.roundNo} 回合终局 · 无人幸存</div>
              </>
            )}
            <div className="win-btns">
              {isHost && <button className="tcg-btn" onClick={() => { setWinDismissed(true); net.restart(lobby.code, meId, myIds[0].token); }}>🔄 再来一局</button>}
              {REPLAY_ENABLED && (
                <button className="tcg-btn ghost" onClick={() => { setReplayId(lobby.replays?.[0]?.id ?? null); setReplayOpen(true); }}>🎬 观看回放</button>
              )}
              <button className="tcg-btn ghost" onClick={() => { setWinDismissed(true); setStatsOpen(true); }}>📊 本局战绩</button>
              <button className="tcg-btn ghost" onClick={onExit}>离开房间</button>
              <button className="tcg-btn ghost" onClick={() => setWinDismissed(true)}>查看战场</button>
            </div>
          </div>
        </div>
      )}
      {game.phase === 'over' && winDismissed && (
        <div className="winner-banner">
          {game.winner
            ? <>🏆 <b>{game.players.find((p) => p.id === game.winner)?.name}</b> 获胜 · 使用「{game.players.find((p) => p.id === game.winner)?.charName}」 · 第 {game.roundNo} 回合终局</>
            : '☠ 平局 · 全员同时淘汰'}
        </div>
      )}

      <div className={`tcg-main ${logOpen ? '' : 'no-log'}`}>
        {/* ── 战场主体：3D 战场（WebGL 可用时默认）或沉浸牌桌 2D 回退 ── */}
        <section className={`battlefield ${use3d ? 'bt3d-stage' : 'bt-table'} anim-in ${game.phase === 'over' ? 'is-over' : ''}`}>
          {pres.globalAnnounce && <GlobalAnnounceBanner item={pres.globalAnnounce} />}
          {(queueState.playing || queueState.depth > 0 || finaleWaiting || finaleCameraPending) && (
            <div className="battle-ctl" data-testid="battle-ctl" data-queue-depth={String(queueState.depth)} data-queue-playing={queueState.playing ? '1' : '0'}>
              <span className="bc-depth">🎬 {queueState.depth}</span>
              {[1, 2, 4].map((s) => (
                <button
                  key={s}
                  className={`bc-btn ${queueState.speed === s ? 'on' : ''}`}
                  onClick={() => presApi.setSpeed(s as 1 | 2 | 4)}
                >{s}×</button>
              ))}
              <button className="bc-btn" onClick={presApi.skipCurrent}>⏭ 跳过本段</button>
              <button className="bc-btn" onClick={presApi.skipAll}>⏹ 全部跳过</button>
              {(finaleWaiting || finaleCameraPending) && <button className="bc-btn bc-finish" onClick={skipFinale}>⏩ 直接结算</button>}
            </div>
          )}
          {(finaleWaiting || finaleCameraPending) && <div className="finale-wait-chip">⚔ 终局演出呈现中…</div>}

          {!use3d && (
            <>
          {/* 切回 3D 入口（WebGL 可用且未失败时；3D 侧按钮对称提供「2D」） */}
          {webglOk && !battle3d.failed && (
            <div className="bt3d-corner">
              <button className="tcg-btn ghost tiny" title="切换到 3D 战场" onClick={toggleRenderer}>3D</button>
            </div>
          )}
          {/* 大伊万投掷物飞行层 */}
          <IvanProjectile throwView={pres.ivanThrow} game={game} />

          {/* 弧形远端房间（我的房间在桌沿区） */}
          <div className="bt-arc">
            {farRooms.map((rid, i) => (
              <BtRoom
                key={rid}
                rid={rid}
                pos={i}
                arcLen={farRooms.length}
                game={game}
                pres={pres}
                fx={pres.fx}
                hits={pres.hits}
                heals={pres.heals}
                misses={pres.misses}
                deaths={pres.deaths}
                revives={pres.revives}
                myIds={myIds}
                selActionHint={!!selAction?.targetHint}
                validTargets={validTargets}
                pickTargetOrDetail={pickTargetOrDetail}
                interactCounts={interactCounts}
                throwAt={game.phase !== 'over' ? throwAt : undefined}
              />
            ))}
            {farRooms.length === 0 && <div className="bt-arc-empty">等待其他房间入座…</div>}
          </div>

          {/* 中央桌：出拳揭示（rps 完整 / act 收缩）+ 事件播报 + 移动横幅 */}
          <div className="bt-center">
            <RevealBoard game={game} />
            {pres.moveBanner && (
              <div className="move-banner" key={pres.moveBanner.key}>
                🚶 <b>{game.players.find((p) => p.id === pres.moveBanner?.pid)?.name || '?'}</b>
                &nbsp;{pres.moveBanner.from} → {pres.moveBanner.to}
              </div>
            )}
            {eventTicker && (
              <div className="bt-ticker" key={tickerKey}>{eventTicker}</div>
            )}
          </div>

          {/* 桌沿：我的房间区（我的卡 + 同房间玩家，目标点选与演出一致） */}
          {me && (
            <div
              data-room={me.room}
              className={`bt-mine ${myRoomMembers.some((m) => m.id === game.currentActor) ? 'zone-acting' : ''} ${pres.zoneAlert?.room === me.room ? `zone-alert zone-alert-${pres.zoneAlert?.kind}` : ''} ${pres.ivanBoom?.room === me.room ? 'zone-boom' : ''} ${myRoomPendingIvan ? 'zone-pending-ivan' : ''}`}
            >
              <div className="bt-mine-head">
                <span className="bt-mine-icon">🏠</span>
                <span>◈ {me.room} · 我的房间</span>
                <span className="zone-n">{myRoomMembers.length} 人{myRoomMembers.some((m) => m.id === game.currentActor) ? ' · 行动中' : ''}</span>
                {mud?.room === me.room && <span className="ruins-mud-chip" data-active={mud.active}>{mud.active ? '泥潭封路' : '积水预警'}</span>}
                {myRoomPendingIvan && (
                  <span className="ivan-pending bt-mine-pending" title={`大伊万预计在第 ${myRoomPendingIvan.explodeRound} 回合末爆炸（平局回合顺延）`}>
                    💣 预计第 {myRoomPendingIvan.explodeRound} 回合末爆炸
                  </span>
                )}
              </div>
              <div className="bt-mine-cards">
                {myRoomMembers.length === 0 && <div className="zone-empty">空房间</div>}
                {myRoomMembers.map((p) => (
                  <CharCardView
                    key={p.id}
                    p={p}
                    game={game}
                    isMine={myIds.some((i) => i.playerId === p.id)}
                    isTargetable={!!selAction?.targetHint && validTargets.some((t) => t.id === p.id)}
                    submitted={hasThrown(game, p.id)}
                    throwView={throwViewOf(game, p.id)}
                    fx={pres.fx[p.id]}
                    hit={pres.hits[p.id]}
                    heal={pres.heals[p.id]}
                    miss={pres.misses[p.id]}
                    death={pres.deaths[p.id]}
                    revive={pres.revives[p.id]}
                    isWinner={game.phase === 'over' && game.winner === p.id}
                    gotCount={interactCounts[p.id]?.got ?? 0}
                    onInteract={game.phase !== 'over' && p.alive && p.id !== meId ? () => throwAt(p.id, 'tomato') : undefined}
                    onClick={() => pickTargetOrDetail(p.id)}
                  />
                ))}
              </div>
              {pres.ivanBoom?.room === me.room && <span key={pres.ivanBoom?.key} className="ivan-boom-fx" aria-hidden />}
            </div>
          )}
            </>
          )}
          {use3d && (
            <>
              {battle3d.view}
              <div className="bt3d-corner">
                <button className="tcg-btn ghost tiny" title="恢复默认视角（也可拖动旋转 / 滚轮缩放）" onClick={battle3d.resetView}>⛶ 视角</button>
                <details className="bt3d-settings">
                  <summary className="tcg-btn ghost tiny">画面</summary>
                  <div className="bt3d-settings-menu">
                    <button className="tcg-btn ghost tiny" aria-pressed={automaticCamera}
                      onClick={() => setAutomaticCamera(v => !v)}>自动镜头 {automaticCamera ? '开' : '关'}</button>
                    <button className="tcg-btn ghost tiny" aria-pressed={lowEffects}
                      onClick={() => setLowEffects(v => !v)}>精简特效 {lowEffects ? '开' : '关'}</button>
                  </div>
                </details>
                <button className="tcg-btn ghost tiny" title="切换到 2D 牌桌" onClick={toggleRenderer}>2D</button>
              </div>
              <div className="bt3d-reveal-wrap"><RevealBoard game={game} /></div>
            </>
          )}
        </section>

        <aside
          id="battle-log"
          aria-hidden={!logOpen}
          className={`log-side ${logOpen ? 'log-open' : 'log-closed'}`}
        >
          <LogPanel logs={logs} onClose={() => setLogOpen(false)} />
        </aside>

        {announceOpen && <AnnounceDrawer items={announces ?? []} onClose={() => setAnnounceOpen(false)} />}

        {/* ── 我的席位 + 手牌（3D 模式：底部悬浮操作坞） ── */}
        <section className={`action-dock ddz-hand anim-in ${use3d ? ((myTurnId || game.phase === 'rps1' || (game.phase === 'rps2' && orderPendingLocalIds.length > 0) || (game.phase === 'judge' && judgePendingLocalIds.length > 0)) ? 'is-my-turn' : 'is-waiting') : ''}`}>
          <div className="hand-layout">
            <MySeat p={me} isHost={isHost} acting={game.currentActor === meId} throwView={me ? throwViewOf(game, me.id) : null} hit={pres.hits[meId]} />
            <div className="hand-main">
              <div className="dock-title">
                ⚔ 行动坞 · 手牌
                {game.phase === 'act' && (
                  myTurnId
                    ? <span className="cbadge cbadge-acting">轮到 {myTurnId.name}</span>
                    : <span className="tcg-chip">等待 {game.players.find((p) => p.id === game.currentActor)?.name || '?'} 行动…</span>
                )}
                {game.phase === 'rps1' && <span className="tcg-chip">存活 {livingCount} 人 · 全员出拳后统一揭示</span>}
                {game.phase === 'rps2' && <span className="tcg-chip">行动排序 · 子轮 {(game.orderSub ?? 0) + 1} · 仅资格者出拳（不剥夺资格）</span>}
                {game.phase === 'judge' && judge && <span className="tcg-chip">⚡ {judge.label} · 第 {judge.round}/{judge.rounds} 局 · 双方各自出拳</span>}
              </div>

              {game.phase === 'judge' && judge && (
                judgePendingLocalIds.length > 0
                  ? <ThrowPrivacy
                      myIds={judgePendingLocalIds}
                      game={game}
                      lobby={lobby}
                      stage="judge"
                      judgeLabel={judge.label}
                      judgeRound={judge.round}
                      judgeRounds={judge.rounds}
                    />
                  : <div className="privacy-veil">
                      {judge.waitingIds.length > 0
                        ? `⏳ 等待 ${namesOf(game, judge.waitingIds)} 出拳（${judge.label} · 第 ${judge.round}/${judge.rounds} 局，提交期间保密）…`
                        : `✅ 本机身份已出拳，等待${judge.label}判定结果…`}
                    </div>
              )}

              {game.phase === 'rps2' && (
                orderPendingLocalIds.length > 0
                  ? <ThrowPrivacy myIds={orderPendingLocalIds} game={game} lobby={lobby} stage="rps2" />
                  : <div className="privacy-veil">
                      {(() => {
                        const rest = orderGroup.filter((id) => !orderSubmittedIds.includes(id));
                        return rest.length > 0
                          ? `⏳ 等待 ${namesOf(game, rest)} 出拳（排序判定，输者先动；领域与角色判定不参与）…`
                          : '✅ 本机身份已完成排序出拳，等待判定结果…';
                      })()}
                    </div>
              )}

              {game.phase === 'rps1' && (
                pendingLocalIds.length > 0
                  ? <ThrowPrivacy myIds={pendingLocalIds} game={game} lobby={lobby} />
                  : <div className="privacy-veil">✅ 本机身份全部提交完毕（已提交 {game.submittedIds.length} 人，拳种保密）…</div>
              )}

              {game.phase === 'act' && myTurnId && (
                <>
                  {(() => {
                    const cur = myIds.find((i) => i.playerId === myTurnId.playerId);
                    const p = cur ? game.players.find((x) => x.id === cur.playerId) : null;
                    if (!p) return null;
                    const cd = CHARACTERS[p.charId] || CHARACTERS['default'];
                    if (!cd.rangedNeedsAim) return null;
                    const exempt = cd.aimExemptWhenDomain && p.char.domain === true;
                    const aimId = p.char.aim as string | undefined;
                    const aimName = aimId ? game.players.find((x) => x.id === aimId)?.name : null;
                    return (
                      <div className={`aim-bar ${exempt || aimName ? 'ok' : 'need'}`}>
                        {exempt
                          ? '✨ 领域生效：远程攻击免瞄准'
                          : aimName
                            ? `🎯 当前瞄准：${aimName}（远程攻击将消耗瞄准）`
                            : '🎯 该角色远程攻击需先瞄准：选「瞄准」卡锁定目标，下回合再攻击'}
                      </div>
                    );
                  })()}
                  <div className="scard-row hand-fan">
                    {options.map((o) => (
                      <button
                        key={o.key}
                        className={`scard ${selAction?.key === o.key ? 'selected' : ''} ${o.used ? 'is-used' : ''}`}
                        disabled={o.used}
                        onClick={() => { setSelAction(o); setActMsg(''); }}
                      >
                        <div className="scard-head">
                          <span className="scard-name">{o.label}</span>
                          <span className="scard-type">{o.typeLabel}</span>
                        </div>
                        <div className="scard-desc">{o.desc.length > 44 ? o.desc.slice(0, 44) + '…' : o.desc}</div>
                        <div className="scard-need">{o.used ? '🚫 本局已使用' : o.targetHint ? '🎯 需选择目标' : o.roomHint ? '🗺️ 需选择房间' : o.key === 'milk' ? '🥛 嘲讽' : ''}</div>
                      </button>
                    ))}
                  </div>

                  {selAction && (
                    <div className="confirm-bar">
                      <span>已选 <b>【{selAction.label}】</b></span>
                      {selAction.targetHint && (
                        <span>
                          目标：
                          <b className="cb-target">
                            {selTarget ? game.players.find((p) => p.id === selTarget)?.name : '（点击战场高亮卡牌）'}
                          </b>
                        </span>
                      )}
                      {use3d && crowdedArena && selAction.targetHint && validTargets.length > 0 && (
                        <select aria-label="目标玩家" value={selTarget} onChange={e => setSelTarget(e.target.value)}>
                          <option value="">选择目标玩家</option>
                          {validTargets.map(p => <option key={p.id} value={p.id}>{p.name} · {p.room}</option>)}
                        </select>
                      )}
                      {(selAction.roomHint || selAction.key === 'move') && (use3d && !crowdedArena ? (
                        // 3D：直接点击战场中发绿光的房间（石台绿光高亮），不再依赖下拉框
                        <span className="room-pick-hint">
                          {selRoom
                            ? <>已选房间 <b>{selRoom}</b> · 点击其他发绿光房间可更改</>
                            : '🗺️ 点击战场中发绿光的房间'}
                        </span>
                      ) : (
                        <select aria-label="目标房间" value={selRoom} onChange={(e) => setSelRoom(e.target.value)}>
                          {use3d && <option value="">选择目标房间</option>}
                          {game.roomIds.map((r) => (
                            <option key={r} value={r} disabled={r === blockedRoom}>
                              {r}（{game.players.filter((p) => p.alive && p.room === r).map((p) => p.name).join('、') || '空'}{r === blockedRoom ? ' · 泥潭封路' : ''}）
                            </option>
                          ))}
                        </select>
                      ))}
                      {(() => {
                        if (selAction.key !== 'attack' || !selTarget || !actor) return null;
                        const cd = CHARACTERS[actor.charId] || CHARACTERS['default'];
                        const tgt = game.players.find((x) => x.id === selTarget);
                        if (!tgt || !cd.rangedNeedsAim || tgt.room === actor.room) return null;
                        if (cd.aimExemptWhenDomain && actor.char.domain === true) return null;
                        if (actor.char.aim === selTarget) return null;
                        return (
                          <span className="aim-warn">⚠ 远程攻击需先瞄准
                            <button className="tcg-btn" style={{ padding: '3px 10px', fontSize: 12, marginLeft: 6 }}
                              onClick={async () => {
                                const r = await net.submitAction(lobby.code, myTurnId!.playerId, myTurnId!.token, { type: 'aim', targetId: selTarget }) as { ok: boolean; error?: string };
                                if (!r.ok) setActMsg(r.error || '瞄准失败'); else resetSelection();
                              }}>一键瞄准该目标</button>
                          </span>
                        );
                      })()}
                      {blockedRoom && <span className="ruins-mud-chip" data-active="true">{blockedRoom} 泥潭封路，下回合恢复</span>}
                      <button className="tcg-btn" disabled={(!!selAction.targetHint && !selTarget) || ((selAction.roomHint || selAction.key === 'move') && (!selRoom || selRoom === blockedRoom))} onClick={confirmAction}>确认发动</button>
                      <button className="tcg-btn ghost" onClick={resetSelection}>取消</button>
                      {actMsg && <span className="error-text">{actMsg}</span>}
                    </div>
                  )}
                  {!selAction && <div className="confirm-bar soft">
                    <span className="tcg-chip">🃏 点击下方手牌选择行动；需要目标时，战场上的可选目标会发绿光</span>
                  </div>}
                </>
              )}

              {game.phase === 'act' && !myTurnId && (
                <div className="privacy-veil">
                  ⏳ <b>{game.players.find((p) => p.id === game.currentActor)?.name}</b> 正在行动…
                  <div style={{ textAlign: 'left', marginTop: 8 }}>
                    {game.queue.map((pid, i) => {
                      const p = game.players.find((x) => x.id === pid);
                      if (!p) return null;
                      return <span key={pid} className="tcg-chip" style={{ margin: 2, opacity: i < game.actIndex ? 0.45 : 1 }}>{p.name}</span>;
                    })}
                  </div>
                </div>
              )}

              {game.phase === 'roundEnd' && <div className="privacy-veil">💥 回合末结算中（延迟事件）…</div>}
              {game.phase === 'over' && (
                <div className="privacy-veil">
                  🏁 对局结束
                  <div style={{ marginTop: 8, display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                    {onBackToLobby && <button className="tcg-btn" onClick={onBackToLobby}>返回房间大厅</button>}
                    <button className="tcg-btn ghost" onClick={onExit}>退出房间</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {detailPlayer && (
        <CardDetail
          p={detailPlayer}
          onClose={() => setDetailId(null)}
          canKick={isHost && detailPlayer.id !== meId && detailPlayer.alive}
          onKick={() => kickPlayer(detailPlayer.id, detailPlayer.name)}
          stats={game.stats?.[detailPlayer.id]}
          gotCount={interactCounts[detailPlayer.id]?.got ?? 0}
          onInteract={game.phase !== 'over' && detailPlayer.alive && detailPlayer.id !== meId
            ? (kind) => throwAt(detailPlayer.id, kind)
            : undefined}
        />
      )}

      <InteractFx interactions={interactions} />

      {statsOpen && (
        <StatsPanel
          game={game}
          meId={meId}
          counts={interactCounts}
          onClose={() => setStatsOpen(false)}
        />
      )}

      {replayOpen && (
        <ReplayViewer
          code={lobby.code}
          autoOpenId={replayId}
          onClose={() => setReplayOpen(false)}
        />
      )}

      {chatOpen && (
        <ChatDock
          chat={chat}
          chatText={chatText}
          setChatText={setChatText}
          onSend={sendChat}
          onClose={() => setChatOpen(false)}
        />
      )}
    </div>
  );
}

/** 底部常驻局内发言（实时滚动；横屏默认收起，由顶栏「💬 发言」展开） */
function ChatDock({ chat, chatText, setChatText, onSend, onClose }: {
  chat: { name: string; text: string; ts: number }[];
  chatText: string;
  setChatText: (v: string) => void;
  onSend: () => void;
  onClose: () => void;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight;
  }, [chat.length]);
  return (
    <div className="chat-dock">
      <div className="chat-dock-head">
        <span>💬 局内发言{chat.length > 0 ? `（${chat.length}）` : ''}</span>
        <button className="tcg-btn ghost tiny" onClick={onClose}>收起 ▼</button>
      </div>
      <div className="chat-dock-log" ref={boxRef}>
        {chat.length === 0 && <div className="muted">还没有发言，打个招呼或嘲讽一下</div>}
        {chat.map((m, i) => (
          <div key={i} className="chat-line"><b>{m.name}</b>：{m.text}</div>
        ))}
      </div>
      <div className="chat-dock-input">
        <input
          value={chatText}
          onChange={(e) => setChatText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') onSend(); }}
          placeholder="输入发言，回车发送…"
          maxLength={200}
        />
        <button className="tcg-btn" onClick={onSend}>发送</button>
      </div>
    </div>
  );
}

function hiddenSameRoomCount(game: GameSnapshot, meId: string): number {
  const me = game.players.find((p) => p.id === meId);
  if (!me) return 0;
  return game.players.filter((p) => p.alive && p.id !== meId && p.room === me.room && p.hidden).length;
}

// ── 出拳揭示数据 ─────────────────────────────────────────

export interface ThrowView {
  t: string;
  result: 'win' | 'lose' | 'tie';
}

/** 该玩家在「最近一次已揭示子轮」中的出拳与胜负结果；提交阶段返回 null（不泄露） */
function throwViewOf(game: GameSnapshot, pid: string): ThrowView | null {
  const rv: RevealInfo | null | undefined = game.reveal;
  if (!rv || !rv.throws[pid]) return null;
  const result: ThrowView['result'] = rv.winners.includes(pid) ? 'win' : rv.losers.includes(pid) ? 'lose' : 'tie';
  return { t: rv.throws[pid], result };
}

/** 该玩家在当前出拳阶段是否已提交（rps1 全员出拳 / rps2 当前排序子轮） */
function hasThrown(game: GameSnapshot, pid: string): boolean {
  if (game.phase === 'rps2') {
    return (game.orderGroup ?? []).includes(pid) && (game.orderSubmittedIds ?? []).includes(pid);
  }
  if (game.phase === 'judge') {
    return (game.judge?.submittedIds ?? []).includes(pid);
  }
  return game.phase === 'rps1' && game.submittedIds.includes(pid);
}

function namesOf(game: GameSnapshot, ids: string[]): string {
  return ids.map((id) => game.players.find((p) => p.id === id)?.name || '?').join('、');
}

function verdictText(game: GameSnapshot, rv: RevealInfo): string {
  // 二次判定（行动排序）：只决定先后，不剥夺资格；领域不参与
  if (rv.stage === 'rps2') {
    switch (rv.outcome) {
      case 'cycle': return '三人循环 → 同组重新出拳（排序内部重判，不消耗回合）';
      case 'alltie': return '同拳平局 → 同组重新出拳（排序内部重判，不消耗回合）';
      case 'tieWin': return `${namesOf(game, rv.winners)} 领域判胜 → 其余优先行动`;
      default: {
        const w = namesOf(game, rv.winners);
        const l = namesOf(game, rv.losers);
        return l ? `${w} 胜出 → ${l} 优先行动` : `${w} 胜出`;
      }
    }
  }
  switch (rv.outcome) {
    case 'cycle': return '三人循环 → 平局回合，下回合全员重新出拳';
    case 'alltie': return '全员同拳平局 → 平局回合，下回合重新出拳';
    case 'tieWin': return `领域生效：${namesOf(game, rv.winners)} 平局判胜`;
    default: {
      const w = namesOf(game, rv.winners);
      const l = rv.losers.length > 0 ? `${namesOf(game, rv.losers)} 无资格` : '';
      return `${w} 获得行动资格${l ? `；${l}` : ''}`;
    }
  }
}

// ── 出拳揭示台（中央牌桌，全员可见） ─────────────────────

function RevealBoard({ game }: { game: GameSnapshot }) {
  const rv: RevealInfo | null = game.reveal ?? null;
  const alive = game.players.filter((p) => p.alive);
  const isOrder = game.phase === 'rps2';
  /** rps2：只有当前排序子轮的参与组出拳；rps1：全员出拳 */
  const orderGroupAlive = (game.orderGroup ?? []).map((id) => game.players.find((p) => p.id === id)).filter((p): p is SnapPlayer => !!p && p.alive);
  const waitingPool = isOrder ? orderGroupAlive : alive;
  const submittedSet = isOrder ? (game.orderSubmittedIds ?? []) : game.submittedIds;
  const waiting = game.phase === 'rps1' || isOrder;
  const submittedCount = waitingPool.filter((p) => submittedSet.includes(p.id)).length;
  // 行动阶段：判定已完成，揭示台收缩为紧凑状态条（把空间还给战场），保留判定结果与出牌顺序
  const compact = game.phase === 'act' && !waiting;

  // 按玩家座次稳定排序（只显示真正出了拳的人，含判定后已淘汰者）
  const threw: { p: SnapPlayer; t: string; result: ThrowView['result'] }[] = [];
  if (rv) {
    for (const p of game.players) {
      const v = throwViewOf(game, p.id);
      if (v) threw.push({ p, t: v.t, result: v.result });
    }
  }

  // ── 紧凑模式：单行状态条（判定结果 + 出牌顺序） ──
  if (compact) {
    const ord: RevealInfo | null = game.orderReveal ?? null;
    return (
      <div className={`reveal-board compact ${rv ? 'has-reveal' : ''}`}>
        <div className="rb-compact-row">
          <span className="rb-title">🎴 判定</span>
          {rv && <span className="rb-compact-verdict">{verdictText(game, rv)}</span>}
          {game.queue.length > 0 && (
            <span className="rb-order inline">
              {game.queue.map((pid, i) => {
                const p = game.players.find((x) => x.id === pid);
                if (!p) return null;
                const cls = i < game.actIndex ? 'done' : i === game.actIndex ? 'now' : '';
                return <span key={pid} className={`rb-order-chip ${cls}`}>{p.name}</span>;
              })}
            </span>
          )}
        </div>
        {ord && (
          <div className="rb-compact-row rb-compact-order">
            <span className="rb-title">🔀 排序</span>
            <span className="rb-compact-verdict">{verdictText(game, ord)}</span>
            <span className="rb-order inline">
              {Object.entries(ord.throws).map(([pid, t]) => {
                const p = game.players.find((x) => x.id === pid);
                const win = ord.winners.includes(pid);
                return (
                  <span key={pid} className={`rb-order-chip ${win ? 'done' : 'now'}`} title={`${p?.name ?? pid} 出了${THROW_LABEL[t] ?? t}`}>
                    {p?.name ?? pid} {THROW_ICON[t] ?? ''}
                  </span>
                );
              })}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`reveal-board ${rv ? 'has-reveal' : ''}`}>
      <div className="rb-head">
        <span className="rb-title">🎴 出拳揭示</span>
        {waiting ? (
          <span className="rb-stat">
            {isOrder
              ? `行动排序 · 子轮 ${(game.orderSub ?? 0) + 1} · 已出拳 ${submittedCount}/${waitingPool.length}（提交期间保密）`
              : `已出拳 ${submittedCount}/${waitingPool.length}（提交期间保密）`}
          </span>
        ) : rv ? (
          <span className="rb-stat">{rv.stage === 'rps1' ? '初次判定' : `排序判定 · 子轮 ${rv.sub}`}</span>
        ) : (
          <span className="rb-stat">等待判定</span>
        )}
      </div>

      {waiting && (
        <div className="rb-waiting">
          {waitingPool.map((p) => {
            const ok = submittedSet.includes(p.id);
            return (
              <span key={p.id} className={`rb-wait ${ok ? 'done' : ''}`}>
                {ok ? '🎴 已出拳' : '⏳ 待出拳'} · {p.name}
              </span>
            );
          })}
        </div>
      )}

      {rv ? (
        <>
          <div className={`rb-cards ${waiting ? 'rb-cards-prev' : ''}`}>
            {threw.map(({ p, t, result }) => (
              <div key={p.id} className={`rb-card rc-${result}`} title={`${p.name} 出了${THROW_LABEL[t]}`}>
                <span className="rb-icon">{THROW_ICON[t]}</span>
                <span className="rb-name">{p.name}</span>
                <span className="rb-tag">{result === 'win' ? '胜' : result === 'lose' ? '负' : '平'}</span>
              </div>
            ))}
          </div>
          <div className="rb-verdict">
            <span className="rb-verdict-label">{waiting ? '上一轮判定' : '判定结果'}</span>
            {verdictText(game, rv)}
          </div>
        </>
      ) : (
        <div className="rb-hint">
          所有存活玩家提交出拳后统一揭示：每个人都能看到彼此出了什么，提交期间谁也无法偷看（不破坏公平性）。
        </div>
      )}

      {/* 平局（同拳/三人循环）现为独立回合：judgeRecords 每回合至多一条 rps1 记录，
          原「本轮判定记录」多子轮历史条已无存在场景，随平局重判机制一并移除 */}
    </div>
  );
}

// ── 弧形远端房间（沉浸牌桌：地形图腾 + 房间成员卡 + 状态聚焦） ──

const ROOM_TOTEM: Record<string, string> = { R1: '🏔', R2: '🌲', R3: '🏘', R4: '🏰', R5: '🌋', R6: '🌊' };

function BtRoom({ rid, pos, arcLen, game, pres, myIds, selActionHint, validTargets, pickTargetOrDetail, interactCounts, throwAt, fx, hits, heals, misses, deaths, revives }: {
  rid: string;
  /** 弧形位置（0..n），用于错落变换 */
  pos: number;
  /** 弧形房间总数（错落几何用） */
  arcLen: number;
  game: GameSnapshot;
  pres: PresentationState;
  myIds: { playerId: string }[];
  selActionHint: boolean;
  validTargets: SnapPlayer[];
  pickTargetOrDetail: (pid: string) => void;
  interactCounts: Record<string, { given: number; got: number }>;
  throwAt?: (targetId: string, kind: 'tomato') => void;
  fx: Record<string, FxView>;
  hits: Record<string, HitView>;
  heals: Record<string, HealView>;
  misses: Record<string, { key: number; sourceId?: string }>;
  deaths: Record<string, DeathView>;
  revives: Record<string, ReviveView>;
}) {
  const members = game.players.filter((p) => (p.alive || !!pres.deaths[p.id]) && p.room === rid);
  const hasActor = members.some((m) => m.id === game.currentActor);
  const alertHere = pres.zoneAlert?.room === rid;
  const boomHere = pres.ivanBoom?.room === rid;
  const pendingIvan = game.deferred?.find((d) => d.kind === 'ivan' && d.room === rid);
  const mud = game.ruins?.mud?.room === rid ? game.ruins.mud : null;
  const isWinnerRoom = game.phase === 'over' && game.winner && members.some((m) => m.id === game.winner);
  // 弧形错落：两侧房间略微下沉（中轴最高）
  const mid = (arcLen - 1) / 2;
  const off = Math.abs(pos - mid);
  const drop = off * 14;
  return (
    <div
      data-room={rid}
      style={{ ['--bt-drop' as string]: `${drop}px` }}
      className={`bt-room ${members.length === 0 ? 'empty' : ''} ${hasActor ? 'zone-acting' : ''} ${alertHere ? `zone-alert zone-alert-${pres.zoneAlert?.kind}` : ''} ${boomHere ? 'zone-boom' : ''} ${pendingIvan ? 'zone-pending-ivan' : ''} ${isWinnerRoom ? 'zone-winner' : ''}`}
    >
      <div className="bt-room-head">
        <span className="bt-room-icon">{ROOM_TOTEM[rid] ?? '◈'}</span>
        <span className="bt-room-name">◈ {rid}</span>
        <span className="zone-n">{members.length > 0 ? `${members.length} 人${hasActor ? ' · 行动中' : ''}` : '空房间'}</span>
        {mud && <span className="ruins-mud-chip" data-active={mud.active}>{mud.active ? '泥潭封路' : '积水预警'}</span>}
      </div>
      <div className="bt-room-cards">
        {members.length === 0 && <div className="zone-empty">{pendingIvan ? '💣 待爆炸' : '空房间'}</div>}
        {members.map((p) => (
          <CharCardView
            key={p.id}
            p={p}
            game={game}
            isMine={myIds.some((i) => i.playerId === p.id)}
            isTargetable={selActionHint && validTargets.some((t) => t.id === p.id)}
            submitted={hasThrown(game, p.id)}
            throwView={throwViewOf(game, p.id)}
            fx={fx[p.id]}
            hit={hits[p.id]}
            heal={heals[p.id]}
            miss={misses[p.id]}
            death={deaths[p.id]}
            revive={revives[p.id]}
            isWinner={game.phase === 'over' && game.winner === p.id}
            gotCount={interactCounts[p.id]?.got ?? 0}
            onInteract={throwAt && p.alive && !myIds.some((i) => i.playerId === p.id) ? () => throwAt(p.id, 'tomato') : undefined}
            onClick={() => pickTargetOrDetail(p.id)}
          />
        ))}
      </div>
      {pendingIvan && (
        <span className="ivan-pending" title={`大伊万预计在第 ${pendingIvan.explodeRound} 回合末爆炸（平局回合顺延）`}>
          💣 预计第 {pendingIvan.explodeRound} 回合末爆炸
        </span>
      )}
      {boomHere && <span key={pres.ivanBoom?.key} className="ivan-boom-fx" aria-hidden />}
    </div>
  );
}

// ── 我的席位（底部手牌左侧） ───────────────────────────

function MySeat({ p, isHost, acting, throwView, hit }: { p?: SnapPlayer; isHost: boolean; acting: boolean; throwView: ThrowView | null; hit?: HitView }) {
  if (!p) return <div className="my-seat is-empty">未入座</div>;
  const meta = cardMeta(p.charId);
  return (
    <div className={`my-seat ${p.alive ? '' : 'is-dead'} ${acting ? 'is-acting' : ''} ${hit && p.alive ? 'seat-hit' : ''}`} data-pid={p.id}>
      <div className="ms-art">
        {meta?.img ? <img src={meta.img} alt={p.charName} /> : <span>拔</span>}
        {throwView && p.alive && (
          <span className={`ms-throw t-${throwView.t}`} title={`你出了${THROW_LABEL[throwView.t]}`}>
            {THROW_ICON[throwView.t]}
          </span>
        )}
      </div>
      <div className="ms-meta">
        <div className="ms-name">{p.name}{isHost && <span className="seat-tag">房主</span>}</div>
        <div className="ms-char">{p.charName}</div>
        <div className="ms-hp">❤ {fmtHp(p.hp)}/{fmtHp(p.maxHp)} · 📍{p.room}</div>
        {p.alive && p.char?.domain === true && <div className="ms-domain">✨ 领域生效中</div>}
        {!p.alive && <div className="ms-dead">已淘汰</div>}
      </div>
      {hit && p.alive && <span className="dmg-float" key={hit.key}>-{fmtHp(hit.amount)}</span>}
    </div>
  );
}

// ── 角色卡（游戏王风卡面 + 动态数据 + 结构化事件演出） ─────────

const FX_ICON: Record<string, string> = {
  attack: '⚔️', heal: '💊', move: '🚶', milk: '🥛', skill: '✨',
  aim: '🎯', hide: '🙈', seek: '🔍', skip: '⏭️',
};

function CharCardView({ p, game, isMine, isTargetable, submitted, throwView, fx, hit, heal, miss, death, revive, isWinner, gotCount, onInteract, onClick }: {
  p: SnapPlayer;
  game: GameSnapshot;
  isMine: boolean;
  isTargetable: boolean;
  submitted: boolean;
  throwView: ThrowView | null;
  fx?: FxView;
  hit?: HitView;
  heal?: HealView;
  miss?: { key: number; sourceId?: string };
  death?: DeathView;
  revive?: ReviveView;
  /** 终局胜者（金色光环 + 皇冠） */
  isWinner?: boolean;
  /** 局内小互动（丢番茄）：卡面快捷按钮 + 被砸计数 */
  gotCount?: number;
  onInteract?: () => void;
  onClick: () => void;
}) {
  const meta = cardMeta(p.charId);
  const acting = game.currentActor === p.id;
  const dead = !p.alive;
  const dying = !!death;
  const cls = [
    'ccard',
    dead ? 'is-dead' : '',
    dying ? 'is-dying' : '',
    acting && !dead ? 'is-acting' : '',
    isTargetable ? 'is-targetable clickable' : '',
    isMine ? 'is-mine' : '',
    hit ? 'flash-dmg' : '',
    heal ? 'heal-glow' : '',
    throwView ? 'has-throw' : '',
    isWinner ? 'is-winner' : '',
  ].filter(Boolean).join(' ');
  // HP 条（真实快照值；CSS 过渡延迟让斩击先落下、血条随后平滑变化）
  const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));

  return (
    <div className={cls} data-pid={p.id} onClick={onClick} title={`${p.name} · ${p.charName}（点击查看卡牌详情）`}>
      <div className="ccard-frame">
        <div className="ccard-art">
          {meta?.img ? <img src={meta.img} alt={p.charName} /> : <div className="ccard-art-ph">拔</div>}
          {throwView && !dead && (
            <span className={`card-throw rv-${throwView.result}`} title={`出了${THROW_LABEL[throwView.t]}`}>
              <span className="ct-icon">{THROW_ICON[throwView.t]}</span>
              <span className="ct-tag">{throwView.result === 'win' ? '胜' : throwView.result === 'lose' ? '负' : '平'}</span>
            </span>
          )}
        </div>
        <div className="ccard-plate">
          <span className="ccard-name">{p.name}</span>
          <span className="ccard-no">{meta?.no || '--'}</span>
        </div>
        <div className="ccard-stats">
          <span className="ccard-hp">❤ {fmtHp(p.hp)}/{fmtHp(p.maxHp)}</span>
          <span className="ccard-atk">⚔ {atkOf(p)}</span>
        </div>
        <div className={`ccard-hpbar ${dead ? 'empty' : ''}`} aria-hidden>
          <div className={`ccard-hpbar-fill ${heal ? 'rising' : ''}`} style={{ width: `${hpPct}%` }} />
        </div>
      </div>
      <div className="ccard-badges">
        {acting && !dead && <span className="cbadge cbadge-acting">行动中</span>}
        {isMine && <span className="cbadge cbadge-mine">我</span>}
        {isWinner && <span className="cbadge cbadge-winner">👑 胜者</span>}
        {submitted && !dead && !throwView && <span className="cbadge cbadge-submitted">已出拳</span>}
        {!dead && typeof p.char.livesLeft === 'number' && (p.char.livesLeft as number) > 1 && (
          <span className="cbadge cbadge-lives">💫 {p.char.livesLeft} 命</span>
        )}
        {p.hidden && !dead && <span className="cbadge cbadge-hide">🙈 躲藏</span>}
        {p.invisible && !dead && <span className="cbadge cbadge-hide">👻 隐身</span>}
        {!!gotCount && <span className="ccard-got" title={`被丢了 ${gotCount} 次`}>🍅{gotCount}</span>}
      </div>
      {onInteract && !dead && (
        <button
          className="ccard-tomato"
          title="丢番茄（纯娱乐，不影响对局）"
          onClick={(e) => { e.stopPropagation(); onInteract(); }}
        >🍅</button>
      )}

      {/* ── 演出叠加层（全部 key=事件 seq：同类事件重复触发会重播动画） ── */}
      {hit && (
        <span className="hitcut" key={`hc-${hit.key}`} data-testid="hitcut">
          <span className={`hitcut-slash ${hit.lethal ? 'lethal' : ''}`} />
          <span className="hitcut-flash" />
          {hit.segment && hit.segment.total > 1 && (
            <span className="hitcut-seg">{hit.segment.index}/{hit.segment.total}段</span>
          )}
        </span>
      )}
      {hit && (
        <span className={`dmg-float ${hit.lethal ? 'lethal' : ''}`} key={`df-${hit.key}`}>
          -{fmtHp(hit.amount)}
        </span>
      )}
      {heal && (
        <>
          <span className="healfx" key={`hl-${heal.key}`} data-testid="healfx">
            <span className="healfx-icon">✚</span>
          </span>
          {typeof heal.amount === 'number' && heal.amount > 0 && (
            <span className="heal-float" key={`hf-${heal.key}`}>+{fmtHp(heal.amount)}</span>
          )}
        </>
      )}
      {miss && !dead && (
        <span className="miss-float" key={`ms-${miss.key}`}>未命中</span>
      )}
      {revive && (
        <span className="revive-burst" key={`rv-${revive.key}`}>💫 {revive.livesLeft} 命复活</span>
      )}
      {death && (
        <span className="death-stamp" key={`dt-${death.key}`}>💀 淘汰</span>
      )}
      {fx && !dead && (
        <span className={`fx-anim fx-${fx.kind}`} key={`fx-${fx.key}`}>
          <span className="fx-icon">{FX_ICON[fx.kind] || '✨'}</span>
        </span>
      )}
    </div>
  );
}

// ── 卡牌详情弹层 ─────────────────────────────────────────

function CardDetail({ p, onClose, canKick, onKick, stats, onInteract, gotCount }: {
  p: SnapPlayer;
  onClose: () => void;
  canKick?: boolean;
  onKick?: () => void;
  stats?: PlayerStats;
  onInteract?: (kind: InteractionKind) => void;
  gotCount?: number;
}) {
  const meta = cardMeta(p.charId);
  return (
    <div className="card-detail" onClick={onClose}>
      <div className="card-detail-inner" onClick={(e) => e.stopPropagation()}>
        {meta?.img && <img src={meta.img} alt={p.charName} />}
        <h3>{meta ? `No.${meta.no} · ${p.charName}` : p.charName}</h3>
        <div className="cd-skills">{meta?.skills || '无特殊技能'}</div>
        <div className="cd-mech">{meta?.mech || '无被动（原稿：未选上角色者默认此角色）。血量3，攻击1。'}</div>
        {meta?.quote && <div className="cd-quote">「{meta.quote}」</div>}
        <div style={{ marginTop: 12, fontSize: 13, color: '#6b5a3a' }}>
          当前状态：HP {fmtHp(p.hp)}/{fmtHp(p.maxHp)} · 房间 {p.room} · {p.alive ? (p.hidden ? '躲藏中' : p.invisible ? '隐身中' : '存活') : '已淘汰'}
        </div>
        {p.char?.domain === true && p.alive && (
          <div className="cd-domain">✨ 领域生效中：判定平局算其胜（持续保留，直至被其他领域覆盖）</div>
        )}
        {stats && (
          <div className="cd-stats">
            <span>🎴 出拳胜/负/平 <b>{stats.throwWin}/{stats.throwLose}/{stats.throwTie}</b></span>
            <span>⚔ 造成伤害 <b>{fmtHp(stats.damageDealt)}</b></span>
            <span>🛡 承受伤害 <b>{fmtHp(stats.damageTaken)}</b></span>
            <span>💀 击杀 <b>{stats.kills}</b></span>
            <span>🎬 行动 <b>{stats.actions}</b></span>
            <span>🕯 存活回合 <b>{stats.roundsAlive}</b></span>
            {!!gotCount && <span>🍅 被丢 <b>{gotCount}</b> 次</span>}
          </div>
        )}
        {onInteract && (
          <div className="cd-interact">
            <span className="cd-interact-label">局内小互动（不影响对局）</span>
            <div className="cd-interact-row">
              {(['tomato', 'egg', 'flower'] as InteractionKind[]).map((k) => (
                <button key={k} className="tcg-btn ghost tiny" onClick={() => onInteract(k)}>
                  {INTERACT_ICON[k]} {INTERACT_NAME[k]}
                </button>
              ))}
            </div>
          </div>
        )}
        <button className="tcg-btn" style={{ marginTop: 12, width: '100%' }} onClick={onClose}>关闭</button>
        {canKick && onKick && (
          <button className="tcg-btn danger" style={{ marginTop: 8, width: '100%' }} onClick={onKick}>⚖ 房主踢出该玩家</button>
        )}
      </div>
    </div>
  );
}

// ── 隐藏出拳（交设备遮罩，卡背式选择） ────────────────────

export function ThrowPrivacy({ myIds, game, lobby, stage = 'rps1', judgeLabel, judgeRound, judgeRounds }: {
  myIds: { playerId: string; name: string; token: string }[];
  game: GameSnapshot;
  lobby: LobbyState;
  /** rps1=回合判定；rps2=行动排序（二次判定）；judge=技能内判定（太极/五连鞭/不讲武德） */
  stage?: 'rps1' | 'rps2' | 'judge';
  judgeLabel?: string;
  judgeRound?: number;
  judgeRounds?: number;
}) {
  // 用 playerId 而不是数组下标追踪当前出拳身份：每次提交后该身份会从 myIds 中移除，
  // 数组会收缩。若用下标（旧实现），一旦「选中的下标 >= 新长度」，渲染里读 me.name 就会
  // 抛 TypeError —— React 会卸载整棵树，表现为「所有面板突然全部消失」。
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const isOrder = stage === 'rps2';
  const isSkill = stage === 'judge';
  const veilTitle = isSkill
    ? `⚡ ${judgeLabel ?? '技能判定'}（第 ${judgeRound ?? 1}/${judgeRounds ?? 1} 局）— 以下身份还未出拳`
    : isOrder
      ? '🔀 行动排序出拳（二次判定）— 以下身份还未出拳'
      : '🎲 隐藏出拳阶段 — 以下身份还未出拳';
  const me = activeId ? myIds.find((i) => i.playerId === activeId) ?? null : null;

  // 选中的身份已不在待出拳名单里（自己已提交 / 阶段推进）→ 回到选择遮罩
  useEffect(() => {
    if (activeId && !myIds.some((i) => i.playerId === activeId)) {
      setActiveId(null);
      setError('');
    }
  }, [activeId, myIds]);

  if (!me) {
    return (
      <div className="privacy-veil">
        <p>{veilTitle}</p>
        <div className="pv-names" style={{ margin: '8px 0', display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          {myIds.map((i) => <span key={i.playerId} className="pv-name" style={{ fontSize: 14 }}>{i.name}</span>)}
        </div>
        <p className="pv-hint tcg-chip" style={{ display: 'inline-block' }}>为防止偷看，请依次传递设备，由本人亲自出拳</p>
        <div className="pv-actions" style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          {myIds.map((i) => (
            <button key={i.playerId} className="tcg-btn" onClick={() => setActiveId(i.playerId)}>
              我是 {i.name}，开始出拳
            </button>
          ))}
        </div>
      </div>
    );
  }

  const p = game.players.find((x) => x.id === me.playerId);
  // 闭包里用局部常量：避免 await 期间外部状态变化导致取到已失效的身份
  const { playerId: mePlayerId, token: meToken, name: meName } = me;

  async function throwIt(t: string) {
    setError('');
    try {
      const r = await net.submitThrow(lobby.code, mePlayerId, meToken, t) as { ok: boolean; error?: string };
      if (!r.ok) { setError(r.error || '提交失败'); return; }
      setActiveId(null); // 返回遮罩，不回显拳种
    } catch (e) {
      setError('提交失败：' + String((e as Error)?.message ?? e));
    }
  }

  return (
    <div className="privacy-veil hand-throw-veil">
      <p>请 <span className="pv-name">{meName}</span> 出拳（{p?.charName} · 房间 {p?.room}）</p>
      {isOrder && <p className="pv-hint tcg-chip" style={{ display: 'inline-block' }}>本次出拳只决定行动先后，不会失去行动资格</p>}
      {isSkill && <p className="pv-hint tcg-chip" style={{ display: 'inline-block' }}>双方各自出拳、逐局揭牌；判定结果会写进战斗日志</p>}
      <div className="throw-row">
        {(['rock', 'scissors', 'paper'] as const).map((t) => (
          <button key={t} className="throw-card" onClick={() => throwIt(t)}>
            {THROW_ICON[t]}
            <small>{THROW_LABEL[t]}</small>
          </button>
        ))}
      </div>
      {error && <div className="error-text">{error}</div>}
      <button className="tcg-btn ghost" onClick={() => setActiveId(null)}>返回（暂不出拳）</button>
    </div>
  );
}

// ── 日志面板 ─────────────────────────────────────────────

function LogPanel({ logs, onClose }: {
  logs: { seq: number; text: string; important?: boolean; type?: string; data?: Record<string, unknown> }[];
  onClose: () => void;
}) {
  const [onlyKey, setOnlyKey] = useState(false);
  const ICON: Record<string, string> = {
    phase: '⏱️', judge: '🎲', order: '🔀', action: '🎬', damage: '⚔️',
    heal: '💊', move: '🚶', eliminate: '💀', trigger: '✨', state: '🔧',
    deferred: '💥', error: '❌', result: '🏆', info: 'ℹ️',
  };
  const shown = onlyKey ? logs.filter((l) => l.important) : logs;
  return (
    <>
      <div className="log-header">
        <h3 style={{ color: 'var(--gold-2)', letterSpacing: 3 }}>📜 战斗日志</h3>
        <div className="btn-row">
          <button className={`tcg-btn ${onlyKey ? '' : 'ghost'}`} style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setOnlyKey(true)}>⭐ 重点</button>
          <button className={`tcg-btn ${!onlyKey ? '' : 'ghost'}`} style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setOnlyKey(false)}>全部</button>
          <button className="tcg-btn ghost tiny" aria-label="关闭日志" title="关闭日志" onClick={onClose}>×</button>
        </div>
      </div>
      <div className="log-scroll">
        {shown.slice().reverse().map((l) => (
          <div key={l.seq} className={`log-line ${l.important ? 'imp' : 'dim'}`}>
            <span className="log-icon">{ICON[l.type || ''] || '·'}</span>{l.text}
          </div>
        ))}
      </div>
    </>
  );
}

// ── 大伊万投掷物飞行（V3）：从投掷者卡面飞向目标房间 ────────

function IvanProjectile({ throwView, game }: { throwView: { key: number; pid: string; room: string } | null; game: GameSnapshot }) {
  const [flight, setFlight] = useState<{ key: number; x0: number; y0: number; x1: number; y1: number } | null>(null);
  const lastKey = useRef<number | null>(null);

  useEffect(() => {
    if (!throwView || throwView.key === lastKey.current) return;
    lastKey.current = throwView.key;
    const from = document.querySelector(`[data-pid="${throwView.pid}"] .ccard-frame, [data-pid="${throwView.pid}"]`) as HTMLElement | null;
    const zone = document.querySelector(`[data-room="${throwView.room}"]`) as HTMLElement | null;
    const fr = from?.getBoundingClientRect();
    const zr = zone?.getBoundingClientRect();
    const x0 = fr && fr.width > 0 ? fr.left + fr.width / 2 : window.innerWidth / 2;
    const y0 = fr && fr.width > 0 ? fr.top + fr.height / 2 : window.innerHeight / 2;
    const x1 = zr && zr.width > 0 ? zr.left + zr.width / 2 : window.innerWidth / 2;
    const y1 = zr && zr.height > 0 ? zr.top + zr.height / 2 : window.innerHeight / 2;
    setFlight({ key: throwView.key, x0, y0, x1, y1 });
    const t = setTimeout(() => setFlight(null), 1100);
    return () => clearTimeout(t);
  }, [throwView, game]);

  if (!flight) return null;
  return (
    <div className="ivan-fly-layer" aria-hidden>
      <span
        key={flight.key}
        className="ivan-bomb"
        style={{
          left: flight.x0, top: flight.y0,
          ['--dx' as string]: `${flight.x1 - flight.x0}px`,
          ['--dy' as string]: `${flight.y1 - flight.y0}px`,
        } as React.CSSProperties}
      >💣</span>
    </div>
  );
}

// ── 局内小互动飞行特效（丢番茄/鸡蛋/献花） ───────────────

interface FxItem { key: number; icon: string; x0: number; y0: number; x1: number; y1: number; }

function InteractFx({ interactions }: { interactions: InteractionEvent[] }) {
  const [fx, setFx] = useState<FxItem[]>([]);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    const maxId = interactions.length > 0 ? Math.max(...interactions.map((e) => e.id)) : 0;
    // 首次进入对局：只记录游标，不回放历史互动
    if (seen.current === null) { seen.current = maxId; return; }
    const fresh = interactions.filter((e) => e.id > (seen.current as number));
    if (fresh.length === 0) return;
    seen.current = maxId;
    const items: FxItem[] = [];
    for (const e of fresh) {
      const el = document.querySelector(`[data-pid="${e.to}"]`) as HTMLElement | null;
      const rect = el?.getBoundingClientRect();
      const x1 = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const y1 = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
      items.push({
        key: e.id, icon: INTERACT_ICON[e.kind],
        x0: window.innerWidth / 2, y0: window.innerHeight - 36, x1, y1,
      });
      if (el) {
        el.classList.remove('hit-flash');
        void el.offsetWidth;
        el.classList.add('hit-flash');
        setTimeout(() => el.classList.remove('hit-flash'), 850);
      }
    }
    setFx((prev) => [...prev, ...items]);
    const t = setTimeout(() => {
      const keys = new Set(items.map((i) => i.key));
      setFx((prev) => prev.filter((x) => !keys.has(x.key)));
    }, 900);
    return () => clearTimeout(t);
  }, [interactions]);

  if (fx.length === 0) return null;
  return (
    <div className="interact-fx-layer" aria-hidden>
      {fx.map((f) => (
        <span
          key={f.key}
          className="interact-fx"
          style={{
            left: f.x0, top: f.y0,
            ['--dx' as string]: `${f.x1 - f.x0}px`,
            ['--dy' as string]: `${f.y1 - f.y0}px`,
          } as React.CSSProperties}
        >{f.icon}</span>
      ))}
    </div>
  );
}

// ── 局内战绩面板 ─────────────────────────────────────────

function StatsPanel({ game, meId, counts, onClose }: {
  game: GameSnapshot;
  meId: string;
  counts: Record<string, { given: number; got: number }>;
  onClose: () => void;
}) {
  const rows = game.players
    .map((p) => ({ p, s: game.stats?.[p.id], c: counts[p.id] }))
    .sort((a, b) => {
      if (a.p.alive !== b.p.alive) return a.p.alive ? -1 : 1;
      const da = a.s?.damageDealt ?? 0;
      const db = b.s?.damageDealt ?? 0;
      if (db !== da) return db - da;
      return (b.s?.kills ?? 0) - (a.s?.kills ?? 0);
    });
  return (
    <div className="stats-overlay" onClick={onClose}>
      <div className="stats-modal anim-in" onClick={(e) => e.stopPropagation()}>
        <header className="stats-head">
          <h2>📊 本局战绩</h2>
          <span className="tcg-chip">第 {game.roundNo} 回合 · 存活 {game.aliveCount}</span>
          <span style={{ flex: 1 }} />
          <button className="tcg-btn ghost tiny" onClick={onClose}>关闭 ✕</button>
        </header>
        <div className="stats-scroll">
          <table className="stats-table">
            <thead>
              <tr>
                <th>玩家</th>
                <th>出拳 胜/负/平</th>
                <th>造成伤害</th>
                <th>承受伤害</th>
                <th>击杀</th>
                <th>行动</th>
                <th>存活回合</th>
                <th>🍅 给/收</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ p, s, c }) => (
                <tr key={p.id} className={p.id === meId ? 'me' : ''}>
                  <td>
                    <span className={`stats-name ${p.alive ? '' : 'dead'}`}>{p.name}</span>
                    <span className="stats-char">{p.charName}</span>
                    {p.id === meId && <span className="seat-tag">我</span>}
                    {!p.alive && <span className="seat-tag dead">淘汰</span>}
                  </td>
                  <td>
                    <span className="st-win">{s?.throwWin ?? 0}</span>/
                    <span className="st-lose">{s?.throwLose ?? 0}</span>/
                    <span className="st-tie">{s?.throwTie ?? 0}</span>
                  </td>
                  <td className="st-dmg">{fmtHp(s?.damageDealt ?? 0)}</td>
                  <td>{fmtHp(s?.damageTaken ?? 0)}</td>
                  <td>{s?.kills ?? 0}</td>
                  <td>{s?.actions ?? 0}</td>
                  <td>{s?.roundsAlive ?? 0}</td>
                  <td>{c?.given ?? 0}/{c?.got ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="stats-tip">
            战绩只做统计展示，不参与任何规则判定。出拳胜负按每回合判定计（平局回合记为平）。
          </p>
        </div>
      </div>
    </div>
  );
}

// ── 横屏紧凑模式检测（手机横放：高度很小） ────────────────

const COMPACT_QUERY = '(orientation: landscape) and (max-height: 560px)';

// ── reduced-motion 检测（系统减少动态效果） ────────────────

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

function useReducedMotion(): boolean {
  const [on, setOn] = useState(() => matchMediaSafe(REDUCED_QUERY));
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(REDUCED_QUERY);
    const handler = () => setOn(mq.matches);
    handler();
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', handler);
    else if (typeof mq.addListener === 'function') mq.addListener(handler);
    return () => {
      if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', handler);
      else if (typeof mq.removeListener === 'function') mq.removeListener(handler);
    };
  }, []);
  return on;
}

function matchMediaSafe(q: string): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(q).matches;
}

function useCompactLandscape(): boolean {
  const [on, setOn] = useState(() => matchMediaSafe(COMPACT_QUERY));
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(COMPACT_QUERY);
    const handler = () => setOn(mq.matches);
    handler();
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', handler);
    else if (typeof mq.addListener === 'function') mq.addListener(handler);
    return () => {
      if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', handler);
      else if (typeof mq.removeListener === 'function') mq.removeListener(handler);
    };
  }, []);
  return on;
}

const NARROW_QUERY = '(max-width: 900px)';

function useNarrowScreen(): boolean {
  const [on, setOn] = useState(() => matchMediaSafe(NARROW_QUERY));
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(NARROW_QUERY);
    const handler = () => setOn(mq.matches);
    handler();
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', handler);
    else if (typeof mq.addListener === 'function') mq.addListener(handler);
    return () => {
      if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', handler);
      else if (typeof mq.removeListener === 'function') mq.removeListener(handler);
    };
  }, []);
  return on;
}
