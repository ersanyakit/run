import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Archive, Binoculars, ChevronRight, Compass, Crosshair, Globe2, Layers3,
  Hammer, House, LoaderCircle, MapPin, ShoppingBag, Sprout, UserRound, Wallet, Wheat, X, type LucideIcon,
} from 'lucide-react';
import worldMap from '../assets/images/command-world.webp';
import { getFruitBadge } from '../game/cropArt';
import { getPlotAreaM2, type FarmPlot } from '../game/economy';
import { getCultivationCommand, getFarmQuote, getPurchaseCommand, getWalletConnectionCommand } from '../game/farmCommand';
import { formatChz } from '../game/landPricing';
import { DEFAULT_PEPPER, getCropStage, getPepperVariety, PEPPERS } from '../game/peppers';
import { shortenAddress } from '../game/wallet';
import type { PlotInspectorProps } from './PlotInspector';
import { FarmSeedSelect } from './FarmSelectionWheel';
import { FarmInventoryGrid, InventoryCropIcon } from './FarmInventory';
import { FarmDockTabs } from './FarmDockTabs';
import { VillageCommands, VillageRoster } from './FarmVillageControls';
import type { FarmVillageGame } from '../game/useFarmVillage';
import './FarmCommandDeck.css';

interface MapPoint {
  lat: number;
  lng: number;
}

interface FarmCommandDeckProps extends PlotInspectorProps {
  camera: MapPoint;
  onNavigate: (point: MapPoint) => void;
  onWorldView: () => void;
  onCompassMount: (node: HTMLDivElement | null) => void;
  onOpenInventory: () => void;
  village: FarmVillageGame;
  onLocateVillage: () => void;
  onLocateArenas: () => void;
  onOpenBuild: () => void;
  onExpandStadium: () => void;
}

type DeckTab = 'selection' | 'farms' | 'build' | 'inventory';
const LAND_TABS = [
  { id: 'selection', label: 'Komutlar', icon: Compass },
  { id: 'farms', label: 'Tarlalarım', icon: Layers3 },
  { id: 'build', label: 'İnşa', icon: Hammer },
  { id: 'inventory', label: 'Ambar', icon: Archive },
] as const;
const VILLAGE_TABS = [
  { id: 'selection', label: 'Köylü', icon: UserRound },
  LAND_TABS[2],
  { id: 'inventory', label: 'Ambar', icon: Archive },
] as const;
const VISITOR_TABS = [
  { id: 'selection', label: 'Köy', icon: House },
  VILLAGE_TABS[2],
] as const;

function DeckCommand({ icon: Icon, label, title, disabled, primary, opensDialog, onClick }: {
  icon: LucideIcon;
  label: string;
  title?: string;
  disabled?: boolean;
  primary?: boolean;
  opensDialog?: boolean;
  onClick?: () => void;
}) {
  return (
    <button type="button" className="farm-command-tile" data-primary={primary || undefined}
      disabled={disabled} title={title ?? label}
      aria-haspopup={opensDialog ? 'dialog' : undefined} onClick={onClick}>
      <Icon size={23} strokeWidth={1.8} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

function position({ lat, lng }: MapPoint) {
  return { left: `${((lng + 180) / 360) * 100}%`, top: `${((90 - lat) / 180) * 100}%` };
}

function MiniMap({ camera, target, onNavigate, onWorldView, onCompassMount, plots }: Pick<FarmCommandDeckProps,
  'camera' | 'onNavigate' | 'onWorldView' | 'onCompassMount'> & { target?: MapPoint; plots: FarmPlot[] }) {
  return (
    <section className="farm-command-map" aria-label="Harita kumandası">
      <div className="farm-command-map-head">
        <span>Mini harita</span>
        <button type="button" onClick={onWorldView} aria-label="Dünya görünümüne dön" title="Dünya görünümüne dön">
          <Globe2 size={17} aria-hidden="true" />
        </button>
      </div>
      <button type="button" className="farm-command-minimap" aria-label="Dünya mini haritasında gezin"
        onClick={event => {
          if (event.detail === 0) return onWorldView();
          const bounds = event.currentTarget.getBoundingClientRect();
          const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
          const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
          onNavigate({ lng: x * 360 - 180, lat: Math.max(-80, Math.min(80, 90 - y * 180)) });
        }}>
        <img src={worldMap} alt="" width="960" height="480" />
        {plots.slice(0, 96).map(plot => plot.geo && (
          <i className="farm-command-map-farm" key={plot.slotIndex} style={position(plot.geo)} aria-hidden="true" />
        ))}
        {target && <i className="farm-command-map-target" style={position(target)} aria-hidden="true" />}
        <i className="farm-command-map-camera" style={position(camera)} aria-hidden="true" />
      </button>
      <div className="farm-command-coordinates" title="Harita kamerasının koordinatları">
        {Math.abs(camera.lat).toFixed(2)}°{camera.lat < 0 ? ' G' : ' K'}
        <span aria-hidden="true">·</span>
        {Math.abs(camera.lng).toFixed(2)}°{camera.lng < 0 ? ' B' : ' D'}
      </div>
      <div className="farm-command-compass" ref={onCompassMount} />
    </section>
  );
}

export function FarmCommandDeck(props: FarmCommandDeckProps) {
  const {
    state, selectedSlot, selectedOtherFarm, batchReview, selectedCount, batchPending, regions, camera,
    onSelectBatchPlot, onLocateOwnPlot, onLocateOtherFarm,
    defaultPlantingVariety, onDefaultPlantingVarietyChange, onSelectSlot, onReviewBatch, onClose,
    onLocateBatchPlot, onRemoveBatchPlot, parcelVarieties, onParcelVarietyChange, parcelError,
    onCultivate, onConnectWallet, onNavigate, onWorldView, onCompassMount, mapFilter, onMapFilterChange,
    chainMessage, onOpenInventory, village, onLocateVillage, onLocateArenas, onOpenVillage, onVisitVillage, onStartBuilding, onOpenBuild, onExpandStadium,
  } = props;
  const [deckTab, setTab] = useState<Exclude<DeckTab, 'build'>>('selection');
  const tab: DeckTab = village.active && deckTab !== 'inventory'
    ? village.active.owner && village.category === 'build' ? 'build' : 'selection'
    : deckTab;
  const content = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const ownPlots = state.plots.filter((entry): entry is FarmPlot => entry !== null);
  const plot = selectedOtherFarm || batchReview ? null : state.plots[selectedSlot];
  const activeQuote = batchReview ? getFarmQuote(batchReview, regions) : null;
  const selectionKey = batchReview ? 'review' : selectedOtherFarm?.id ?? plot?.slotIndex ?? 'idle';
  useEffect(() => { setTab('selection'); }, [selectionKey, selectedCount, batchPending, village.active?.id]);

  const target = village.site ?? batchReview?.at(-1)?.location ?? selectedOtherFarm ?? plot?.geo;
  const activeCrop = plot?.chainCropReadyAt ? getCropStage(plot) : null;
  const selectedPreview = batchReview?.at(-1);
  const previewId = selectedPreview?.location.region?.id;
  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [selectionKey, previewId]);
  useLayoutEffect(() => {
    if (tools.current) tools.current.scrollTop = 0;
  }, [tab]);
  const variety = getPepperVariety(plot?.pepperVariety);
  const walletCommand = getWalletConnectionCommand(props);
  const action = activeQuote?.count ? getPurchaseCommand(activeQuote, props)
    : selectedOtherFarm ? (props.walletConnected
      ? { kind: 'wait' as const, label: 'Başka oyuncunun tarlası', enabled: false } : walletCommand)
      : plot ? getCultivationCommand(plot, props) : null;
  const setFocus = () => {
    if (plot) onLocateOwnPlot(plot);
    else if (batchReview?.length) onLocateBatchPlot(batchReview[batchReview.length - 1]);
    else if (selectedOtherFarm) onLocateOtherFarm(selectedOtherFarm);
  };
  const wheelTitle = activeQuote && activeQuote.count > 1 ? `${activeQuote.count} parsel`
    : selectedPreview?.selection.regionLabel ?? selectedOtherFarm?.regionName ?? plot?.geo?.label ?? 'Tarla';
  const canOpenVillage = !!plot?.geo?.region && props.walletConnected;
  const primary = action ?? (!props.walletConnected ? walletCommand : null);
  const primaryLabel = !primary ? 'Bölge seç' : primary.kind === 'connect' ? 'Cüzdanı bağla'
    : primary?.kind === 'buy' ? 'İnşa'
      : primary?.kind === 'plant' ? 'Biber ek' : primary?.kind === 'harvest' ? 'Hasat et' : primary.label;
  const primaryIcon = !primary ? MapPin : primary.kind === 'connect' ? Wallet
    : primary?.kind === 'buy' ? ShoppingBag
      : primary?.kind === 'plant' ? Sprout : Wheat;
  const runPrimary = () => {
    if (primary?.kind === 'connect') onConnectWallet();
    else if (primary?.kind === 'buy') onStartBuilding();
    else if (plot) onCultivate(plot.slotIndex);
  };
  const actionNotice = primary?.reason ?? (primary?.busy ? primary.label : undefined)
    ?? (props.isTransacting ? 'Zincir onayı bekleniyor.' : undefined)
    ?? (activeCrop && primary?.kind === 'wait' ? `Hasada kalan · ${primary.value}` : undefined)
    ?? (batchPending > 0 ? 'Bölge sınırı okunuyor.' : undefined)
    ?? (primary?.kind === 'buy' ? primary.value : undefined) ?? chainMessage;
  return (
    <aside id="farm-command-deck" className="farm-command-deck" aria-label="Çiftlik komut konsolu"
      onKeyDown={event => {
        if (event.key !== 'Escape' || village.active || selectionKey === 'idle' || event.target instanceof HTMLSelectElement) return;
        event.stopPropagation();
        onClose();
      }}>
      <section className="farm-command-board" aria-label={village.active ? 'Köy bilgileri' : 'Harita seçimi ve tarlalar'}>
        {village.active ? <VillageRoster game={village} onLocate={onLocateVillage} onLocateArenas={onLocateArenas} onExpandStadium={onExpandStadium} /> : <>
        <header className="farm-command-tabs">
          <h2 tabIndex={-1}>Arazi seçimi</h2>
          <button type="button" className="farm-command-batch-tab" onClick={onReviewBatch} hidden={!selectedCount || !!batchReview}>
            {selectedCount} seçili
          </button>
        </header>
        <div className="farm-command-content" ref={content} tabIndex={-1}>
          {batchReview ? (
              <div className={batchReview.length === 1 && activeQuote?.count ? 'farm-command-batch-single' : undefined}>
                {activeQuote?.count ? (
                  <div className="farm-command-profile farm-command-batch-profile">
                    <div className="farm-command-portrait">
                      <MapPin size={30} aria-hidden="true" />
                    </div>
                    <div>
                      <div className="farm-command-selection-title"><strong>{wheelTitle}</strong></div>
                      <dl className="farm-command-facts">
                        <div><dt>Alan</dt><dd>{activeQuote.areaM2.toLocaleString('tr-TR')} m²</dd></div>
                        <div><dt>Tarla bedeli</dt><dd>{formatChz(activeQuote.price, 'tr-TR')} CHZ</dd></div>
                      </dl>
                    </div>
                  </div>
                ) : null}
                {batchPending > 0 && <p role="status" className="farm-command-note"><LoaderCircle size={14} className="animate-spin" /> Sınır yükleniyor</p>}
                {parcelError && <p role="alert" className="farm-command-note is-error">{parcelError}</p>}
                {!batchReview.length && !batchPending && !parcelError && <p className="farm-command-note">İnşa edeceğin bölgeyi haritada seç.</p>}
                <ul className="farm-command-rows">
                  {batchReview.map((preview, index) => {
                    const seed = parcelVarieties.get(preview) ?? DEFAULT_PEPPER;
                    return (
                      <li key={preview.location.region?.id ?? `${preview.location.lat}:${preview.location.lng}`}>
                        <button type="button" className="farm-command-row-info" onClick={() => onSelectBatchPlot(preview)}>
                          {batchReview.length > 1 ? <img src={getFruitBadge(seed)} alt="" width="30" height="30" />
                            : <MapPin size={19} aria-hidden="true" />}
                          <span>{preview.selection.regionLabel}<small>{formatChz(activeQuote?.prices[index] ?? 0, 'tr-TR')} CHZ</small></span>
                        </button>
                        {batchReview.length > 1 && <FarmSeedSelect value={seed} disabled={!props.walletConnected}
                          label={`${preview.selection.regionLabel} biber çeşidi`} onChange={next => onParcelVarietyChange(preview, next)} />}
                        <button type="button" className="farm-command-small" aria-label={`${preview.selection.regionLabel} seçimini kaldır`}
                          title="Seçimden çıkar" onClick={() => onRemoveBatchPlot(preview)}><X size={15} /></button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : plot ? (
              <article className="farm-command-profile">
                <div className="farm-command-portrait">
                  {activeCrop ? <img src={getFruitBadge(variety)} alt="" width="86" height="86" /> : <Sprout size={35} />}
                </div>
                <div>
                  <div className="farm-command-selection-title"><strong>{plot.geo?.label ?? 'Tarla'}</strong></div>
                  <dl className="farm-command-facts">
                    <div><dt>Alan</dt><dd>{getPlotAreaM2(plot).toLocaleString('tr-TR')} m²</dd></div>
                    <div><dt>Hasat</dt><dd>{plot.totalHarvested.toLocaleString('tr-TR')}</dd></div>
                  </dl>
                  {activeCrop ? <>
                    <p>{PEPPERS[variety].name} · {activeCrop.level === 11 ? 'Hasada hazır' : 'Yetişiyor'}</p>
                    <progress className="farm-command-progress" value={Math.min(11, activeCrop.level)} max={11} aria-label="Biberin büyüme evresi" />
                  </> : <FarmSeedSelect value={defaultPlantingVariety} onChange={onDefaultPlantingVarietyChange} />}
                </div>
              </article>
            ) : selectedOtherFarm ? (
              <article className="farm-command-profile">
                <div className="farm-command-portrait"><MapPin size={34} aria-hidden="true" /></div>
                <div>
                  <div className="farm-command-selection-title"><strong>{selectedOtherFarm.regionName}</strong></div>
                  <p title={selectedOtherFarm.ownerAddress}>Sahibi · {shortenAddress(selectedOtherFarm.ownerAddress)}</p>
                  <p>{selectedOtherFarm.areaM2?.toLocaleString('tr-TR')} m² · {selectedOtherFarm.totalHarvested} hasat</p>
                </div>
              </article>
            ) : (
              <article className="farm-command-profile">
                <div className="farm-command-portrait"><Binoculars size={32} aria-hidden="true" /></div>
                <div>
                  <div className="farm-command-selection-title"><strong>Haritadan bir bölge seç</strong></div>
                  <div className="farm-command-filters" aria-label="Harita görünürlüğü">
                    {([['all', 'Tümü'], ['mine', 'Tarlalarım'], ['others', 'Diğer oyuncular']] as const).map(([mode, label]) => (
                      <button type="button" key={mode} aria-pressed={mapFilter === mode} onClick={() => onMapFilterChange(mode)}>{label}</button>
                    ))}
                  </div>
                </div>
              </article>
            )}
        </div>
        </>}
      </section>
      <section className="farm-command-workspace" aria-label="Komut ve ambar çubuğu">
        <FarmDockTabs<DeckTab> items={village.active ? (village.active.owner ? VILLAGE_TABS : VISITOR_TABS) : LAND_TABS}
          active={tab} label="Komut kategorileri" onSelect={next => {
            if (next === 'build') {
              if (village.active?.owner) {
                setTab('selection');
                onOpenBuild();
              } else onStartBuilding();
              return;
            }
            setTab(next);
            if (village.active?.owner && next === 'selection') village.chooseCategory('worker');
          }} />
        <div className="farm-command-actions" ref={tools}>
          {tab === 'inventory' ? <>
            <button type="button" className="farm-command-inventory-link" aria-haspopup="dialog" onClick={onOpenInventory}>
              Ambarı aç <ChevronRight size={15} aria-hidden="true" />
            </button>
            <FarmInventoryGrid compact balances={props.walletBalance !== undefined ? state.pepperInventory : undefined}
              walletConnected={props.walletConnected} />
          </> : village.active ? (
            village.active.owner ? <VillageCommands game={village} onOpenBuild={onOpenBuild} />
              : <div className="farm-command-grid">
                <DeckCommand icon={Crosshair} label="Köyü göster" disabled={!village.site} onClick={onLocateVillage} />
                <DeckCommand icon={X} label="Köyden çık" onClick={village.close} />
              </div>
          ) : tab === 'farms' ? (
            ownPlots.length ? <div className="farm-command-land-slots">
              {ownPlots.map(entry => (
                <button type="button" className="farm-command-tile" key={entry.slotIndex}
                  onClick={() => { onSelectSlot(entry.slotIndex); setTab('selection'); }}>
                  <span className="farm-command-crop"><InventoryCropIcon variety={getPepperVariety(entry.pepperVariety)} /></span>
                  <span>{entry.geo?.label ?? 'Tarla'}</span>
                </button>
              ))}
            </div> : <p className="farm-command-note">Henüz tarlan yok.</p>
          ) : <>
            <div className="farm-command-grid">
              {canOpenVillage ? <DeckCommand icon={Hammer} label="İnşa" primary opensDialog onClick={() => plot && onOpenVillage(plot, 'build')} /> :
                selectedOtherFarm?.region ? <DeckCommand icon={House} label="Köyü ziyaret et" primary onClick={() => onVisitVillage(selectedOtherFarm)} /> :
                primary && <DeckCommand icon={primaryIcon} label={primaryLabel} primary disabled={primary.kind !== 'buy' && !primary.enabled} opensDialog={primary.kind === 'buy'}
                  title={primary.reason ?? primary.label} onClick={runPrimary} />}
              {canOpenVillage && primary && (primary.kind === 'plant' || primary.kind === 'harvest') &&
                <DeckCommand icon={primaryIcon} label={primary.kind === 'plant' ? 'Bölgeye ek' : 'Bölge hasadı'} disabled={!primary.enabled} onClick={runPrimary} />}
              {target && <DeckCommand icon={Crosshair} label="Haritada göster" onClick={setFocus} />}
              {selectionKey !== 'idle' && <DeckCommand icon={X} label="Seçimi kaldır" onClick={onClose} />}
              {!target && !primary && <p className="farm-command-note">Komutları görmek için haritadan bir bölge seç.</p>}
            </div>
            {actionNotice && <p role="status" className={`farm-command-note farm-command-notice${primary?.reason || chainMessage ? ' is-error' : ''}`}>{actionNotice}</p>}
          </>}
        </div>
      </section>
      <MiniMap camera={camera} target={target} plots={ownPlots} onNavigate={onNavigate}
        onWorldView={onWorldView} onCompassMount={onCompassMount} />
    </aside>
  );
}
