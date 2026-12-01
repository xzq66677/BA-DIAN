/**
 * 拔典 · 联机服务端
 * Express + Socket.IO。房间制联机、隐藏提交、断线重连、单设备多人。
 * 客户端只负责展示/输入/请求/状态接收，一切游戏结果由服务端规则引擎决定。
 */

import express from 'express';
import { createServer } from 'http';
import { Server, type Socket } from 'socket.io';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PROTOCOL_VERSION, supportsProtocol, type RoomUpdate } from '../../shared/src/protocol.js';
import { Room } from './room.js';
import { parseMapConfig } from '../../shared/src/map-config.js';
import { MAX_ROOM_SEATS, remainingSeats } from '../../shared/src/room-limits.js';
import { CHARACTERS } from '../../shared/src/characters/index.js';
import type { PlayerId, ActionRequest, Throw, InteractionKind } from '../../shared/src/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3100);

/** 兼容源码布局（server/src）与编译布局（server/dist/server/src）的客户端静态目录查找 */
function findClientDist(): string {
  const candidates = [
    path.resolve(__dirname, '../../client/dist'),
    path.resolve(__dirname, '../../../../client/dist'),
  ];
  for (const c of candidates) {
    if (existsSync(path.join(c, 'index.html'))) return c;
  }
  return candidates[0];
}
const CLIENT_DIST = process.env.CLIENT_DIST || findClientDist();

const app = express();
// 带 hash 的静态资源长缓存；index.html 不缓存（避免客户端加载到旧版本包）
app.use(express.static(CLIENT_DIST, {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('index.html')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    } else if (/[.-][A-Za-z0-9_]{6,}\.(js|css|webp|png)$/.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  },
}));
app.get('/api/health', (_req, res) => res.json({ ok: true, game: 'badian', time: Date.now() }));
app.get('/api/characters', (_req, res) => {
  res.json(Object.values(CHARACTERS).map((c) => ({
    id: c.id, name: c.name, desc: c.desc, hp: c.hp, attack: c.attack,
    dataMissing: c.dataMissing ?? [],
  })));
});
app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(CLIENT_DIST, 'index.html'));
});

const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: '*' } });

io.use((socket, next) => {
  if (supportsProtocol(socket.handshake.auth.protoVer)) {
    next();
    return;
  }
  const error = new Error('Unsupported game protocol version');
  next(Object.assign(error, { data: { code: 'PROTOCOL_VERSION', supported: [PROTOCOL_VERSION] } }));
});

const rooms = new Map<string, Room>();
const LOBBY_SUBSCRIBERS = 'lobby:subscribers';
const CHAT_COOLDOWN_MS = 300;
let lobbyBroadcastTimer: ReturnType<typeof setTimeout> | undefined;

function genRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? genRoomCode() : code;
}

function getRoom(code: string): Room | undefined {
  return rooms.get(code.toUpperCase());
}

/** 房间列表只推给未入房的连接，并合并短时间内多次变动。 */
function broadcastLobby(): void {
  if (lobbyBroadcastTimer) return;
  lobbyBroadcastTimer = setTimeout(() => {
    lobbyBroadcastTimer = undefined;
    if (!io.sockets.adapter.rooms.has(LOBBY_SUBSCRIBERS)) return;
    io.to(LOBBY_SUBSCRIBERS).emit('lobby:rooms', { rooms: [...rooms.values()].map((room) => room.listEntry()) });
  }, 50);
  lobbyBroadcastTimer.unref();
}

function sendToRoomDevices(room: Room, send: (socket: Socket, playerId: PlayerId) => void): void {
  const sent = new Set<string>();
  for (const seat of room.seats) {
    if (!seat.socketId || sent.has(seat.socketId)) continue;
    const socket = io.sockets.sockets.get(seat.socketId);
    if (!socket) continue;
    sent.add(socket.id);
    send(socket, seat.playerId);
  }
}

function broadcastRoom(room: Room): void {
  const snap = room.gameSnapshot(true);
  const lobby = room.lobbySnapshot();
  // 增量日志：房间级单游标，只发新条目（seq 去重由客户端处理；上限 Room.MAX_BROADCAST_LOGS）
  const newLogs = room.takeNewLogs();
  // 全局播报：与 newLogs 同批派生，所有座位共用同一份（内容/顺序/ts 完全一致）
  const announces = room.toAnnouncements(newLogs);
  sendToRoomDevices(room, (socket, playerId) => {
    socket.emit('room:update', {
      v: PROTOCOL_VERSION,
      lobby,
      game: snap,
      newLogs,
      announces,
      you: playerId,
    } satisfies RoomUpdate);
  });
}

/**
 * 解散房间（通知成员、清理绑定、销毁）。房间无真人可继续时由退出/离线流程调用。
 */
function dissolveRoom(room: Room): void {
  io.to(room.code).emit('room:dissolved', { code: room.code });
  sendToRoomDevices(room, (socket) => moveToLobby(socket, room));
  room.dispose();
  rooms.delete(room.code);
  broadcastLobby();
}

export function sweepIdleRooms(now = Date.now()): void {
  for (const room of rooms.values()) {
    if (room.isIdle(now)) dissolveRoom(room);
  }
}

/** 向单个 socket 定向补发房间状态（断线重连：附带最近日志，不影响其它座位的广播游标） */
function sendRoomStateTo(room: Room, socketId: string): void {
  const newLogs = room.catchUpLogs();
  io.to(socketId).emit('room:update', {
    v: PROTOCOL_VERSION,
    lobby: room.lobbySnapshot(),
    game: room.gameSnapshot(),
    newLogs,
    announces: room.toAnnouncements(newLogs),
    catchUp: true,
    you: room.seatBySocket(socketId)[0]?.playerId ?? null,
  } satisfies RoomUpdate);
}

function moveToRoom(socket: Socket, room: Room): void {
  socket.leave(LOBBY_SUBSCRIBERS);
  socket.join(room.code);
  socket.data.roomCode = room.code;
}

function moveToLobby(socket: Socket, room: Room): void {
  if (socket.data.roomCode === room.code) {
    socket.data.roomCode = undefined;
    socket.join(LOBBY_SUBSCRIBERS);
  }
  socket.leave(room.code);
}

function releaseRoomSocket(room: Room, socketId?: string): void {
  if (!socketId || room.seatBySocket(socketId).length > 0) return;
  const socket = io.sockets.sockets.get(socketId);
  if (socket) moveToLobby(socket, room);
}

io.on('connection', (socket: Socket) => {
  function currentSeat(room: Room, playerId: PlayerId, token: string) {
    const seat = room.seatOf(playerId);
    return seat?.socketId === socket.id && seat.token && seat.token === token ? seat : undefined;
  }

  // ── 创建房间 ──
  /** 该 socket 已在的未结束房间（一人不进多个房间） */
  function socketActiveRoom(socket: Socket): Room | undefined {
    const code = socket.data.roomCode as string | undefined;
    if (!code) return undefined;
    const room = rooms.get(code);
    if (!room) return undefined;
    return room.seatBySocket(socket.id).length > 0 ? room : undefined;
  }

  socket.on('room:create', (data: { name: string; charId?: string; localPlayers?: string[]; map?: unknown }, ack?: (r: unknown) => void) => {
    const active = socketActiveRoom(socket);
    if (active) { ack?.({ ok: false, error: `你已在房间 ${active.code} 中，请先退出该房间（或点「退出旧房间」解除占用）`, activeCode: active.code }); return; }
    if (!data.name || !data.name.trim()) { ack?.({ ok: false, error: '请先填写昵称' }); return; }
    const names = data.localPlayers && data.localPlayers.length > 0 ? data.localPlayers : [data.name || '玩家1'];
    // 单设备多人的本地身份 + 房主自己，全部占用同一房间席位；创建时就切断超限组合，
    // 避免 rooms 里留下一个永远无法开始的房间。
    if (names.length > MAX_ROOM_SEATS) {
      ack?.({ ok: false, error: `房间最多 ${MAX_ROOM_SEATS} 人，当前 ${names.length} 人` });
      return;
    }
    try {
      const code = genRoomCode();
      const room = new Room(code, { map: parseMapConfig(data.map) });
      rooms.set(code, room);
      room.onBroadcast = broadcastRoom;
      room.onGameOver = () => {
        io.to(code).emit('game:over', { winner: room.game?.winner ?? null });
        broadcastLobby();
      };
      const first = room.addSeat(names[0], data.charId || 'default', 'human');
      // 单设备多人：同一 socket 绑定多个本地身份
      for (let i = 1; i < names.length; i++) {
        const seat = room.addSeat(names[i], data.charId || 'default', 'local');
        seat.deviceHostId = first.playerId;
      }
      room.bindDevice(first, socket.id);
      moveToRoom(socket, room);
      ack?.({ ok: true, code, seats: room.seats.map((s) => ({ playerId: s.playerId, name: s.name, token: s.token })) });
      broadcastRoom(room);
      broadcastLobby();
    } catch (e) {
      ack?.({ ok: false, error: (e as Error).message });
    }
  });

  // ── 加入房间 ──
  socket.on('room:join', (data: { code: string; name: string; charId?: string }, ack?: (r: unknown) => void) => {
    const active = socketActiveRoom(socket);
    if (active && active.code === (data.code || '').toUpperCase()) {
      // 同一设备不能在同一个房间出现两个自己：重复加入直接拒绝，引导回到房间
      ack?.({ ok: false, error: '你已在该房间中，不能重复加入（刷新页面即可回到房间）', activeCode: active.code });
      return;
    }
    if (active) { ack?.({ ok: false, error: `你已在房间 ${active.code} 中，请先退出该房间（或点「退出旧房间」解除占用）`, activeCode: active.code }); return; }
    if (!data.name || !data.name.trim()) { ack?.({ ok: false, error: '请先填写昵称' }); return; }
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    if (room.state !== 'lobby') { ack?.({ ok: false, error: '游戏已开始，无法加入' }); return; }
    if (room.seats.length >= MAX_ROOM_SEATS) {
      ack?.({ ok: false, error: `房间已满（最多 ${MAX_ROOM_SEATS} 人）` });
      return;
    }
    const seat = room.addSeat(data.name || `玩家${room.seats.length + 1}`, data.charId || 'default', 'human');
    room.bindDevice(seat, socket.id);
    moveToRoom(socket, room);
    ack?.({ ok: true, code: room.code, seats: [{ playerId: seat.playerId, name: seat.name, token: seat.token }] });
    broadcastRoom(room);
    broadcastLobby();
  });

  // ── 断线重连（令牌恢复身份） ──
  socket.on('room:reconnect', (data: { code: string; playerId: PlayerId; token: string }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    const seat = room.seatOf(data.playerId);
    if (!seat?.token || seat.token !== data.token) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    const active = socketActiveRoom(socket);
    if (active && active !== room) { ack?.({ ok: false, error: '请先退出当前房间' }); return; }
    const previous = room.bindDevice(seat, socket.id);
    for (const id of previous) releaseRoomSocket(room, id);
    moveToRoom(socket, room);
    ack?.({ ok: true, code: room.code, playerId: seat.playerId, name: seat.name });
    // 重连后权限检查：状态照常下发，禁止通过重连绕过行动限制（提交仍校验当前行动者）
    // 日志补发只发给重连的这个 socket（最近 N 条，客户端按 seq 去重）；
    // 不再重置房间级广播游标——否则其它在线客户端会重复收到整段历史日志。
    sendRoomStateTo(room, socket.id);
    broadcastLobby();
  });

  // ── 大厅操作 ──
  socket.on('room:setChar', (data: { code: string; playerId: PlayerId; token: string; charId: string; targetId?: PlayerId }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    if (room.state === 'playing') { ack?.({ ok: false, error: '对局进行中，请等下一局再选角' }); return; }
    if (!Object.hasOwn(CHARACTERS, data.charId)) { ack?.({ ok: false, error: '未知角色' }); return; }
    // targetId 提供时：房主可修改 AI 座位的角色；否则只能改自己的
    if (data.targetId && data.targetId !== data.playerId) {
      const target = room.seatOf(data.targetId);
      if (!target) { ack?.({ ok: false, error: '目标座位不存在' }); return; }
      if (target.type !== 'ai') { ack?.({ ok: false, error: '只能为AI座位改角色（真人座位由本人选择）' }); return; }
      if (!room.isHost(data.playerId)) { ack?.({ ok: false, error: '仅房主可为AI选角色' }); return; }
      target.charId = data.charId;
    } else {
      seat.charId = data.charId;
    }
    ack?.({ ok: true });
    broadcastRoom(room);
  });

  socket.on('room:addAI', (data: { code: string; playerId: PlayerId; token: string; count?: number; charId?: string; difficulty?: string }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat || !room.isHost(data.playerId)) { ack?.({ ok: false, error: '仅房主可添加AI' }); return; }
    const free = remainingSeats(room.seats.length);
    if (free <= 0) { ack?.({ ok: false, error: `房间已满（最多 ${MAX_ROOM_SEATS} 人）` }); return; }
    if (data.difficulty) {
      const result = room.setAiDifficulty(data.difficulty, false);
      if (!result.ok) { ack?.(result); return; }
    }
    const count = Math.max(0, Math.min(Math.floor(data.count ?? 1), free));
    for (let i = 0; i < count; i++) {
      // 角色选择：显式指定 > 随机（注册表内随机）
      const wanted = data.charId && data.charId !== 'random' && CHARACTERS[data.charId] ? data.charId : undefined;
      const cid = wanted ?? Object.keys(CHARACTERS)[Math.floor(Math.random() * Object.keys(CHARACTERS).length)];
      room.addSeat(`AI_${room.seats.length + 1}`, cid, 'ai');
    }
    ack?.({ ok: true, charId: data.charId });
    broadcastRoom(room);
    broadcastLobby();
  });

  // ── AI 难度（房主可调，整局统一） ──
  socket.on('room:setAI', (data: { code: string; playerId: PlayerId; token: string; difficulty: string }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    if (!room.isHost(data.playerId)) { ack?.({ ok: false, error: '仅房主可调整 AI 难度' }); return; }
    const r = room.setAiDifficulty(data.difficulty);
    ack?.(r);
  });

  socket.on('room:removeSeat', (data: { code: string; playerId: PlayerId; token: string; targetId: PlayerId }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat || !room.isHost(data.playerId)) { ack?.({ ok: false, error: '仅房主可移除玩家' }); return; }
    if (data.targetId === data.playerId) { ack?.({ ok: false, error: '不能移除自己' }); return; }
    const removedSocketId = room.seatOf(data.targetId)?.socketId;
    const broadcasted = room.removeParticipants([data.targetId], 'removed', data.playerId);
    releaseRoomSocket(room, removedSocketId);
    // 只剩 AI（无真人可继续）→ 解散，避免僵尸房占用房间列表
    if (room.seats.length === 0 || room.humanSeats().length === 0) {
      ack?.({ ok: true, dissolved: true });
      dissolveRoom(room);
      return;
    }
    ack?.({ ok: true, dissolved: false });
    if (!broadcasted) broadcastRoom(room);
    broadcastLobby();
  });

  // 房主踢人（大厅与对局中均可用；对局中=淘汰）
  socket.on('room:kick', (data: { code: string; playerId: PlayerId; token: string; targetId: PlayerId }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    if (!currentSeat(room, data.playerId, data.token) || !room.isHost(data.playerId)) { ack?.({ ok: false, error: '仅房主可踢人' }); return; }
    if (data.targetId === data.playerId) { ack?.({ ok: false, error: '不能踢自己' }); return; }
    const target = room.seatOf(data.targetId);
    if (!target) { ack?.({ ok: false, error: '目标不在房间' }); return; }
    room.addChat('系统', `${target.name} 被房主移出房间`);
    const broadcasted = room.removeParticipants([data.targetId], 'kicked', data.playerId);
    releaseRoomSocket(room, target.socketId);
    // 只剩 AI（无真人可继续）→ 解散，避免僵尸房
    if (room.seats.length === 0 || room.humanSeats().length === 0) {
      ack?.({ ok: true, dissolved: true });
      dissolveRoom(room);
      return;
    }
    ack?.({ ok: true, dissolved: false });
    if (!broadcasted) broadcastRoom(room);
    broadcastLobby();
  });

  socket.on('room:start', (data: { code: string; playerId: PlayerId; token: string; seed?: number }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    if (!currentSeat(room, data.playerId, data.token) || !room.isHost(data.playerId)) { ack?.({ ok: false, error: '仅房主可开始游戏' }); return; }
    const r = room.start(data.seed);
    if (!r.ok) { ack?.(r); return; }
    ack?.({ ok: true, seed: room.game?.seed });
    broadcastLobby();
  });

  socket.on('room:restart', (data: { code: string; playerId: PlayerId; token: string; autoStart?: boolean }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    if (!currentSeat(room, data.playerId, data.token) || !room.isHost(data.playerId)) { ack?.({ ok: false, error: '仅房主可重开游戏' }); return; }
    const autoStart = data.autoStart !== false;
    if (!autoStart && room.state !== 'over') { ack?.({ ok: false, error: '本局结束后可以重新选角' }); return; }
    const r = room.restart({ autoStart });
    ack?.(r);
    if (r.ok || autoStart) broadcastLobby();
  });

  /**
   * 退出房间（整台设备退出）。
   *
   * 一个 socket 可能绑定多个身份（单设备多人 / 多身份会话）——退出时**全部一起退出**，
   * 否则会留下同设备的僵尸座位，导致该设备之后创建/加入房间被「你已在房间 X 中」永久卡死
   * （B-029），且对局中残留的活人会卡死行动队列（无超时布防时无人推进）。
   *
   * 解散规则：退出后房间内没有真人（只剩 AI / 空）→ 默认解散房间（B-029 用户要求：
   * 退出对局默认结束该房间）；仍有其他真人 → 房间继续（对局中退出者被引擎淘汰公示）。
   */
  socket.on('room:leave', (data: { code: string; playerId: PlayerId; token: string }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    const mine = room.seatBySocket(socket.id);
    const broadcasted = room.removeParticipants(mine.map((s) => s.playerId), 'left');
    moveToLobby(socket, room);
    // 没有真人可继续 → 默认解散（只剩 AI 的房间没有存在意义）
    if (room.seats.length === 0 || room.humanSeats().length === 0) {
      ack?.({ ok: true, dissolved: true });
      dissolveRoom(room);
      return;
    }
    ack?.({ ok: true, dissolved: false });
    if (!broadcasted) broadcastRoom(room);
    broadcastLobby();
  });

  // ── 退出旧房间（逃生口） ──
  // 客户端被「你已在房间 X 中」卡住时的自助出口：以 socket 为凭证（无需 token——
  // 只有持有这条连接的人才能操作自己的座位），移除该 socket 绑定的全部身份，
  // 无真人可继续时解散房间。
  socket.on('room:detach', (_data: unknown, ack?: (r: unknown) => void) => {
    const code = socket.data.roomCode as string | undefined;
    const room = code ? getRoom(code) : undefined;
    if (!room) {
      socket.data.roomCode = undefined;
      ack?.({ ok: true, dissolved: false, detached: false });
      return;
    }
    const mine = room.seatBySocket(socket.id);
    if (mine.length === 0) {
      socket.data.roomCode = undefined;
      ack?.({ ok: true, dissolved: false, detached: false });
      return;
    }
    const broadcasted = room.removeParticipants(mine.map((s) => s.playerId), 'left');
    moveToLobby(socket, room);
    if (room.seats.length === 0 || room.humanSeats().length === 0) {
      ack?.({ ok: true, dissolved: true, detached: true, code: room.code });
      dissolveRoom(room);
      return;
    }
    ack?.({ ok: true, dissolved: false, detached: true, code: room.code });
    if (!broadcasted) broadcastRoom(room);
    broadcastLobby();
  });

  // ── 游戏操作 ──
  socket.on('game:throw', (data: { code: string; playerId: PlayerId; token: string; throw: Throw }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room || !room.game) { ack?.({ ok: false, error: '对局不存在' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    const r = room.submitThrow(data.playerId, data.throw);
    ack?.(r.ok ? { ok: true } : r);
  });

  socket.on('game:action', (data: { code: string; playerId: PlayerId; token: string; action: ActionRequest }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room || !room.game) { ack?.({ ok: false, error: '对局不存在' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    if (!data.action || typeof data.action.type !== 'string') {
      ack?.({ ok: false, error: '无效的行动请求' });
      return;
    }
    const r = room.submitAction(data.playerId, data.action);
    ack?.(r.ok ? { ok: true } : r);
  });

  socket.on('game:berserk', (data: { code: string; playerId: PlayerId; token: string; targetId: PlayerId }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room || !room.game) { ack?.({ ok: false, error: '对局不存在' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    if (!data.targetId) { ack?.({ ok: false, error: '缺少暴走目标' }); return; }
    const r = room.submitBerserk(data.playerId, data.targetId);
    ack?.(r.ok ? { ok: true } : r);
  });

  socket.on('game:duelTarget', (data: { code: string; playerId: PlayerId; token: string; targetId: PlayerId }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room || !room.game) { ack?.({ ok: false, error: '对局不存在' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    if (!data.targetId) { ack?.({ ok: false, error: '缺少判定对手' }); return; }
    const r = room.submitDuelTarget(data.playerId, data.targetId);
    ack?.(r.ok ? { ok: true } : r);
  });

  socket.on('game:state', (data: { code: string }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    if (room.seatBySocket(socket.id).length === 0) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    sendRoomStateTo(room, socket.id);
    ack?.({ ok: true });
  });

  // ── 局内小互动（丢番茄/鸡蛋/献花，不影响规则） ──
  socket.on('game:interact', (data: { code: string; playerId: PlayerId; token: string; targetId: PlayerId; kind?: InteractionKind }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room || !room.game) { ack?.({ ok: false, error: '对局不存在' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    ack?.(room.interact(data.playerId, data.targetId, data.kind ?? 'tomato'));
  });

  // ── 对局回放 ──
  socket.on('replay:list', (data: { code: string }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    ack?.({ ok: true, replays: room.replayList(), live: room.state === 'playing' ? room.currentReplay()?.id ?? null : null });
  });

  socket.on('replay:get', (data: { code: string; id: string; playerId?: PlayerId; token?: string }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    const replay = room.replayGet(data.id);
    if (!replay) { ack?.({ ok: false, error: '回放不存在或已过期' }); return; }
    const { simulation, ...publicReplay } = replay;
    const seat = data.playerId ? room.seatOf(data.playerId) : undefined;
    const participant = seat?.token && seat.token === data.token
      && publicReplay.players.some((player) => player.id === seat.playerId);
    ack?.({ ok: true, replay: participant && simulation ? replay : publicReplay });
  });

  socket.on('disconnect', () => {
    const code = socket.data.roomCode as string | undefined;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    for (const seat of room.seatBySocket(socket.id)) {
      seat.connected = false;
      seat.socketId = undefined;
    }
    room.updateHumanPresence();
    broadcastRoom(room);
  });

  // ── 房主解散房间（全员退出并销毁房间） ──
  socket.on('room:dissolve', (data: { code: string; playerId: PlayerId; token: string }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    if (!room.isHost(data.playerId)) { ack?.({ ok: false, error: '仅房主可解散房间' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    ack?.({ ok: true });
    dissolveRoom(room);
  });

  // ── 大厅房间列表请求 ──
  socket.on('lobby:roomsReq', (_data: unknown, ack?: (r: unknown) => void) => {
    ack?.({ ok: true, rooms: [...rooms.values()].map((r) => r.listEntry()) });
  });

  // ── 房间聊天（等待界面交流） ──
  socket.on('room:chat', (data: { code: string; playerId: PlayerId; token: string; text: string }, ack?: (r: unknown) => void) => {
    const room = getRoom(data.code || '');
    if (!room) { ack?.({ ok: false, error: '房间不存在' }); return; }
    const seat = currentSeat(room, data.playerId, data.token);
    if (!seat) { ack?.({ ok: false, error: '身份验证失败' }); return; }
    const text = typeof data.text === 'string' ? data.text.trim() : '';
    if (!text) { ack?.({ ok: false, error: '消息为空' }); return; }
    const deviceSeat = room.seatOf(seat.deviceHostId ?? seat.playerId) ?? seat;
    if (deviceSeat.lastChatAt !== undefined && Date.now() - deviceSeat.lastChatAt < CHAT_COOLDOWN_MS) {
      ack?.({ ok: false, error: '发言太快了，请稍后再试' });
      return;
    }
    const message = room.addChat(seat.name, text);
    deviceSeat.lastChatAt = message.ts;
    ack?.({ ok: true });
    let legacyUpdate: Omit<RoomUpdate, 'you'> | undefined;
    sendToRoomDevices(room, (recipient, playerId) => {
      if (recipient.handshake.auth.chatDelta === true) {
        recipient.emit('room:chatMessage', { code: room.code, message });
      } else {
        legacyUpdate ??= {
          v: PROTOCOL_VERSION, lobby: room.lobbySnapshot(), game: room.gameSnapshot(), newLogs: [],
        };
        recipient.emit('room:update', { ...legacyUpdate, you: playerId });
      }
    });
  });

  // 新客户端连接时推送房间列表
  socket.join(LOBBY_SUBSCRIBERS);
  socket.emit('lobby:rooms', { rooms: [...rooms.values()].map((r) => r.listEntry()) });
});

/** 启动监听（作为主模块运行时自动调用；测试可手动调用） */
export function startServer(port: number = PORT): void {
  const roomSweep = setInterval(sweepIdleRooms, 60_000);
  roomSweep.unref();
  httpServer.once('close', () => {
    clearInterval(roomSweep);
    clearTimeout(lobbyBroadcastTimer);
    lobbyBroadcastTimer = undefined;
  });
  httpServer.listen(port, () => {
    console.log(`[拔典] 服务端已启动: http://localhost:${port}`);
  });
  // 附加监听端口（如云防火墙只放行特定端口段时，用 PORT_EXTRA 同时监听该段）
  const extra = Number(process.env.PORT_EXTRA || 0);
  if (extra > 0) {
    httpServer.listen(extra, () => {
      console.log(`[拔典] 附加监听: http://localhost:${extra}`);
    });
  }
}

// 仅在直接运行本文件时自动启动（被测试导入时不监听）
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}

export { rooms, io, httpServer };
