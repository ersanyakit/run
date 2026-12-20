import { useEffect, useState } from 'react';
import { Search, Send, Swords, X } from 'lucide-react';
import { call, type Player } from './api';
import { Avatar } from './OnlinePlayers';
import { bridges, type Bridge } from './bridges';

export interface Challenge {
  code: string;
  host: string;
  track: Bridge;
}

type Opponent = Pick<Player, 'id' | 'name' | 'photo'> & { online: boolean };

export function ChallengePicker({ token, code, reserved }: { token: string; code: string; reserved: boolean }) {
  const [query, setQuery] = useState('');
  const [players, setPlayers] = useState<Opponent[]>();
  const [selected, setSelected] = useState<Opponent>();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ name: string; telegram: boolean }>();
  const [searchError, setSearchError] = useState(false);
  const [sendError, setSendError] = useState('');

  useEffect(() => {
    if (reserved || result) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void call<{ players: Opponent[] }>('duels/opponents?q=' + encodeURIComponent(query.trim()), token).then(data => {
        if (!active) return;
        setPlayers(data.players);
        setSearchError(false);
      }).catch(() => { if (active) setSearchError(true); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [token, query, reserved, result]);

  async function send() {
    if (!selected || sending || reserved) return;
    setSending(true);
    setSendError('');
    try {
      const reply = await call<{ telegram: boolean }>('duels/' + code + '/challenge', token, { opponent: selected.id });
      setResult({ name: selected.name, telegram: reply.telegram });
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Could not send the challenge.');
    } finally { setSending(false); }
  }

  if (result) return <p className="duel-challenge-result" role="status">
    {result.telegram ? `Battle invitation sent to ${result.name} on Telegram.` :
      `Battle invitation sent in ChiliRun to ${result.name}. Telegram could not deliver it. You can share the room link with them.`}
  </p>;
  if (reserved && !sending) return <p className="duel-challenge-result" role="status">This room is reserved for your invited opponent.</p>;

  return <section className="duel-challenge-picker" aria-label="Choose an opponent">
    <h2>Choose an opponent</h2>
    <label className="duel-opponent-search"><Search size={16} aria-hidden="true" />
      <input type="search" placeholder="Search players" aria-label="Search players" maxLength={80} value={query}
        onChange={event => { setQuery(event.target.value); setPlayers(undefined); setSearchError(false); }} disabled={sending} />
    </label>
    {searchError ? <p role="status">Could not load players. Try another search.</p> :
      !players ? <p role="status">Finding players…</p> : players.length === 0 ? <p role="status">No players found.</p> :
        <ul className="duel-opponents">{players.map(player => <li key={player.id}>
          <button type="button" aria-pressed={selected?.id === player.id} onClick={() => setSelected(player)} disabled={sending}>
            <Avatar player={player} /><strong>{player.name}</strong>{player.online && <small>Online</small>}
          </button>
        </li>)}</ul>}
    <button type="button" className="telegram-primary" disabled={!selected || sending || reserved} onClick={() => void send()}>
      <Send size={17} /> {sending ? 'Sending challenge…' : selected ? `Challenge ${selected.name}` : 'Send challenge'}
    </button>
    {sendError && <p role="alert">{sendError}</p>}
  </section>;
}

export function IncomingChallenge({ challenge, canOpen, open, dismiss }: {
  challenge: Challenge; canOpen: boolean; open: () => void; dismiss: () => void;
}) {
  return <aside className="incoming-challenge" aria-label="Duel challenge">
    <Swords size={21} aria-hidden="true" />
    <div aria-live="polite"><strong>{challenge.host} challenged you!</strong><small>{bridges[challenge.track]?.name ?? 'Bridge duel'}</small></div>
    <button type="button" className="incoming-join" onClick={open} disabled={!canOpen}>Join the battle</button>
    <button type="button" className="incoming-dismiss" aria-label="Dismiss challenge" onClick={dismiss}><X size={18} /></button>
  </aside>;
}
