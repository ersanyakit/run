import { useLayoutEffect, useRef, type ReactNode } from 'react';

import { getFruitBadge } from '../game/cropArt';
import { getPepperVariety, PEPPERS, PepperVariety } from '../game/peppers';
import './FarmSelectionWheel.css';

export function FarmSeedSelect({ value, onChange, label = 'Biber çeşidi', disabled }: {
  value: PepperVariety;
  onChange: (variety: PepperVariety) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <select aria-label={label} value={value} disabled={disabled} className="farm-command-seed"
      onChange={event => onChange(getPepperVariety(event.currentTarget.value))}>
      {Object.values(PepperVariety).map(variety => (
        <option key={variety} value={variety}>{PEPPERS[variety].name.replace(/ Pepper$/, '')}</option>
      ))}
    </select>
  );
}

export function FarmWheelFrame({ label, children }: { label: string; children: ReactNode }) {
  return <section className="farm-selection-wheel" aria-label={label}>
    <div className="farm-wheel-orbit" aria-hidden="true" />
    {children}
  </section>;
}

export function FarmWheelChoice({ index, count, label, selected, disabled, className, onClick, children }: {
  index: number; count: number; label: string; selected?: boolean; disabled?: boolean;
  className?: string; onClick: () => void; children: ReactNode;
}) {
  const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
  return <button type="button" className={`farm-wheel-seed-choice ${className ?? ''}`} title={label}
    aria-label={label} aria-pressed={selected} disabled={disabled}
    style={{ left: `${50 + Math.cos(angle) * 36.5}%`, top: `${50 + Math.sin(angle) * 36.5}%` }} onClick={onClick}>
    {children}
  </button>;
}

const pepperChoices = Object.values(PepperVariety);

export function FarmPepperOrbit({ selected, disabled, onSelect }: {
  selected?: PepperVariety; disabled?: boolean; onSelect: (variety: PepperVariety) => void;
}) {
  return pepperChoices.map((variety, index) => (
    <FarmWheelChoice key={variety} index={index} count={pepperChoices.length} label={PEPPERS[variety].name}
      selected={selected === variety} disabled={disabled} onClick={() => onSelect(variety)}>
      <img src={getFruitBadge(variety)} alt="" width="48" height="48" />
    </FarmWheelChoice>
  ));
}

export function FarmWheelDialog({ label, onClose, children, className }: {
  label: string; onClose: () => void; children: ReactNode; className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} className={`farm-selection-dialog ${className ?? ''}`} aria-label={label}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => { if (event.currentTarget === event.target) onClose(); }}>
      {children}
    </dialog>
  );
}
