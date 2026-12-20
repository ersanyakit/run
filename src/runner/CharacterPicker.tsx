import { useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Grid2X2, X } from 'lucide-react';
import { FarmWheelChoice, FarmWheelDialog, FarmWheelFrame } from '../components/FarmSelectionWheel';
import { names } from './characters';
import type { Character } from './api';
import { runHaptic } from './sound';
import { LobbyRunner } from './LobbyRunner';

const choices = Object.keys(names) as Character[];

function Portrait({ character }: { character: Character }) {
  const index=choices.indexOf(character);
  return <span className="runner-portrait" aria-hidden><span style={{ backgroundPosition: `${index%3*50}% ${Math.floor(index/3)*50}%` }} /></span>;
}

const renders = import.meta.glob<string>('../../backend/cardart/runners/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

const colors: Record<Character, string> = {
  sumo: '#ffa466', sheikh: '#ffce6a', athlete: '#85ffb2', bald: '#ff9b64',
  mei: '#ff98c8', blonde: '#8edbff', noor: '#d4bbff', mali: '#ff909c', max: '#6bffe3',
};

function RunnerImage({ character, className }: { character: Character; className: string }) {
  return <img className={className} src={renders[`../../backend/cardart/runners/${character}.webp`]} alt="" draggable={false} />;
}

function adjacentRunner(character: Character, step: number) {
  return choices[(choices.indexOf(character) + step + choices.length) % choices.length];
}

function HomeRunnerStage({ value, choose, roster }: {
  value: Character;
  choose: (character: Character) => void;
  roster: (character: Character) => void;
}) {
  const [preview, setPreview] = useState<Character>();
  const swipe = useRef<{ id: number; x: number; y: number } | undefined>(undefined);
  const current = preview ?? value;
  const selected = value === current;
  function step(offset: number) {
    setPreview(previous => adjacentRunner(previous ?? value, offset));
    runHaptic('lane');
  }
  return <section className="home-runner" aria-label="Choose your runner"
    style={{ '--runner-accent': colors[current] } as React.CSSProperties}>
    <div className="home-runner-stage" onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    }} onPointerUp={event => {
      const start = swipe.current;
      if (!start || start.id !== event.pointerId) return;
      swipe.current = undefined;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
    }} onLostPointerCapture={() => { swipe.current = undefined; }}>
      <span className="home-runner-platform" aria-hidden="true" />
      <LobbyRunner key={current} character={current} fallback={renders[`../../backend/cardart/runners/${current}.webp`]} />
    </div>
    <button type="button" className="home-roster" onClick={() => {
      roster(current);
      setPreview(undefined);
    }} aria-haspopup="dialog"><Grid2X2 size={16} aria-hidden="true" /> All runners</button>
    <button type="button" className="home-runner-arrow home-runner-prev" aria-label="Previous runner" onClick={() => step(-1)}><ChevronLeft /></button>
    <button type="button" className="home-runner-arrow home-runner-next" aria-label="Next runner" onClick={() => step(1)}><ChevronRight /></button>
    <div className="home-runner-info">
      <div className="home-runner-name" aria-live="polite">
        <strong>{names[current]}</strong>
        {selected && <small><Check size={13} aria-hidden="true" /> Selected runner</small>}
      </div>
      {!selected && <button type="button" className="home-runner-equip" onClick={() => {
        choose(current);
        setPreview(undefined);
        runHaptic('lane');
      }}>Select {names[current]}</button>}
    </div>
  </section>;
}

export function CharacterPicker({ value, choose, home = false }: { value: Character; choose: (value: Character) => void; home?: boolean }) {
  const [draft, setDraft] = useState<Character>();
  const close = () => setDraft(undefined);
  return <>
    {home ? <HomeRunnerStage value={value} choose={choose} roster={setDraft} /> : <button type="button" aria-haspopup="dialog" className="runner-pick" onClick={() => setDraft(value)} aria-label={'Choose runner, ' + names[value]}>
      <Portrait character={value} />
      <span><small>Runner</small><strong>{names[value]}</strong></span>
      <span className="runner-change">Change <ChevronRight size={16} /></span>
    </button>}
    {draft && <FarmWheelDialog label="Choose runner" className="runner-wheel" onClose={close}>
      <FarmWheelFrame label="Runners">
        {choices.map((id, index) =>
          <FarmWheelChoice key={id} index={index + .5} count={choices.length} label={names[id]} selected={draft === id}
            onClick={() => { setDraft(id); runHaptic('lane'); }}>
            <Portrait character={id} />
          </FarmWheelChoice>)}
        <div className="farm-wheel-center">
          <div className="farm-wheel-hub">
            <Portrait character={draft} />
            <strong>{names[draft]}</strong>
          </div>
          <button className="farm-wheel-commit" onClick={() => { choose(draft); close(); }}>
            <Check size={16} /> <strong>Select</strong>
          </button>
        </div>
        <div className="farm-wheel-tools"><button className="farm-wheel-close" onClick={close} aria-label="Close"><X /></button></div>
      </FarmWheelFrame>
    </FarmWheelDialog>}
  </>;
}
