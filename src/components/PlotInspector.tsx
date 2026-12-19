import { useEffect, useId, useRef, useState } from 'react';
import { BubbleRadio } from './BubbleRadio';
import { PanelGlass } from './PanelGlass';
import { FarmMapFilters } from './FarmMapFilters';
import type { FarmPlacementPreview } from '../game/farmFootprint';
import { formatChz } from '../game/landPricing';
import type { ChainRegion } from '../game/farmWeb3';
import type { VillageCommandCategory } from '../game/village';
import { getCultivationCommand, getFarmQuote, getPurchaseCommand } from '../game/farmCommand';
import { getCropArtwork, getFruitBadge } from '../game/cropArt';
import { CROP_STAGES, DEFAULT_PEPPER, PEPPERS, PepperVariety, getCropStage, getPepperVariety } from '../game/peppers';
import {
  Sprout,
  MapPin,
  Users,
  Plus,
  ChevronDown,
  Check,
  Hammer,
  Layers3,
  Search,
  LoaderCircle,
  X,
} from 'lucide-react';
import {
  FarmPlot,
  GameState,
  formatCompactPEPPER,
  getPlotAreaM2,
} from '../game/economy';
import {
  OtherPlayerFarm,
  type MapFilterMode,
  findFirstEmptySlot,
} from '../game/worldMap';

export interface PlotInspectorProps {
  state: GameState;
  regions: ReadonlyMap<string, ChainRegion>;
  otherFarms: readonly OtherPlayerFarm[];
  walletConnected: boolean;
  walletConnecting: boolean;
  walletError?: string;
  walletBalance?: bigint;
  saleReady: boolean;
  farmingPaused: boolean;
  chainMessage?: string;
  isTransacting: boolean;
  mapFilter: MapFilterMode;
  onMapFilterChange: (mode: MapFilterMode) => void;
  selectedSlot: number;
  selectedOtherFarm: OtherPlayerFarm | null;
  onStartBuilding: () => void;
  batchReview: FarmPlacementPreview[] | null;
  selectedCount: number;
  onReviewBatch: () => void;
  batchPending: number;
  onRemoveBatchPlot: (preview: FarmPlacementPreview) => void;
  onLocateBatchPlot: (preview: FarmPlacementPreview) => void;
  onSelectBatchPlot: (preview: FarmPlacementPreview) => void;
  defaultPlantingVariety: PepperVariety;
  onDefaultPlantingVarietyChange: (variety: PepperVariety) => void;
  parcelVarieties: ReadonlyMap<FarmPlacementPreview, PepperVariety>;
  onParcelVarietyChange: (preview: FarmPlacementPreview, variety: PepperVariety) => void;
  onConnectWallet: () => void;
  onClose: () => void;
  parcelError: string | null;
  onSelectSlot: (slotIndex: number) => void;
  onClearExternalSelection: () => void;
  onLocateOwnPlot: (plot: FarmPlot) => void;
  onLocateOtherFarm: (farm: OtherPlayerFarm) => void;
  onSelectOtherFarm: (farm: OtherPlayerFarm) => void;
  onCultivate: (slotIndex: number) => void;
  onOpenVillage: (plot: FarmPlot, category?: VillageCommandCategory) => void;
  onVisitVillage: (farm: OtherPlayerFarm) => void;
}

const CROP_STAGE_LABELS = [
  'Yeni ekildi', 'Çimleniyor', 'Filizleniyor', 'Fide gelişimi', 'Yapraklanıyor', 'Tomurcuklanıyor',
  'Çiçekleniyor', 'Meyve tutuyor', 'Biber gelişiyor', 'Olgunlaşıyor', 'Hasada hazır', 'Hasat edildi',
];

function GrowthAnimation({ variety, className }: { variety: PepperVariety; className: string }) {
  const [frame, setFrame] = useState(10);
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let interval: number | undefined;
    const syncMotion = () => {
      window.clearInterval(interval);
      setFrame(motion.matches ? 10 : 0);
      if (!motion.matches) {
        interval = window.setInterval(() => setFrame(current => (current + 1) % CROP_STAGES.length), 650);
      }
    };
    syncMotion();
    motion.addEventListener('change', syncMotion);
    return () => {
      window.clearInterval(interval);
      motion.removeEventListener('change', syncMotion);
    };
  }, [variety]);
  return (
    <img
      src={getCropArtwork(variety, CROP_STAGES[frame])}
      alt={`${PEPPERS[variety].name} from planting to harvest`}
      width="288"
      height="240"
      decoding="async"
      className={className}
    />
  );
}

function PepperVarietyPicker({ value, onChange, disabled }: {
  value: PepperVariety;
  onChange: (variety: PepperVariety) => void;
  disabled?: boolean;
}) {
  const groupName = useId();

  return (
    <fieldset disabled={disabled} className="min-w-0 disabled:opacity-60">
      <legend className="mb-2 text-xs font-semibold text-[var(--glass-green)]">Biber çeşidi</legend>
      <div className="grid grid-cols-4 gap-x-1 gap-y-2">
        {Object.values(PepperVariety).map((variety) => {
          const { name } = PEPPERS[variety];

          return (
            <BubbleRadio
              key={variety}
              name={groupName}
              value={variety}
              label={name.replace(/ Pepper$/, '')}
              accessibleLabel={name}
              imageSrc={getFruitBadge(variety)}
              checked={value === variety}
              onChange={() => onChange(variety)}
            />
          );
        })}
      </div>
    </fieldset>
  );
}

function SelectedPlotCard({ preview, number, variety, price, expanded, showSeedPicker, seedDisabled, onToggle, onRemove, onLocate, onVarietyChange }: {
  preview: FarmPlacementPreview;
  number: number;
  variety: PepperVariety;
  price: number;
  expanded: boolean;
  showSeedPicker: boolean;
  seedDisabled: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onLocate: () => void;
  onVarietyChange: (variety: PepperVariety) => void;
}) {
  const pickerId = useId();
  const [removePressed, setRemovePressed] = useState(false);

  return (
    <li className="farm-inspector-card farm-selected-plot">
      <button type="button" aria-expanded={expanded} aria-controls={pickerId}
        onClick={onToggle} className="farm-selected-plot-toggle"
      >
        {showSeedPicker ? <img src={getFruitBadge(variety)} alt="" width="96" height="96" className="size-10 shrink-0 object-contain" />
          : <MapPin size={24} aria-hidden="true" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs text-[var(--glass-muted)]">
            {preview.selection.regionLabel}{preview.placement === 'region' ? ' · Bölgenin tamamı' : ''}
          </span>
          {showSeedPicker && <span className="block text-sm font-bold">#{number} · {PEPPERS[variety].name}</span>}
          <span className="block text-xs text-[var(--glass-muted)]">{preview.areaM2.toLocaleString('tr-TR')} m² · {formatChz(price, 'tr-TR')} CHZ</span>
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`${preview.selection.regionLabel} seçimini kaldır`}
        className="farm-selected-plot-remove"
        data-pressed={removePressed}
        onPointerDown={event => { if (event.isPrimary && event.button === 0) setRemovePressed(true); }}
        onPointerUp={() => setRemovePressed(false)}
        onPointerCancel={() => setRemovePressed(false)}
        onPointerLeave={() => setRemovePressed(false)}
      >
        <span aria-hidden="true"><X size={18} /></span>
      </button>
      <div id={pickerId} hidden={!expanded} className="farm-selected-plot-picker">
        {expanded && (
          <>
            <button type="button" onClick={onLocate} className="mb-2 flex min-h-9 cursor-pointer items-center gap-1.5 text-xs font-semibold text-[var(--glass-green)] hover:underline">
              <MapPin size={14} aria-hidden="true" /> {preview.placement === 'region' ? 'Bölgeyi haritada göster' : 'Locate plot'}
            </button>
            {showSeedPicker && <PepperVarietyPicker value={variety} onChange={onVarietyChange} disabled={seedDisabled} />}
          </>
        )}
      </div>
    </li>
  );
}

export function PlotInspector({
  state,
  regions, otherFarms, walletConnected, walletConnecting, walletError, walletBalance, saleReady, farmingPaused, chainMessage, isTransacting,
  mapFilter,
  onMapFilterChange,
  selectedSlot,
  selectedOtherFarm,
  onStartBuilding,
  batchReview,
  selectedCount,
  onReviewBatch,
  batchPending,
  onRemoveBatchPlot,
  onLocateBatchPlot,
  defaultPlantingVariety,
  onDefaultPlantingVarietyChange,
  parcelVarieties,
  onParcelVarietyChange,
  onClose,
  parcelError,
  onSelectSlot,
  onClearExternalSelection,
  onLocateOwnPlot,
  onLocateOtherFarm,
  onSelectOtherFarm,
  onCultivate,
  onOpenVillage,
  onVisitVillage,
}: PlotInspectorProps) {
  const quote = getFarmQuote(batchReview ?? [], regions);
  const { count: batchCount, prices: parcelPrices } = quote;
  const purchase = getPurchaseCommand(quote, {
    walletConnected, walletConnecting, walletError, walletBalance, saleReady, chainMessage, isTransacting, batchPending,
  });
  const rateLabel = 'Zincir tarifesi · 148.940.000 m² başına 1 CHZ';
  const [editingParcel, setEditingParcel] = useState<FarmPlacementPreview | null>();
  const openParcel = batchReview?.find(preview => preview === editingParcel);
  const [isPlotPickerOpen, setIsPlotPickerOpen] = useState(false);
  const [plotQuery, setPlotQuery] = useState('');
  const plotPickerButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const sheetStart = useRef<number | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const plot: FarmPlot | null = state.plots[selectedSlot] ?? null;

  const availableSlot = findFirstEmptySlot(state.plots);
  const ownedPlots = state.plots.filter((entry): entry is FarmPlot => entry !== null);
  const ownedCount = ownedPlots.length;
  const activeOwnPlot = selectedOtherFarm ? null : plot;
  const activePepper = activeOwnPlot ? PEPPERS[getPepperVariety(activeOwnPlot.pepperVariety)].name : '';
  const cropStage = activeOwnPlot?.chainCropReadyAt ? getCropStage(activeOwnPlot) : undefined;
  const hasCrop = !!cropStage;
  const cultivation = activeOwnPlot && getCultivationCommand(activeOwnPlot, { farmingPaused, saleReady, isTransacting });
  const query = plotQuery.trim().toLowerCase();
  const visiblePlots = isPlotPickerOpen && query ? ownedPlots.filter(entry =>
    `plot ${entry.slotIndex + 1} ${PEPPERS[getPepperVariety(entry.pepperVariety)].name} ${entry.geo?.label ?? ''}`
      .toLowerCase().includes(query)) : ownedPlots;
  const isReviewing = batchReview !== null;
  useEffect(() => { closeButton.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = 0; }, [selectedSlot, selectedOtherFarm?.id, isReviewing]);
  useEffect(() => {
    setIsPlotPickerOpen(false);
    setPlotQuery('');
  }, [selectedSlot, selectedOtherFarm?.id, isReviewing]);

  const closePicker = () => {
    setIsPlotPickerOpen(false);
    setPlotQuery('');
  };

  return (
    <aside
      aria-labelledby="farm-inspector-title"
      className="farm-inspector relative flex min-h-0 w-full flex-col overflow-hidden"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        if (isPlotPickerOpen) {
          closePicker();
          plotPickerButton.current?.focus();
        } else onClose();
      }}
    >
      <PanelGlass />
      <div className="farm-sheet-grip" aria-hidden="true"
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          sheetStart.current = event.clientY;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerCancel={() => { sheetStart.current = null; }}
        onPointerUp={event => {
          const start = sheetStart.current;
          sheetStart.current = null;
          if (start !== null && event.clientY - start > 44) onClose();
        }}
      />
      <header className="farm-inspector-header relative z-10 shrink-0 px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="farm-inspector-icon"><Sprout size={18} aria-hidden="true" /></span>
            <div className="min-w-0">
              <h2 id="farm-inspector-title" className="truncate text-lg font-bold tracking-tight">
                {isReviewing ? 'Arazi seçimi' : selectedOtherFarm ? 'Oyuncu tarlası' : !plot ? 'Tarla seç' : 'Tarlam'}
              </h2>
              {activeOwnPlot?.geo?.label && !isReviewing && (
                <p className="truncate text-xs text-[var(--glass-muted)]">{activeOwnPlot.geo.label}</p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {!isReviewing && plot && <button type="button" aria-label="Yeni tarla seç" title="Yeni tarla seç"
              onClick={() => { closePicker(); onSelectSlot(availableSlot); }}
              className="farm-inspector-icon-button">
              <Plus size={18} aria-hidden="true" />
            </button>}
            <button type="button" ref={closeButton} onClick={onClose} aria-label="Tarla panelini kapat"
              className="farm-inspector-icon-button">
              <X size={19} aria-hidden="true" />
            </button>
          </div>
        </div>

        <FarmMapFilters mode={mapFilter} ownedCount={ownedCount} otherCount={otherFarms.length} onChange={onMapFilterChange} />
        {!isReviewing && (
          selectedOtherFarm?.region ? (
            <button type="button" className="farm-village-entry" onClick={() => onVisitVillage(selectedOtherFarm)}>
              Köyü ziyaret et
            </button>
          ) : walletConnected && activeOwnPlot?.geo?.region ? (
            <div className="farm-village-entry-actions">
              <button type="button" className="farm-village-entry" onClick={() => onOpenVillage(activeOwnPlot)}>
                Köyü yönet
              </button>
              <button type="button" className="farm-village-entry" onClick={() => onOpenVillage(activeOwnPlot, 'build')}>
                <Hammer size={17} aria-hidden="true" /> İnşa
              </button>
            </div>
          ) : null
        )}
      </header>
      <div ref={bodyRef} className="farm-inspector-body relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-4">
        {isReviewing && batchCount > 0 && <button type="button" className="farm-mobile-command-launch" aria-haspopup="dialog"
          onClick={onStartBuilding}>
          <Hammer size={21} aria-hidden="true" />
          <span><strong>{batchReview?.at(-1)?.selection.regionLabel}</strong><small>İnşa çarkını aç</small></span>
          {purchase.value && <span className="farm-mobile-command-value">{purchase.value}</span>}
          <ChevronDown size={16} aria-hidden="true" />
        </button>}
        {!isReviewing && activeOwnPlot && (cultivation?.kind === 'harvest' || cultivation?.kind === 'plant') && (
          <button type="button" className="farm-village-entry" disabled={!cultivation.enabled}
            onClick={() => onCultivate(activeOwnPlot.slotIndex)}>{cultivation.kind === 'plant' ? 'Bölgeye biber ek' : 'Bölge hasadını al'}</button>
        )}
        {!isReviewing && selectedCount > 0 && (
          <button type="button" onClick={onReviewBatch} className="farm-plot-chip mb-2 min-h-11 w-full rounded-xl px-3 text-xs font-semibold">
            {selectedCount} seçili parseli incele
          </button>
        )}
        {!isReviewing && ownedCount > 0 && (
          <button type="button" ref={plotPickerButton} aria-expanded={isPlotPickerOpen}
            aria-controls="farm-plot-picker"
            onClick={() => {
              if (isPlotPickerOpen) closePicker();
              else {
                if (bodyRef.current) bodyRef.current.scrollTop = 0;
                setIsPlotPickerOpen(true);
              }
            }}
            className="farm-plot-switcher mb-3"
          >
            <Layers3 size={18} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">
                {activeOwnPlot ? activePepper : 'Tarla seç'}
              </span>
              <span className="block truncate text-[11px] text-[var(--glass-muted)]">
                {activeOwnPlot ? `Parsel ${activeOwnPlot.slotIndex + 1} · ${getPlotAreaM2(activeOwnPlot).toLocaleString('tr-TR')} m²`
                  : `${ownedCount} tarla`}
              </span>
            </span>
            <ChevronDown size={17} aria-hidden="true" />
          </button>
        )}
        {isReviewing ? (
          <div className="space-y-3" data-farm-selection-details tabIndex={-1}>
            {batchPending > 0 && (
              <p role="status" className="farm-inspector-card flex items-center gap-2 p-3 text-sm">
                <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> Bölge sınırı yükleniyor…
              </p>
            )}
            {parcelError && <p role="alert" className="farm-inspector-card p-3 text-sm text-[var(--glass-red)]">{parcelError}</p>}
            {!batchCount && !batchPending && !parcelError && <p className="farm-inspector-card p-3 text-sm">İnşa etmek için haritadan bir bölge seç.</p>}
            {batchCount > 0 && <div className="farm-inspector-card p-3" role="status">
              <p className="text-xs text-[var(--glass-muted)]">{rateLabel}</p>
            </div>}
            <ul className="space-y-2" aria-label="Selected plots">
              {batchReview.map((preview, index) => {
                const expanded = openParcel === preview;

                return (
                  <SelectedPlotCard
                    key={preview.location.region?.id ?? `${preview.location.lat}:${preview.location.lng}`}
                    preview={preview}
                    number={index + 1}
                    variety={parcelVarieties.get(preview) ?? DEFAULT_PEPPER}
                    price={parcelPrices[index]}
                    expanded={expanded}
                    showSeedPicker={batchCount > 1}
                    seedDisabled={!walletConnected}
                    onToggle={() => setEditingParcel(expanded ? null : preview)}
                    onRemove={() => onRemoveBatchPlot(preview)}
                    onLocate={() => onLocateBatchPlot(preview)}
                    onVarietyChange={next => onParcelVarietyChange(preview, next)}
                  />
                );
              })}
            </ul>
          </div>
        ) : <>
        <section id="farm-plot-picker" aria-label="Tarlalarım" hidden={!isPlotPickerOpen}>
          {isPlotPickerOpen && (
            <>
              {ownedCount >= 6 && (
                <label className="farm-plot-search mb-3">
                  <Search size={16} aria-hidden="true" />
                  <input type="search" aria-label="Tarlalarda ara" placeholder="Biber veya bölge adı"
                    value={plotQuery} onChange={event => setPlotQuery(event.currentTarget.value)} />
                </label>
              )}
              <ul className="farm-plot-list">
                {visiblePlots.map(entry => {
                  const variety = getPepperVariety(entry.pepperVariety);
                  const stage = getCropStage(entry);
                  const isCurrent = entry.slotIndex === activeOwnPlot?.slotIndex;
                  return (
                    <li key={entry.slotIndex}>
                      <button type="button" aria-current={isCurrent ? 'true' : undefined} className="farm-plot-row"
                        onClick={() => {
                          closePicker();
                          onClearExternalSelection();
                          onSelectSlot(entry.slotIndex);
                          plotPickerButton.current?.focus({ preventScroll: true });
                        }}
                      >
                        <span className="farm-plot-thumbnail">
                          <img src={getCropArtwork(variety, stage)} alt="" width="48" height="40" loading="lazy" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold">{PEPPERS[variety].name}</span>
                          <span className="block truncate text-[11px] text-[var(--glass-muted)]">
                            Parsel {entry.slotIndex + 1}{entry.geo?.label ? ` · ${entry.geo.label}` : ''}
                          </span>
                        </span>
                        <span className="text-xs font-semibold whitespace-nowrap tabular-nums">{getPlotAreaM2(entry).toLocaleString('tr-TR')} m²</span>
                        {isCurrent ? <Check size={15} aria-hidden="true" /> : <MapPin size={15} aria-hidden="true" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {!visiblePlots.length && <p role="status" className="p-3 text-sm text-[var(--glass-muted)]">Aramana uygun tarla bulunamadı.</p>}
            </>
          )}
        </section>
        <div hidden={isPlotPickerOpen} data-farm-selection-details tabIndex={-1}>
        <div>
          {selectedOtherFarm ? (
            <div className="farm-inspector-card space-y-2 p-3">
              <h3 className="text-sm font-bold">{selectedOtherFarm.regionName}</h3>
              <p className="break-all text-xs">Sahibi · {selectedOtherFarm.ownerAddress}</p>
              <p className="text-xs">{selectedOtherFarm.areaM2?.toLocaleString('tr-TR')} m² · {selectedOtherFarm.totalHarvested} hasat</p>
              <button type="button" onClick={onClearExternalSelection} className="text-xs font-semibold">
                Tarlalarıma dön
              </button>
            </div>
          ) : !plot ? (
            <div className="space-y-3">
              <p className="rounded-lg border border-sky-500/35 bg-[var(--glass-info)] p-3 text-sm text-[var(--glass-blue)]">
                İnşa etmek için haritadan bir bölge seç.
              </p>
              <button type="button" className="farm-village-entry" onClick={onStartBuilding}>
                <Hammer size={17} aria-hidden="true" /> İnşa
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="farm-inspector-card grid grid-cols-[100px_minmax(0,1fr)] items-center gap-3 p-3">
                {hasCrop && (
                  <div className="farm-crop-frame flex h-[112px] items-center justify-center rounded-xl">
                    <img src={getCropArtwork(getPepperVariety(plot.pepperVariety), getCropStage(plot))}
                      alt={PEPPERS[getPepperVariety(plot.pepperVariety)].name} width="480" height="400"
                      className="h-full w-full object-contain" />
                  </div>
                )}
                <div className={hasCrop ? 'min-w-0' : 'col-span-2'}>
                  <h3 className="text-base font-bold">{plot.geo?.label}</h3>
                  <p className="mt-1 text-xs">{getPlotAreaM2(plot).toLocaleString('tr-TR')} m²</p>
                  <p className="mt-1 text-xs font-semibold">
                    {hasCrop ? PEPPERS[getPepperVariety(plot.pepperVariety)].name : 'Ekim için hazır'}
                  </p>
                  <button type="button" onClick={() => onLocateOwnPlot(plot)} className="mt-2 text-xs font-semibold">
                    Haritada göster
                  </button>
                </div>
              </div>
              {hasCrop ? (
                <section aria-label="Biber büyümesi" className="farm-inspector-card p-3 text-xs">
                  <strong>{CROP_STAGE_LABELS[cropStage.level - 1]}</strong>
                  <progress aria-label="Büyüme evresi" value={cropStage.level - 1} max={10}
                    className="farm-progress mt-2 block h-1.5 w-full" />
                  <details className="mt-3">
                    <summary className="cursor-pointer">Büyüme evreleri</summary>
                    <GrowthAnimation variety={getPepperVariety(plot.pepperVariety)} className="mt-2 h-auto w-full object-contain" />
                  </details>
                </section>
              ) : (
                <section className="farm-inspector-card p-3">
                  <PepperVarietyPicker value={defaultPlantingVariety} onChange={onDefaultPlantingVarietyChange} />
                </section>
              )}
            </div>
          )}
        </div>

        {otherFarms.length > 0 && <details className="farm-inspector-card mt-3 p-3">
          <summary className="farm-inspector-summary cursor-pointer text-xs font-semibold">
            <span className="flex items-center gap-1.5 font-semibold text-[var(--glass-ink)]">
              <Users className="h-3.5 w-3.5 text-[var(--glass-amber)]" aria-hidden="true" />
              <span>Diğer oyuncuların tarlaları</span>
            </span>
            <span className="font-mono-num text-[11px] text-[var(--glass-muted)]">
              {otherFarms.length}
            </span>
            <ChevronDown size={14} aria-hidden="true" />
          </summary>

          <div className="mt-2 max-h-40 space-y-1 overflow-y-auto pr-1">
            {otherFarms.slice(0, 6).map((farm) => {
              const active = selectedOtherFarm?.id === farm.id;
              return (
                <button
                  key={farm.id}
                  type="button"
                  onClick={() => { onSelectOtherFarm(farm); onLocateOtherFarm(farm); }}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500/20 text-[var(--glass-amber)] border border-amber-500/40'
                      : 'bg-[var(--glass-card)] text-[var(--glass-ink)] hover:bg-[var(--glass-input)]'
                  }`}
                >
                  <span className="truncate font-medium">
                    {farm.ownerTag} · <span className="text-[var(--glass-muted)]">{farm.regionName}</span>
                  </span>
                  <span className="font-mono-num ml-2 shrink-0 text-[11px] font-semibold text-[var(--glass-amber)]">
                    {formatCompactPEPPER(farm.stakedPepper)}
                  </span>
                </button>
              );
            })}
          </div>
        </details>}
        </div>
        </>}
      </div>
    </aside>
  );
}
