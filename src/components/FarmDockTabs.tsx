import type { LucideIcon } from 'lucide-react';

interface FarmDockItem<Id> {
  id: Id;
  label: string;
  icon: LucideIcon;
}

export function FarmDockTabs<Id extends string>({ items, active, onSelect, label }: {
  items: readonly FarmDockItem<Id>[];
  active?: Id;
  onSelect: (id: Id) => void;
  label: string;
}) {
  return <nav className="farm-dock-tabs" aria-label={label}>
    {items.map(({ id, label, icon: Icon }) => (
      <button type="button" key={id} aria-pressed={active === id} onClick={() => onSelect(id)}>
        <span className="farm-dock-medal"><Icon size={23} strokeWidth={1.65} aria-hidden="true" /></span>
        <span className="farm-dock-label">{label}</span>
      </button>
    ))}
  </nav>;
}
