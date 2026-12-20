import { useState, type CSSProperties } from 'react';
import { Check, Footprints, LockKeyhole, Trophy } from 'lucide-react';
import { getFruitBadge } from '../game/cropArt';
import { PEPPERS, PepperVariety } from '../game/peppers';
import type { Profile } from './api';
import { hudCount } from './distance';
import { playRunSound, runHaptic } from './sound';

const varieties = Object.values(PepperVariety);

function DailyGoal({ label, value, max, reward, metres = false }: {
  label: string; value: number; max: number; reward: number; metres?: boolean;
}) {
  const count = Math.max(0, Math.min(value, max));
  const completed = count === max;
  return <div className="pepper-mission" data-complete={completed}>
    <span>{label}</span>
    <b>{completed ? <><Check size={14} aria-hidden="true" /> Complete</> : `+${reward} pts`}</b>
    <progress aria-label={label} value={count} max={max} />
    <small>{hudCount(count)} / {hudCount(max)}{metres ? ' m' : ''}</small>
  </div>;
}

export function PepperCollection({ peppers, daily }: Pick<Profile, 'peppers' | 'daily'>) {
  const [active, setActive] = useState<PepperVariety>();
  const selected = active ?? varieties.find(kind => (peppers[kind] ?? 0) > 0) ?? varieties[0];
  const pepper = PEPPERS[selected];
  const count = peppers[selected] ?? 0;
  const total = varieties.reduce((sum, kind) => sum + (peppers[kind] ?? 0), 0);
  const collected = varieties.filter(kind => (peppers[kind] ?? 0) > 0).length;
  const complete = collected === varieties.length;
  const today = daily?.day === new Date().toISOString().slice(0, 10) ? daily : undefined;

  return <section className="pepper-collection" aria-labelledby="pepper-collection-title">
    <div className="pepper-album-cover">
      <header className="pepper-collection-title">
        <h1 id="pepper-collection-title">Pepper collection</h1>
        <span aria-label="Peppers in your bag" title={total.toLocaleString('en')}>
          <img src={getFruitBadge(PepperVariety.Chili)} alt="" /> {hudCount(total)}
        </span>
      </header>
      <section className="pepper-showcase" data-owned={count > 0}
        style={{ '--pepper-accent': pepper.highlight } as CSSProperties}>
        <div className="pepper-showcase-art">
          <img key={selected} src={getFruitBadge(selected)} alt="" />
          {count === 0 && <LockKeyhole size={24} aria-hidden="true" />}
        </div>
        <div className="pepper-showcase-info" aria-live="polite">
          <h2>{pepper.name}</h2>
          {count > 0 ? <p><strong>{hudCount(count)}</strong> in your bag</p> : <p>Find this pepper on a run</p>}
        </div>
      </section>
      <div className="pepper-collection-progress">
        <span>{complete ? <><Trophy size={17} aria-hidden="true" /> Collection complete</> : 'Varieties collected'}</span>
        <strong>{collected} / {varieties.length}</strong>
        <progress aria-label="Varieties collected" value={collected} max={varieties.length} />
      </div>
    </div>
    <ul className="pepper-album" aria-label="Pepper varieties">
      {varieties.map(kind => {
        const info = PEPPERS[kind];
        const quantity = peppers[kind] ?? 0;
        return <li key={kind} style={{ '--pepper-accent': info.highlight } as CSSProperties}>
          <button type="button" aria-label={`${info.name}, ${quantity ? quantity + ' collected' : 'not collected'}`}
            aria-pressed={selected === kind} data-owned={quantity > 0} onClick={() => {
              setActive(kind);
              if (quantity) playRunSound('pepper');
              runHaptic('lane');
            }}>
            <img src={getFruitBadge(kind)} alt="" />
            <span className="pepper-slot-amount">{quantity ? hudCount(quantity) : <LockKeyhole size={13} aria-hidden="true" />}</span>
            <span className="pepper-slot-name">{info.name.replace(/ Pepper$/, '')}</span>
          </button>
        </li>;
      })}
    </ul>
    <section className="pepper-missions" aria-labelledby="pepper-missions-title">
      <h2 id="pepper-missions-title"><Footprints size={19} aria-hidden="true" /> Daily goals</h2>
      <DailyGoal label="Collect peppers" value={today?.peppers ?? 0} max={30} reward={250} />
      <DailyGoal label="Run distance" value={Math.floor((today?.mm ?? 0) / 1000)} max={1000} reward={500} metres />
    </section>
  </section>;
}
