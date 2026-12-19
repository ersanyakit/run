import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Crosshair, Goal, Hammer, House, Shovel, Sprout, Trash2, X } from 'lucide-react';
import { formatEther } from 'ethers';
import basket from '../assets/images/village/basket.webp';
import { getFruitBadge } from '../game/cropArt';
import type { FarmCommand } from '../game/farmCommand';
import { PEPPERS, type PepperVariety } from '../game/peppers';
import { RESIDENCES, residenceChoices } from '../game/residences';
import { stadiumSprite } from '../game/stadiumArt';
import { STADIUM_TEAMS } from '../game/stadiumTeams';
import type { FarmVillageGame } from '../game/useFarmVillage';
import { VILLAGE_KIND, VILLAGE_WIDTH, type ResidenceKind, type VillageBuildOptions, type VillagePlacementMode, type VillagePoint } from '../game/village';
import { FarmPepperOrbit, FarmWheelChoice, FarmWheelDialog, FarmWheelFrame } from './FarmSelectionWheel';

const BUILDINGS = {
  field: { title: 'Tarla', plan: 'Biber seç', detail: 'Halkadan ekilecek biberi seç.', icon: Shovel },
  home: { title: 'Ev', plan: 'Konut seç', detail: '1 kare', icon: House },
  stadium: { title: 'Stadyum', plan: 'Stadyum takımı', detail: '150 × 112 m', icon: Goal },
};
const categories = Object.keys(BUILDINGS) as VillagePlacementMode[];
const teams = STADIUM_TEAMS.slice().sort((a, b) => a.name.localeCompare(b.name, 'tr'));
const PAGE_SIZE = 8;
const searchKey = (value: string) => value.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');

export function VillageBuildDialog({ game, expanding, sowCell, point, initialChoice, land, regional, onClose, onPlace }: {
  game: FarmVillageGame; expanding: boolean; sowCell?: number; onClose: () => void;
  point?: VillagePoint;
  initialChoice?: { kind: VillagePlacementMode; options?: VillageBuildOptions };
  land?: {
    name: string; selected: boolean; command: FarmCommand; confirmLabel: string;
    feeAccount?: string;
    estimateFee?: (kind: VillagePlacementMode, variety?: PepperVariety, team?: number, residence?: ResidenceKind) => Promise<{ fee: bigint; enough: boolean }>;
    canSow: boolean; canBuild: (kind: VillagePlacementMode) => boolean;
    buy: (kind: VillagePlacementMode, options?: VillageBuildOptions) => void;
    buyBatch?: () => void; batchCommand?: FarmCommand; error?: string;
  };
  regional?: { command: FarmCommand; run: (seed?: PepperVariety) => void };
  onPlace: (kind: VillagePlacementMode, area?: VillagePoint) => void;
}) {
  const [stage, setStage] = useState<VillagePlacementMode | undefined>(
    sowCell !== undefined ? 'field' : expanding ? 'stadium' : initialChoice?.kind,
  );
  const [regionSeed, setRegionSeed] = useState(false);
  const [variety, setVariety] = useState(initialChoice?.options?.variety);
  const [homeKind, setHomeKind] = useState<ResidenceKind>(initialChoice?.options?.residence ?? VILLAGE_KIND.home);
  const residence = stage === 'home' ? homeKind : undefined;
  const home = residence && RESIDENCES[residence];
  const [teamId, setTeamId] = useState(initialChoice?.options?.team);
  const [selectedCell, setSelectedCell] = useState<number>();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [stadiumArt, setStadiumArt] = useState<string>();
  useEffect(() => { void stadiumSprite(0).then(setStadiumArt); }, []);
  const [preview, setPreview] = useState<{ team: number; src: string }>();
  const heading = useRef<HTMLElement>(null);
  const building = stage && BUILDINGS[stage];
  const arenaOptions = expanding ? (game.state?.buildings ?? []).flatMap(entry => {
    const option = STADIUM_TEAMS[(entry.stadiumTeam ?? 0) - 1];
    if (entry.kind !== VILLAGE_KIND.stadium || !option) return [];
    const position = `${entry.cell % VILLAGE_WIDTH + 1}, ${Math.floor(entry.cell / VILLAGE_WIDTH) + 1}`;
    return [{ ...option, key: entry.cell, cell: entry.cell, label: `${option.name} · ${position}` }];
  }) : teams.map(option => ({ ...option, key: option.id, cell: undefined, label: option.name }));
  const filtered = arenaOptions.filter(option => searchKey(option.name).includes(searchKey(query.trim())));
  const automaticTeam = !expanding && query.trim() && filtered.length === 1 ? filtered[0] : undefined;
  const currentTeamId = teamId ?? automaticTeam?.id;
  const team = currentTeamId ? STADIUM_TEAMS[currentTeamId - 1] : undefined;
  const pageCount = Math.ceil(filtered.length / PAGE_SIZE);
  const shownTeams = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const sowingExisting = sowCell !== undefined;
  const fieldLimit = stage === 'field' && !regionSeed && !land && !sowingExisting
    && (game.state?.buildings.filter(entry => entry.kind === VILLAGE_KIND.field).length ?? 0) >= 4;
  const structureLimit = !regionSeed && !land && !sowingExisting && !expanding && game.structureCount >= 13;
  const canChoosePepper = regionSeed ? regional?.command.kind === 'plant' && regional.command.enabled : land ? land.canSow : (game.canPlant && (sowingExisting
    || (!!game.state?.supportsSeededFields && !fieldLimit && !structureLimit)));
  const sowTarget = sowingExisting ? game.state?.buildings.find(entry => entry.cell === sowCell) : undefined;
  const sowReady = !sowingExisting || game.canSowField(sowCell);
  const planReady = stage === 'stadium' ? !!team : stage === 'field' ? !!variety && canChoosePepper && sowReady : !!building;
  const pepper = stage === 'field' && variety ? PEPPERS[variety] : undefined;
  const centralTitle = home?.name ?? pepper?.name ?? team?.name ?? (expanding ? 'Stadyumu büyüt' : building ? building.plan : 'İnşa');
  const fieldDetail = pepper && canChoosePepper && sowReady ? `${game.growthHours} sa · +1 XP · stok varsa 1 jeton` : land ? (!land.canSow ? 'Ekim şu an kullanılamıyor.' : BUILDINGS.field.detail)
    : !game.canPlant ? 'Ekim şu an kullanılamıyor.'
    : !sowingExisting && !game.state?.supportsSeededFields ? 'Bu ağda önce boş tarla kur.'
      : sowTarget && sowTarget.constructionReadyAt > game.time ? 'Tarla kuruluyor. Biberi şimdiden seçebilirsin.'
        : !sowReady ? 'Tarlaya ulaşabilecek bir köylü gerekiyor.'
        : BUILDINGS.field.detail;
  const Icon = building ? building.icon : Hammer;
  const landReady = !land || !stage || land.canBuild(stage);
  const [estimate, setEstimate] = useState<{ key: string; label: string; blocked?: boolean }>();
  const requestFee = !!land?.estimateFee && !!stage && !regionSeed && land.command.enabled && landReady
    && (stage !== 'stadium' || !!team);
  const feeKey = JSON.stringify([land?.feeAccount, land?.name, stage, variety, currentTeamId, residence, land?.command.value]);
  useEffect(() => {
    if (!requestFee || !stage || !land?.estimateFee) return;
    let active = true;
    const quote = land.estimateFee;
    const timer = window.setTimeout(() => {
      void quote(stage, variety, currentTeamId, residence).then(({ fee, enough }) => {
        const amount = Number(formatEther(fee)).toLocaleString('tr-TR', { maximumSignificantDigits: 4 });
        if (active) setEstimate({ key: feeKey, label: enough ? 'Ağ ≈ ' + amount + ' CHZ' : 'Ağ ücreti için CHZ yetersiz', blocked: !enough });
      }, () => {
        if (active) setEstimate({ key: feeKey, label: 'Ağ ücretini cüzdanda kontrol et' });
      });
    }, 150);
    return () => { active = false; window.clearTimeout(timer); };
  }, [requestFee, feeKey, land?.estimateFee]);
  const feeQuote = requestFee && estimate?.key === feeKey ? estimate : undefined;
  const feeReady = !requestFee || (!!feeQuote && !feeQuote.blocked);
  const clearSeed = requestFee && !!variety;
  const ready = regionSeed ? canChoosePepper : land ? land.command.enabled && feeReady && (land.command.kind === 'connect' || landReady) : game.placementReady;

  useLayoutEffect(() => { heading.current?.focus(); }, [stage]);
  useEffect(() => {
    if (!currentTeamId) return;
    let current = true;
    void stadiumSprite(currentTeamId).then(src => {
      if (current && src) setPreview({ team: currentTeamId, src });
    });
    return () => { current = false; };
  }, [currentTeamId]);

  const back = () => {
    if (expanding || sowingExisting) return onClose();
    setRegionSeed(false);
    setStage(undefined);
    setTeamId(undefined);
    setQuery('');
    setPage(0);
    setVariety(undefined);
  };
  const place = () => {
    if (!stage || !planReady || fieldLimit) return;
    if (regionSeed) {
      if (regional?.command.kind === 'plant' && variety) {
        regional.run(variety);
        back();
      }
      return;
    }
    if (sowingExisting) {
      if (variety && game.plantField(sowCell, variety)) onClose();
      return;
    }
    const options = { residence, team: currentTeamId, expandCell: selectedCell, variety, point };
    if (land) return land.buy(stage, options);
    const prepared = game.preparePlacement(stage, options);
    if (prepared) onPlace(stage, prepared.area);
  };
  const placeEmptyField = () => {
    if (land) return land.buy('field');
    const prepared = game.preparePlacement('field', { point });
    if (prepared) onPlace('field', prepared.area);
  };
  return <FarmWheelDialog label="İnşa çarkı" onClose={onClose} className="farm-build-dialog">
    <FarmWheelFrame label="Yapı seçenekleri">
      <div className="farm-wheel-center farm-build-center" data-stage={stage ?? 'buildings'}>
        <div className="farm-wheel-hub">
          {home ? <img className="farm-build-home-art" src={home.art} alt="" />
            : pepper && variety ? <img className="farm-build-pepper-art" src={getFruitBadge(variety)} alt="" />
            : stage !== 'stadium' && <Icon className="farm-build-icon" aria-hidden="true" />}
          <strong ref={heading} tabIndex={-1} title={centralTitle}>{centralTitle}</strong>
          {!building && <small>{land?.name ?? 'Kuracağın yapıyı seç'}</small>}
          {stage === 'field' && <small>{fieldDetail}</small>}
        </div>
        {stage === 'stadium' && <>
          {!expanding && <input className="farm-build-search" aria-label="Stadyum takımı ara" placeholder="Takım ara"
            type="search" value={query} onChange={event => {
              setQuery(event.currentTarget.value);
              setTeamId(undefined);
              setPage(0);
            }} />}
          {preview && preview.team === currentTeamId
            ? <img className="farm-build-stadium-art" src={preview.src} alt="" />
            : <small className="farm-build-catalog-status" aria-live="polite">
              {!pageCount ? 'Takım bulunamadı' : expanding ? 'Taşınacak stadyumu seç' : `Halkadan takım seç · ${page + 1}/${pageCount}`}
            </small>}
        </>}
        {!regionSeed && land?.command.value && <small className="farm-build-catalog-status">
          {stage && land.selected ? land.name + ' · ' : ''}{land.command.value}
          {requestFee && <span className="farm-build-fee">{feeQuote?.label ?? 'Ağ ücreti hesaplanıyor…'}</span>}
        </small>}
        {stage && <button type="button" className="farm-wheel-commit farm-build-place"
          disabled={!planReady || !ready || fieldLimit || structureLimit} onClick={place}>
          {sowingExisting ? <Sprout size={16} aria-hidden="true" /> : <Crosshair size={16} aria-hidden="true" />}
          <strong>{regionSeed ? 'Bölgeye ek' : land ? !land.selected || land.command.kind === 'connect' || land.command.busy ? land.command.label : land.confirmLabel
            : sowingExisting ? 'Biberi ek' : 'Haritada yer seç'}</strong>
        </button>}
        {stage === 'field' && !sowingExisting && !regionSeed && <button type="button" className="farm-build-empty-field"
          onClick={clearSeed ? () => setVariety(undefined) : placeEmptyField} disabled={!clearSeed && (!ready || fieldLimit || structureLimit)}>
          {clearSeed ? 'Biber seçimini kaldır' : land?.selected && land.command.kind === 'connect' ? land.command.label : 'Boş tarla kur'}
        </button>}
        {!stage && regional && <button type="button" className="farm-build-empty-field"
          disabled={!regional.command.enabled} onClick={() => {
            if (regional.command.kind === 'plant') { setRegionSeed(true); setStage('field'); }
            else regional.run();
          }}>
          {regional.command.kind === 'plant' ? 'Bölgeye biber ek' : regional.command.kind === 'harvest'
            ? 'Bölge hasadını al' : regional.command.value ? 'Bölge · ' + regional.command.value : regional.command.label}
        </button>}
        {!stage && land?.buyBatch && <button type="button" className="farm-build-empty-field"
          disabled={!land.batchCommand?.enabled} onClick={land.buyBatch}>Seçili bölgeleri ekimle al</button>}
        {land && (land.error || land.command.reason || !landReady) && <small className="farm-build-catalog-status" role="status">
          {land.error ?? land.command.reason ?? 'Bu yapı seçilen bölgeye sığmıyor.'}
        </small>}
        {!regionSeed && !land && stage && !sowingExisting && (fieldLimit || structureLimit || !game.placementReady) && <small className="farm-build-catalog-status">
          {fieldLimit ? 'Tarla sınırına ulaştın.' : structureLimit ? 'Yapı sınırına ulaştın.'
            : game.unavailable ? 'Köy ve cüzdan bağlantısını kontrol et.' : 'Köylüler yolda. Birinin varmasını bekle.'}
        </small>}
      </div>
      {!stage && categories.map((kind, index) => {
        const { title, icon: ChoiceIcon } = BUILDINGS[kind];
        const art = kind === 'home' ? RESIDENCES[VILLAGE_KIND.home].art : kind === 'field' ? basket : stadiumArt;
        const disabled = !land && kind === 'stadium' && !game.state?.supportsStadiums;
        return <FarmWheelChoice key={kind} index={index} count={categories.length} label={title}
          className="farm-build-choice farm-build-category" disabled={disabled} onClick={() => setStage(kind)}>
          {art ? <img src={art} alt="" /> : <ChoiceIcon aria-hidden="true" />}<span>{title}</span>
        </FarmWheelChoice>;
      })}
      {stage === 'home' && residenceChoices.map((id, index) => (
        <FarmWheelChoice key={id} index={index} count={residenceChoices.length} label={RESIDENCES[id].name}
          className="farm-build-choice farm-build-residence" selected={id === residence} onClick={() => setHomeKind(id)}>
          <img src={RESIDENCES[id].art} alt="" /><span>{RESIDENCES[id].name}</span>
        </FarmWheelChoice>
      ))}
      {stage === 'field' && <FarmPepperOrbit selected={variety} disabled={!canChoosePepper} onSelect={setVariety} />}
      {stage === 'stadium' && shownTeams.map((option, index) => <FarmWheelChoice key={option.key}
        index={index} count={PAGE_SIZE} label={option.label} className="farm-build-team"
        selected={expanding ? selectedCell === option.cell : currentTeamId === option.id} onClick={() => {
          setTeamId(option.id);
          setSelectedCell(option.cell);
        }}>
        <span className="farm-build-team-colors" aria-hidden="true"
          style={{ '--team-main': option.primary, '--team-accent': option.secondary } as CSSProperties} />
        <span aria-hidden="true">{option.name.slice(0, 3).toLocaleUpperCase('tr')}</span>
      </FarmWheelChoice>)}
      <div className="farm-wheel-tools" role="group" aria-label="İnşa çarkı kontrolleri">
        {stage ? <button type="button" className="farm-wheel-village" onClick={back}
          aria-label={expanding || sowingExisting ? 'Geri dön' : 'Yapılara dön'} title={expanding || sowingExisting ? 'Geri dön' : 'Yapılara dön'}>
          <ArrowLeft size={20} aria-hidden="true" />
        </button> : !land && <button type="button" className="farm-wheel-village" disabled={game.unavailable}
          onClick={() => { game.chooseMode('remove'); onClose(); }} aria-label="Yapıyı kaldır" title="Yapıyı kaldır">
          <Trash2 size={19} aria-hidden="true" />
        </button>}
        {stage === 'stadium' && pageCount > 1 && <>
          <button type="button" className="farm-wheel-previous" disabled={page === 0} onClick={() => setPage(page - 1)}
            aria-label="Önceki takımlar" title="Önceki takımlar"><ChevronLeft size={20} aria-hidden="true" /></button>
          <button type="button" className="farm-wheel-next" disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}
            aria-label="Sonraki takımlar" title="Sonraki takımlar"><ChevronRight size={20} aria-hidden="true" /></button>
        </>}
        <button type="button" className="farm-wheel-close" aria-label="İnşa çarkını kapat" title="Kapat" onClick={onClose}>
          <X size={17} aria-hidden="true" />
        </button>
      </div>
    </FarmWheelFrame>
  </FarmWheelDialog>;
}
