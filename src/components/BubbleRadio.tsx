import { Check } from 'lucide-react';
import { useState } from 'react';

interface BubbleRadioProps {
  name: string;
  value: string;
  label: string;
  accessibleLabel?: string;
  imageSrc: string | undefined;
  checked: boolean;
  onChange: () => void;
}

export function BubbleRadio({ name, value, label, accessibleLabel, imageSrc, checked, onChange }: BubbleRadioProps) {
  const [pressed, setPressed] = useState(false);

  return (
    <label
      className="group/bubble flex min-w-0 cursor-pointer touch-manipulation flex-col items-center gap-1.5 text-center"
      data-pressed={pressed}
      onPointerDown={event => { if (event.isPrimary && event.button === 0) setPressed(true); }}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
    >
      <input
        type="radio"
        name={name}
        value={value}
        aria-label={accessibleLabel}
        checked={checked}
        onChange={onChange}
        className="peer sr-only"
      />
      <span className="relative grid size-12 place-items-center rounded-full border-2 border-[var(--glass-line)] p-0.5 transition-colors group-hover/bubble:border-[var(--glass-green)] peer-checked:border-[var(--glass-green)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--glass-green)]">
        <span className="size-full overflow-hidden rounded-full bg-[var(--inspector-frame)]">
          <img
            src={imageSrc}
            alt=""
            width="48"
            height="48"
            draggable={false}
            className="size-full object-contain group-data-[pressed=true]/bubble:translate-y-0.5 group-data-[pressed=true]/bubble:scale-90 motion-safe:transition-transform motion-safe:duration-100"
          />
        </span>
        {checked && (
          <span className="absolute -right-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full bg-[var(--inspector-primary)] text-white">
            <Check size={10} strokeWidth={3} aria-hidden="true" />
          </span>
        )}
      </span>
      <span className="text-[11px] leading-tight text-[var(--glass-ink)] peer-checked:font-bold peer-checked:text-[var(--glass-green)]">
        {label}
      </span>
    </label>
  );
}
