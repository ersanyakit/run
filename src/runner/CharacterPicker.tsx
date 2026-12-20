import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { FarmWheelChoice, FarmWheelDialog, FarmWheelFrame } from '../components/FarmSelectionWheel';
import { sprites, names } from './characters';
import type { Character } from './api';
import { runHaptic } from './sound';

function Portrait({ character }: { character: Character }) {
  return <span className="runner-portrait" aria-hidden style={{ backgroundImage: `url("${sprites[character]}")` }} />;
}

export function CharacterPicker({ value, choose }: { value: Character; choose: (value: Character) => void }) {
  const [draft, setDraft] = useState<Character>();
  const close = () => setDraft(undefined);
  return <>
    <button className="runner-pick" onClick={() => setDraft(value)} aria-label={'Choose runner, ' + names[value]}>
      <Portrait character={value} />
      <span><small>Runner</small><strong>{names[value]}</strong></span>
    </button>
    {draft && <FarmWheelDialog label="Choose runner" className="runner-wheel" onClose={close}>
      <FarmWheelFrame label="Runners">
        {(Object.keys(names) as Character[]).map((id, index) =>
          <FarmWheelChoice key={id} index={index} count={3} label={names[id]} selected={draft === id}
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
