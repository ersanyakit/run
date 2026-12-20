import { useEffect, useState } from 'react';
import { ChevronsDown, ChevronsLeft, ChevronsRight, ChevronsUp, Flame, Gauge, Magnet, Route } from 'lucide-react';
import { RunnerBadge } from './RunnerBadge';
import type { RunState } from './api';

function obstacleHint({ obstacles, lane, mm, speedMM }: RunState) {
  const gate = obstacles?.[0];
  if (!gate || !speedMM) return;
  const seconds = (gate.at - mm) / speedMM;
  if (seconds > 1.75) return;
  if (gate.kind === 'dodge') {
    if (!(gate.mask & (1 << lane))) return { label: 'Hold lane', icon: Route, ready: true };
    const left = lane > 0 && (!(gate.mask & (1 << (lane-1))) || lane === 2);
    return { label: left ? 'Left' : 'Right', icon: left ? ChevronsLeft : ChevronsRight, ready: true };
  }
  const ready = seconds <= .53;
  const jump = gate.kind === 'jump';
  return { label: jump ? 'Jump' : 'Slide', icon: jump ? ChevronsUp : ChevronsDown, ready, timed: true };
}

export function RunFeedback({ state }: { state: RunState }) {
  const [bonus, setBonus] = useState(0);
  useEffect(() => {
    if (state.dailyBonus) setBonus(state.dailyBonus);
  }, [state.dailyBonus]);
  useEffect(() => {
    if (!bonus) return;
    const timer = window.setTimeout(() => setBonus(0), 1600);
    return () => clearTimeout(timer);
  }, [bonus]);
  if (state.duel && state.duel.phase !== 'racing') return null;
  const hint = obstacleHint(state);
  const Icon = hint?.icon ?? Gauge;
  const combo = 1 + Math.min(4, Math.floor((state.combo-1)/5));
  return <div className="run-signals" data-duel={!!state.duel}>
    <div className="run-feedback">
      <strong><RunnerBadge kind="score" />{state.score.toLocaleString('en')} <small>pts</small></strong>
      {state.combo > 1 && <b key={state.combo}><Flame size={16} fill="#ff7223" />{state.combo} streak{combo > 1 && ' ×' + combo}</b>}
      {state.magnetMS > 0 && <span><Magnet size={15} strokeWidth={3} aria-label="Magnet" />{Math.ceil(state.magnetMS/1000)}s</span>}
      {state.doubleMS > 0 && <span>2× {Math.ceil(state.doubleMS/1000)}s</span>}
      {(state.shareUntilMM ?? 0)>state.mm && <span>𝕏 {Math.min(4,1+(state.sharedKM ?? 0))}× · {Math.ceil((state.shareUntilMM!-state.mm)/1000)} m</span>}
      {bonus > 0 && <span>Daily +{bonus}</span>}
    </div>
    {(hint || state.stumbleMS > 350) &&
      <div className="run-hint" data-ready={hint?.ready} data-hit={!hint} key={hint?.label ?? 'hit'}>
        <Icon size={22} strokeWidth={3} aria-hidden="true" />
        {hint?.label ?? (state.caughtMS ? 'Caught!' : 'Slowed')}
        {hint?.timed && <small>{hint.ready ? 'Now' : 'Ahead'}</small>}
      </div>}
  </div>;
}
