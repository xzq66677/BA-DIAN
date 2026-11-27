/** 电影感入口：原型负责选角，宿主负责房间表单和联机。 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { net } from '../net.js';
import { MAX_ROOM_SEATS } from '../../../shared/src/room-limits.js';
import { defaultName, buildLocalNames } from '../entrance-identity.js';
import { CHARACTERS } from '../../../shared/src/characters/index.js';
import { CARD_META } from '../cards.js';
import '../entrance.css';

interface EnterIdentity { playerId: string; name: string; token: string; }
interface RoomResult {
  ok: boolean;
  code?: string;
  seats?: EnterIdentity[];
  error?: string;
  activeCode?: string;
}
interface EntranceCard {
  id: string;
  name: string;
  title: string;
  stat: string[];
  skill: string;
  quote: string;
  card: string;
  thumb: string;
  previewOnly: boolean;
}

interface EntranceFlow {
  registerCards(cards: EntranceCard[]): void;
  state(): { sel: string };
}

const entranceCards = Object.entries(CARD_META).flatMap(([id, meta]): EntranceCard[] => {
  const char = CHARACTERS[id];
  const name = char?.name ?? meta.previewName;
  if (!meta.entranceCard || !meta.img || !name) return [];
  return [{
    id,
    name,
    title: meta.skills,
    stat: char ? [`血 ${char.hp ?? 3}`, `攻 ${char.attack ?? 1}`] : [],
    skill: char && meta.previewName ? char.desc : meta.mech,
    quote: meta.quote,
    card: new URL(meta.img, window.location.href).href,
    thumb: new URL(meta.thumb ?? meta.img, window.location.href).href,
    previewOnly: !char,
  }];
});

const ENTRANCE_SRC = (() => {
  const stage = new URLSearchParams(window.location.search).get('stage');
  return 'entrance/prototypes/v5-entrance.html' + (stage ? '?stage=' + encodeURIComponent(stage) : '');
})();

interface PendingRoom {
  mode: 'create' | 'join';
  charId: string;
}

export default function Entrance({ onEnter }: { onEnter: (code: string, identities: EnterIdentity[]) => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [weather, setWeather] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [pending, setPending] = useState<PendingRoom | null>(null);
  const [name, setName] = useState(() => (localStorage.getItem('badian-name') || '').trim() || defaultName());
  const [localCount, setLocalCount] = useState(1);
  const [aiCount, setAiCount] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (pending && dialog && !dialog.open) dialog.showModal();
    if (!pending && dialog?.open) dialog.close();
  }, [pending]);

  const maxAi = MAX_ROOM_SEATS - localCount;
  const changeLocalCount = (n: number) => {
    setLocalCount(n);
    setAiCount((prev) => Math.min(prev, MAX_ROOM_SEATS - n));
  };

  const onFrameLoad = ({ currentTarget }: { currentTarget: HTMLIFrameElement }) => {
    const frame = currentTarget.contentWindow as (Window & { __flow?: EntranceFlow }) | null;
    const flow = frame?.__flow;
    if (!frame || !flow) return;
    const create = frame.document.getElementById('createBtn');
    const join = frame.document.getElementById('joinBtn');
    const confirm = frame.document.getElementById('confirmBtn');
    if (!create || !join || !confirm) return;

    flow.registerCards(entranceCards);
    let mode: PendingRoom['mode'] = 'create';
    create.addEventListener('click', () => { mode = 'create'; });
    join.addEventListener('click', () => { mode = 'join'; });
    confirm.onclick = () => {
      const charId = flow.state().sel;
      if (busyRef.current || !Object.hasOwn(CHARACTERS, charId)) return;
      setError('');
      setPending({ mode, charId });
    };
  };

  const cancelPending = () => {
    if (!busyRef.current) setPending(null);
  };

  const confirmPending = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pending || busyRef.current) return;
    const joining = pending.mode === 'join';
    const finalName = name.trim();
    if (!finalName) { setError('请先填写昵称'); return; }
    const code = joinCode.trim().toUpperCase();
    if (joining && !/^[A-Z2-9]{4}$/.test(code)) {
      setError('请输入 4 位邀请码（字母或数字 2–9）');
      return;
    }
    if (!joining && localCount + aiCount > MAX_ROOM_SEATS) {
      setError(`房间最多 ${MAX_ROOM_SEATS} 人，请减少本机玩家或 AI 数量`);
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await net.connect();
      const raw: unknown = joining
        ? await net.joinRoom(code, finalName, pending.charId)
        : await net.createRoom(finalName, buildLocalNames(finalName, localCount), pending.charId, {
          id: 'floating-ruins', mechanics: { weather },
        });
      const result = raw as RoomResult;
      if (!result.ok || !result.code || !result.seats?.length) {
        setError(result.activeCode
          ? `你已在房间 ${result.activeCode}，请用经典入口返回该房间`
          : (result.error || '进入房间失败'));
        return;
      }
      if (!joining && aiCount > 0) {
        const host = result.seats[0];
        await net.addAI(result.code, host.playerId, host.token, aiCount).catch(() => {});
      }
      localStorage.setItem('badian-name', finalName);
      onEnter(result.code, result.seats);
    } catch (err) {
      setError(String(err));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="entrance-shell">
      <iframe
        className="entrance-frame"
        src={ENTRANCE_SRC}
        onLoad={onFrameLoad}
        title="BA·DIAN 入口"
        allow="autoplay"
      />
      <a className="entrance-classic" href="?entrance=classic" title="返回原有入口">经典入口</a>
      <dialog
        ref={dialogRef}
        className="entrance-settings"
        aria-labelledby="room-settings-title"
        onCancel={(event) => { event.preventDefault(); cancelPending(); }}
      >
        {pending && (
          <form onSubmit={confirmPending} aria-busy={busy}>
            <h2 id="room-settings-title">{pending.mode === 'create' ? '创建房间' : '加入房间'}</h2>
            {pending.mode === 'join' && (
              <label className="entrance-field">
                <span>邀请码</span>
                <input type="text" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="4 位邀请码" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                  disabled={busy} />
              </label>
            )}
            <label className="entrance-field">
              <span>昵称（必填，本设备会记住）</span>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={12} placeholder="输入昵称" disabled={busy} />
            </label>
            {pending.mode === 'create' && (
              <>
                <div className="entrance-field-row">
                  <label className="entrance-field">
                    <span>本机玩家数</span>
                    <select value={localCount} disabled={busy} onChange={(e) => changeLocalCount(Number(e.target.value))}>
                      {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} 人</option>)}
                    </select>
                  </label>
                  <label className="entrance-field">
                    <span>AI 数量</span>
                    <select value={aiCount} disabled={busy} onChange={(e) => setAiCount(Number(e.target.value))}>
                      {Array.from({ length: maxAi + 1 }, (_, i) => i).map((n) => <option key={n} value={n}>{n} 个</option>)}
                    </select>
                  </label>
                </div>
                <p className="entrance-cap-hint">共 {localCount + aiCount} / {MAX_ROOM_SEATS} 人（房间上限 {MAX_ROOM_SEATS} 人）</p>
                <fieldset disabled={busy}>
                  <legend>天气与泥潭（悬浮遗迹）</legend>
                  <label><input type="radio" name="entrance-weather" checked={weather} onChange={() => setWeather(true)} /> 开启</label>
                  <label><input type="radio" name="entrance-weather" checked={!weather} onChange={() => setWeather(false)} /> 关闭</label>
                </fieldset>
              </>
            )}
            {error && (
              <div className="entrance-error" role="alert">
                <span>{error}</span>
                <a href="?entrance=classic">切到经典入口</a>
              </div>
            )}
            <div className="entrance-settings-actions">
              <button type="button" disabled={busy} onClick={cancelPending}>返回选角</button>
              <button type="submit" disabled={busy}>
                {busy ? '正在进入房间…' : pending.mode === 'create' ? '创建房间' : '加入房间'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
