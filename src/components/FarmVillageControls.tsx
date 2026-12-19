import { useId, useRef, useState, useSyncExternalStore, type Ref } from 'react';
import { Archive, Compass, Footprints, Goal, Hammer, House, LocateFixed, Sprout, Trash2, UserRound, Wheat, X } from 'lucide-react';
import { subscribePortraits, villagerPortrait } from '../game/villagerPortraits';
import { RESIDENCES } from '../game/residences';
import { getFruitBadge } from '../game/cropArt';
import { PEPPERS } from '../game/peppers';
import type { FarmVillageGame } from '../game/useFarmVillage';
import { VILLAGE_KIND, type VillageMode } from '../game/village';
import { FarmDockTabs } from './FarmDockTabs';
import './FarmVillage.css';

function WorkerIcon({ index }: { index: number }) {
  const src = useSyncExternalStore(subscribePortraits, () => villagerPortrait(index));
  return src ? <img src={src} alt="" /> : <UserRound size={17} aria-hidden="true" />;
}

const MODES = [
  { mode: 'move', label: 'Yürü', icon: Footprints },
  { mode: 'sow', label: 'Biber ek', icon: Sprout },
  { mode: 'harvest', label: 'Hasat et', icon: Wheat },
] satisfies { mode: VillageMode; label: string; icon: typeof House }[];

const MOBILE_VILLAGE_TABS = [
  { id: 'worker', label: 'Köylü', icon: UserRound },
  { id: 'build', label: 'İnşa', icon: Hammer },
  { id: 'inventory', label: 'Ambar', icon: Archive },
] as const;

export function VillageCommands({ game, onOpenBuild }: { game: FarmVillageGame; onOpenBuild: () => void }) {
  if (!game.active?.owner) return null;
  if (!game.state?.established) {
    return <button type="button" className="farm-village-establish" onClick={game.establish}
      disabled={game.unavailable || !game.state || !game.site}>
      <House size={20} aria-hidden="true" /> Köyü kur
    </button>;
  }
  if (game.placing) return <div className="farm-village-placement-actions" role="group" aria-label="İnşa konumu">
    {game.placementDraft && <button type="button" className="farm-village-confirm-placement" onClick={game.confirmPlacement} disabled={!game.canPlace}>
      <Goal size={19} aria-hidden="true" />
      {game.busy ? 'Cüzdan onayı bekleniyor…' : game.expandingArena ? 'Stadyumu taşı'
        : game.mode === 'stadium' ? 'Stadyumu kur' : game.placementVariety ? 'Tarlayı kur ve ek'
          : game.mode === 'field' ? 'Tarlayı kur' : RESIDENCES[game.residence].name + ' kur'}
    </button>}
    {!game.placementDraft && <span>
      {game.placementVariety && <img src={getFruitBadge(game.placementVariety)} alt="" width="27" height="27" />}
      {game.placementVariety ? PEPPERS[game.placementVariety].name : game.mode === 'home' ? RESIDENCES[game.residence].name + ' için yer seç' : 'Haritada uygun bir yer seç'}
    </span>}
    <button type="button" onClick={() => game.chooseMode('build')} disabled={game.busy}>Vazgeç</button>
  </div>;

  const production = game.state.supportsCollection && game.fields.length > 0;
  if (game.category === 'build') return <div className="farm-village-commands" role="group" aria-label="İnşa komutları">
    <button type="button" aria-haspopup="dialog" onClick={onOpenBuild}><Hammer size={19} aria-hidden="true" /> İnşa çarkı</button>
    {production && <button type="button" className="farm-production-action" data-ready={!!game.readyFields.length}
      onClick={() => game.openHarvest()} aria-haspopup="dialog" disabled={game.busy}>
      <Wheat size={19} aria-hidden="true" />{game.readyFields.length ? `Topla · ${game.readyFields.length}` : 'Üretim'}
    </button>}
    {game.mode === 'build' && <button type="button" disabled={game.unavailable} onClick={() => game.chooseMode('remove')}>
      <Trash2 size={19} aria-hidden="true" /> Yapıyı kaldır
    </button>}
    {game.mode !== 'build' && <button type="button" onClick={() => game.chooseMode('build')}>İptal</button>}
  </div>;
  return <div className="farm-village-commands" role="group" aria-label="Köylü komutları">
      {MODES.map(({ mode, label, icon: Icon }) => mode === 'harvest' && production ? (
        <button key={mode} type="button" className="farm-production-action" data-ready={!!game.readyFields.length}
          aria-haspopup="dialog" disabled={game.busy} onClick={() => game.openHarvest()}>
          <Icon size={19} aria-hidden="true" />{game.readyFields.length ? `Hasat · ${game.readyFields.length}` : 'Üretim'}
        </button>
      ) : (
        <button type="button" key={mode} aria-pressed={game.mode === mode && game.worker !== null}
          onClick={() => game.chooseMode(mode)}
          disabled={game.unavailable || game.worker === null || game.unitMoving || (mode === 'sow' && !game.canPlant)}>
          <Icon size={19} aria-hidden="true" /><span>{label}</span>
        </button>
      ))}
  </div>;
}

export function VillageRoster({ game, onLocate, onLocateArenas, onExpandStadium, mapTools }: {
  game: FarmVillageGame;
  onLocate: () => void;
  onLocateArenas: () => void;
  onExpandStadium: () => void;
  mapTools?: { id: string; open: boolean; onToggle: () => void; trigger: Ref<HTMLButtonElement> };
}) {
  const fields = game.fields;
  const title = game.active?.label;
  const ready = game.readyFields.length;
  const canExpand = game.active?.owner && game.state?.supportsStadiums
    && game.state.buildings.some(entry => entry.kind === VILLAGE_KIND.stadium);
  let instruction = game.notice;
  if (game.error || game.orderError) instruction = game.error ?? game.orderError;
  else if (game.busy) instruction = 'Cüzdan ve zincir onayı bekleniyor.';
  else if (!game.state) instruction = 'Köy zincirden okunuyor…';
  else if (!game.active?.owner) instruction = game.state.established ? 'Oyuncu köyü' : 'Bu bölgede henüz köy kurulmadı.';
  else if (!game.site) instruction ??= 'Köy için satın aldığın bölgede bir konum seç.';
  else if (!game.state.established) instruction ??= 'İşaretli konumda köy kur veya haritadan başka bir yer seç.';
  else if (game.mode === 'remove') instruction ??= 'Kaldırılacak boş tarlayı, evi veya stadyumu seç.';
  else if (game.mode === 'build') instruction ??= ready ? 'Olgun ürünleri tek işlemde toplayabilirsin.' : 'İnşa çarkından bir yapı seç.';
  else if (game.worker === null) instruction ??= ready ? 'Olgun ürünleri tek işlemde toplayabilirsin.' : 'Komut vermek için bir köylü seç.';
  else if (game.unitMoving) instruction = game.notice ?? 'Köylü hedefe yürüyor…';
  else if (!instruction && game.mode === 'move') instruction = 'Yürümek için haritada boş bir kareye dokun.';
  else if (!instruction && game.placing) instruction = game.placementDraft
    ? 'İşaretli yeri kullan veya haritadan başka bir yer seç.'
    : game.mode === 'stadium' ? 'Stadyum için köy ızgarasının dışında bir yer seç.' : 'İşaretli boş bir kareyi seç.';
  else if (!instruction && game.targets.length) instruction = 'Komutu uygulamak için işaretli bir kare seç.';
  else if (!instruction) instruction = game.mode === 'harvest'
    ? 'Köylünün ulaşabileceği hasada hazır tarla yok.'
    : 'Bu köylünün ulaşabildiği uygun bir hedef yok.';

  return <section className="farm-village-roster" aria-label="Köy yönetimi">
    <header>
      <span className="farm-village-crest"><House size={21} strokeWidth={1.65} aria-hidden="true" /></span>
      <div className="farm-village-title">
        <strong>{title}</strong>
        {game.state?.established && <small>{fields.length}/4 tarla <span aria-hidden="true">·</span> {ready} hasada hazır</small>}
      </div>
      {mapTools && <button type="button" ref={mapTools.trigger} onClick={mapTools.onToggle}
        aria-expanded={mapTools.open} aria-controls={mapTools.id} aria-label="Köy harita araçları" title="Köy harita araçları">
        <Compass size={18} aria-hidden="true" />
      </button>}
      {!!game.state?.arenas?.length && <button type="button" onClick={onLocateArenas}
        aria-label="Stadyumları haritada göster" title="Stadyumları haritada göster"><Goal size={18} aria-hidden="true" /></button>}
      <button type="button" onClick={onLocate} disabled={!game.site} aria-label="Köyü haritada göster" title="Köyü haritada göster">
        <LocateFixed size={17} aria-hidden="true" />
      </button>
      <button type="button" onClick={game.close} aria-label="Köyden çık" title="Köyden çık">
        <X size={18} aria-hidden="true" />
      </button>
    </header>
    {game.state?.established && (
      <div className="farm-village-roster-row">
        <div className="farm-village-workers" role="group" aria-label="Köylüler">
          {game.state.workers.map((unit, index) => (
            <button type="button" key={index} data-unit={index} aria-pressed={game.worker === index} onClick={() => game.selectWorker(index)}
              aria-label={`Köylü ${index + 1}`} title={unit.arrivesAt > game.time ? 'Yolda' : 'Hazır'}>
              <WorkerIcon index={index} /> Köylü {index + 1}
            </button>
          ))}
        </div>
        {canExpand && <button type="button" className="farm-village-expand" aria-haspopup="dialog" onClick={onExpandStadium}>
          <Goal size={17} aria-hidden="true" /> Stadyum büyüt
        </button>}
      </div>
    )}
    <p className="farm-village-status" data-error={!!game.error || !!game.orderError} role="status">{instruction}</p>
    {(game.removalCell !== undefined || game.removalArena) && <div className="farm-village-removal">
      <button type="button" onClick={game.dismissRemoval}>Vazgeç</button>
      <button type="button" onClick={game.confirmRemoval}
        disabled={game.unavailable || (!game.removalArena && (game.removalCell === undefined || !game.targets.includes(game.removalCell)))}>
        Kaldırmayı onayla
      </button>
    </div>}
  </section>;
}

export function VillageMobileDeck({ game, onLocate, onLocateArenas, onCompassMount, onOpenInventory, onOpenBuild, onExpandStadium, dockRef }: {
  game: FarmVillageGame;
  onLocate: () => void;
  onLocateArenas: () => void;
  onCompassMount: (node: HTMLDivElement | null) => void;
  onOpenInventory: () => void;
  onOpenBuild: () => void;
  onExpandStadium: () => void;
  dockRef: Ref<HTMLElement>;
}) {
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsId = useId();
  const toolsButton = useRef<HTMLButtonElement>(null);
  return <aside className="farm-village-mobile" aria-label="Köy komut konsolu" ref={dockRef}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !toolsOpen) return;
      event.stopPropagation();
      setToolsOpen(false);
      toolsButton.current?.focus();
    }}>
    <div id={toolsId} className="farm-village-map-controls" hidden={!toolsOpen} ref={onCompassMount} />
    <div className="farm-village-mobile-body">
      <VillageRoster game={game} onLocate={onLocate} onLocateArenas={onLocateArenas} onExpandStadium={onExpandStadium} mapTools={{
        id: toolsId, open: toolsOpen, onToggle: () => setToolsOpen(open => !open), trigger: toolsButton,
      }} />
      {game.active?.owner && <div className="farm-village-workspace">
        <FarmDockTabs items={MOBILE_VILLAGE_TABS} active={game.category} label="Köy komut kategorileri"
          onSelect={item => {
            if (item === 'inventory') onOpenInventory();
            else if (item === 'build') onOpenBuild();
            else game.chooseCategory(item);
          }} />
        <VillageCommands game={game} onOpenBuild={onOpenBuild} />
      </div>}
    </div>
  </aside>;
}
