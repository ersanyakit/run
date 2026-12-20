import { useState } from 'react';
import { Share2, Zap } from 'lucide-react';
import { call, type RunState } from './api';
import { scoreIntent } from './shareMentions';

interface Boost { km: number; multiplier: number }
interface Card { boost?: Boost; url: string; text: string }
interface Props { token: string; mode: 'run' | 'total' | 'score'; run?: RunState }

function XMark() {
  return <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M2 2h6.3l5.1 7L19.5 2H22l-7.4 8.5L22.7 22h-6.3l-5.7-8-7 8H1.2l8.3-9.5L2 2Zm3.4 1.8 12 16.4h2L7.4 3.8h-2Z" />
  </svg>;
}

export function ShareScore({ token, mode, run }: Props) {
  const solo = run && !run.duel;
  const mm = run?.mm ?? 0;
  const km = Math.floor(mm / 1_000_000);
  const earned = run?.sharedKM ?? 0;
  const [sharing,setSharing] = useState(false);
  const [note,setNote] = useState('');

  const share = async () => {
    if (sharing) return;
    setSharing(true);
    setNote('');
    const app = window.Telegram?.WebApp;
    let tab: Window | null = null;
    try {
      // Reserve the browser tab during the tap. Telegram opens the intent
      // through its own bridge. Neither path shares a file with the OS.
      if (!app?.openLink) {
        tab=window.open('about:blank','_blank');
        if (tab) tab.opener=null;
      }
      const card=await call<Card>('cards',token,{mode});
      const intent=scoreIntent(card.text,card.url);
      if (app?.openLink) app.openLink(intent);
      else if (tab && !tab.closed) tab.location.replace(intent);
      else {
        setNote('Allow pop-ups and tap Share on X again.');
        return;
      }
      // A handoff is enough. Never ask for a public URL or contact X to verify.
      if (run && card.boost && earned<=card.boost.km) {
        const payload={runID:run.id,km:card.boost.km};
        try {
          await call('cards/boost',token,payload);
        } catch {
          try { await call('cards/boost',token,payload); }
          catch { setNote('Could not apply the boost. Check your connection.'); }
        }
      }
    } catch {
      tab?.close();
      setNote('Could not open X. Tap Share on X to retry.');
    } finally {
      setSharing(false);
    }
  };

  return <>
    <button className={run ? 'x-share run-share' : 'x-share board-share'} data-boost={solo ? (earned > km ? 'active' : 'ready') : undefined} type="button"
      aria-label="Share on X" disabled={sharing} aria-busy={sharing} onClick={() => void share()}>
      <span className="x-emblem"><XMark /></span>{sharing ? <span>Opening…</span> : solo ? <>
        <span className="x-prize">{earned>km ? 'Boost on' : 'Share now'}<strong><Zap size={13} fill="currentColor" />{earned>km ? Math.min(4,1+earned)+'× pts' : 'Earn '+Math.min(4,2+km)+'×'}</strong></span>
        <i style={{transform:'scaleX('+(mm%1_000_000)/1_000_000+')'}} />
      </> : <><span>Share{!run && ' on X'}</span>{!run && <Share2 size={17} />}</>}
    </button>
    {note && <p className="score-share-error" role="alert">{note}</p>}
  </>;
}
