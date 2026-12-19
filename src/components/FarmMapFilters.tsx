import type { MapFilterMode } from '../game/worldMap';

interface FarmMapFiltersProps {
  mode: MapFilterMode;
  ownedCount: number;
  otherCount: number;
  onChange: (mode: MapFilterMode) => void;
}

export function FarmMapFilters({ mode, ownedCount, otherCount, onChange }: FarmMapFiltersProps) {
  if (!ownedCount && !otherCount && mode === 'all') return null;
  const filters = [
    { mode: 'all', label: 'Tümü', count: ownedCount + otherCount },
    { mode: 'mine', label: 'Benim', count: ownedCount },
    { mode: 'others', label: 'Diğer', count: otherCount },
  ] as const;

  return (
    <div role="group" aria-label="Harita tarla filtresi" className="farm-map-tabs-content">
      {filters.map(filter => (
        <button key={filter.mode} type="button" aria-pressed={mode === filter.mode}
          onClick={() => onChange(filter.mode)} className="farm-map-tab"
        >
          {filter.label} <span>{filter.count}</span>
        </button>
      ))}
    </div>
  );
}
