import { useEffect, useRef, useState } from 'react';
import { ChevronRight, CircleUserRound, X } from 'lucide-react';
import { call, type Player } from './api';

type Identity = Pick<Player, 'name' | 'photo'>;
type Member = Identity & { self: boolean };

export function Avatar({ player }: { player: Identity }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [player.photo]);
  return <span className="telegram-profile-photo">
    {player.photo && !failed
      ? <img src={player.photo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : <CircleUserRound aria-hidden="true" />}
  </span>;
}

export function OnlinePlayers({ token, online, running }: {
  token: string; online: { count: number; revision: number }; running: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<Member[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  // Fetch identities only while the list is open. Socket revisions include
  // replacements even when the number of connected accounts stays the same.
  useEffect(() => {
    if (!open) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void call<{ players: Member[] }>('online', token).then(({ players }) => {
        if (current) { setMembers(players); setFailed(false); }
      }).catch(() => { if (current) setFailed(true); });
    }, 100);
    return () => { current = false; window.clearTimeout(timer); };
  }, [open, online.revision, token, retry]);

  return <>
    <button type="button" className="runner-online" aria-haspopup="dialog"
      onClick={() => { dialog.current?.showModal(); setOpen(true); }}>
      {online.count.toLocaleString('en')} online <ChevronRight aria-hidden size={13} />
    </button>
    <dialog ref={dialog} className="runner-sheet" aria-label="Online runners"
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}
      onClose={() => { setOpen(false); setMembers(undefined); setFailed(false); }}>
      <section>
        <header><h2>Online runners <span>{online.count}</span></h2>
          <button aria-label="Close" onClick={() => dialog.current?.close()}><X size={20} /></button>
        </header>
        {failed ? <button className="telegram-secondary" onClick={() => setRetry(v => v+1)}>Retry</button>
          : !members ? <p role="status">Loading runners…</p>
          : <ul>{members.map((player, i) => <li key={i}>
            <Avatar player={player} /><strong>{player.name}</strong>{player.self && <small>You</small>}
          </li>)}</ul>}
        {running && <p>Your run continues while this list is open.</p>}
      </section>
    </dialog>
  </>;
}
