import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Send, Swords, Trophy } from 'lucide-react';
import { ShareScore } from './ShareScore';
import { ChallengePicker } from './DuelChallenge';
import { getFruitBadge } from '../game/cropArt';
import { PEPPERS } from '../game/peppers';
import { call, type Experience, type RunState } from './api';
import { bridges, type Bridge, type Room } from './bridges';
import osmangazi from './bridges/osmangazi.avif';
import galata from './bridges/galata.avif';
import temmuz from './bridges/temmuz.avif';
import bogazici from './bridges/bogazici.avif';

const art = { osmangazi, galata, temmuz, bogazici };
const amount = (value: number) => value.toLocaleString('en');
const metres = (value: number) => Math.floor(value / 1000) + ' m';

export function Stats({ name, stats }: { name: string; stats: Experience }) {
  return <div className="duel-stats">
    <strong>{name}</strong><b>{amount(stats.xp)} XP</b>
    <small>{amount(stats.collected)} collected · {stats.days} days in ChiliRun</small>
  </div>;
}

function Prize({ room }: { room: Room }) {
  return <div className="duel-prize">
    <img src={getFruitBadge(room.variety)} alt="" />
    <strong>{amount(room.reward)} {PEPPERS[room.variety].name}</strong>
  </div>;
}

export function DuelLobby({ token, invite, start, close, share, remember, picker }: {
  token: string; invite: string; start: (room: Room) => void; close: () => void;
  share: (url: string, text: string) => Promise<void>;
  remember: (code: string) => void; picker: React.ReactNode;
}) {
  const [track, setTrack] = useState<Bridge>('osmangazi');
  const [reward, setReward] = useState(1000);
  const [room, setRoom] = useState<Room>();
  const [busy, setBusy] = useState(!!invite);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const startRef = useRef(start);
  startRef.current = start;
  const waiting = room?.member && !room.joined;
  const code = room?.code ?? invite;
  useEffect(() => {
    if (!code || (room && !waiting)) return;
    let active = true;
    let timer = 0;
    const refresh = async () => {
      try {
        const next = await call<Room>('duels/' + code, token);
        if (!active) return;
        setRoom(next);
        setMessage('');
        if (next.member && next.joined) { startRef.current(next); return; }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : 'Room unavailable');
      } finally { if (active) setBusy(false); }
      if (active && waiting) timer = window.setTimeout(refresh, 1400);
    };
    void refresh();
    return () => { active = false; window.clearTimeout(timer); };
  }, [token, code, waiting, !!room]);

  const enter = async () => {
    setBusy(true);
    setMessage('');
    try {
      const next = room ? await call<Room>('duels/' + room.code + '/join', token, {})
        : await call<Room>('duels', token, { track, reward });
      remember(next.code);
      if (next.joined) startRef.current(next);
      else setRoom({ ...next, member: true });
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to open room.'); }
    finally { setBusy(false); }
  };
  const back = () => {
    if (room?.member) void call('duels/' + room.code + '/leave', token, {}).catch(() => {});
    remember('');
    close();
  };
  return <section className="telegram-card duel-lobby">
    <div className="duel-heading">
      <button onClick={back} disabled={busy} aria-label="Back"><ArrowLeft size={19} /></button>
      <strong>Bridge duel</strong>{picker}
    </div>
    <p>First to 400 m wins. Match the pepper’s lane or jump for high peppers to boost your speed.</p>
    {room ? <>
      <div className="duel-venue"><img src={art[room.track]} alt="" />
        <strong>{bridges[room.track].name}</strong><small>{bridges[room.track].direction}</small>
      </div>
      <Stats name={room.host} stats={room.hostStats} />
      <Prize room={room} />
      {waiting ? <>
        <p role="status">Waiting for your friend… The race starts when both maps are ready.</p>
        <ChallengePicker key={room.code} token={token} code={room.code} reserved={!!room.targeted} />
        <button className="telegram-secondary" onClick={() => void share(room.link, `Race me on ${bridges[room.track].name} for ${amount(room.reward)} ${PEPPERS[room.variety].name}!`)}><Send size={18} /> Invite on Telegram</button>
        <button className="telegram-secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(room.link); setCopied(true); }
          catch { setMessage(room.link); }
        }}>{copied ? <Check size={17} /> : <Copy size={17} />} {copied ? 'Link copied' : 'Copy link'}</button>
        <button className="telegram-plain" onClick={back}>Cancel duel</button>
      </> : <button className="telegram-primary" disabled={busy} onClick={() => void enter()}><Swords /> Join duel</button>}
    </> : !invite && <>
      <h2>Choose a bridge</h2>
      <div className="duel-grid">{(Object.keys(bridges) as Bridge[]).map(id =>
        <button key={id} className="duel-venue" aria-pressed={track === id} onClick={() => setTrack(id)}>
          <img src={art[id]} alt="" /><strong>{bridges[id].name}</strong><small>{bridges[id].direction}</small>
          {track === id && <Check size={21} />}
        </button>)}</div>
      <h2>Winner’s prize</h2>
      <div className="duel-amount">{[1000,2000,3000,4000,5000].map(value =>
        <button key={value} aria-pressed={reward === value} onClick={() => setReward(value)}>{amount(value)}</button>)}</div>
      <p>One random pepper variety. No entry fee.</p>
      <button className="telegram-primary" disabled={busy} onClick={() => void enter()}><Swords size={19} /> Create room</button>
    </>}
    {busy && <p role="status">Opening room…</p>}
    {message && <p role="alert">{message}</p>}
  </section>;
}

export function DuelHUD({ state, room }: { state?: RunState; room: Room }) {
  const duel = state?.duel;
  return <>
    <div className="duel-hud">
      <strong>{bridges[room.track].name} · 400 m</strong>
      {duel && <>
        <span>{duel.opponent} · {metres(duel.mm)} · {amount(duel.stats.xp)} XP</span>
        <small>{amount(duel.stats.collected)} peppers · {duel.stats.days} days</small>
        <progress max="400000" value={state.mm} aria-label="Your distance" />
        <progress max="400000" value={duel.mm} aria-label="Opponent distance" />
        {duel.boost && <b>Speed boost!</b>}
      </>}
    </div>
    {duel && duel.phase !== 'racing' && <div className="duel-countdown" role="status">
      {duel.phase === 'waiting' ? 'Waiting for opponent…' : duel.phase === 'done' ? 'Finish' : Math.max(1, Math.ceil(duel.remainingMS / 1000))}
    </div>}
  </>;
}

export function DuelResult({ token, room, state, close }: { token: string; room: Room; state: RunState; close: () => void }) {
  const duel = state.duel!;
  return <section className="telegram-card duel-result">
    <Trophy size={38} />
    <h1>{duel.result === 'won' ? 'You won!' : duel.result === 'lost' ? 'You lost' : 'Duel cancelled'}</h1>
    <p>{bridges[room.track].name}</p>
    <strong>You · {metres(state.mm)} &nbsp; / &nbsp; {duel.opponent} · {metres(duel.mm)}</strong>
    {duel.paid ? <><p>{duel.result === 'won' ? 'Added to your bag' : 'Opponent’s prize'}</p><Prize room={room} /></> :
      <p>No prize awarded. A runner must finish 400 m.</p>}
    {state.mm > 0 && <ShareScore token={token} mode="run" />}
    <button className="telegram-primary" onClick={close}>Back to home</button>
  </section>;
}
