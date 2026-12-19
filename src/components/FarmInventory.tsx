import { useLayoutEffect, useRef, useState } from 'react';
import { Archive, Award, Check, Layers3, Wallet, X } from 'lucide-react';
import fruitAtlas from '../assets/images/pepper-hd/field-fruit-atlas.webp';
import harvest from '../assets/images/landing/harvest-still-life.avif';
import type { FarmSnapshot } from '../game/farmWeb3';
import { collectionProgress } from '../game/production';
import type { GameState } from '../game/economy';
import { DEFAULT_PEPPER, PEPPERS, PepperVariety } from '../game/peppers';
import { ProjectSupply, type SupplyControl } from './ProjectSupply';
import './FarmInventory.css';

const VARIETIES = Object.values(PepperVariety);
type Balances = GameState['pepperInventory'];

interface InventoryProps {
  balances: Balances | undefined;
  walletConnected: boolean;
}

export function InventoryCropIcon({ variety }: { variety: PepperVariety }) {
  const index = VARIETIES.indexOf(variety);
  return <span className="farm-crop-atlas" aria-hidden="true" style={{
    backgroundImage: `url(${fruitAtlas})`,
    backgroundPosition: `${index % 4 / 3 * 100}% ${Math.floor(index / 4) * 50}%`,
  }} />;
}

function cropName(variety: PepperVariety) {
  return PEPPERS[variety].name.replace(/ Pepper$/, '');
}

export function FarmInventoryGrid({ balances, walletConnected, compact, varieties = VARIETIES, selected, onSelect }: InventoryProps & {
  compact?: boolean;
  varieties?: PepperVariety[];
  selected?: PepperVariety;
  onSelect?: (variety: PepperVariety) => void;
}) {
  return (
    <ul aria-label="Biber bakiyeleri" className={compact ? 'farm-inventory-grid farm-inventory-compact' : 'farm-inventory-grid'}>
      {varieties.map(variety => {
        const count = balances ? (balances[variety] ?? 0) : null;
        const name = cropName(variety);
        const body = <>
          <span className="farm-inventory-fruit"><InventoryCropIcon variety={variety} /></span>
          <span className="farm-inventory-name" title={name}>{name}</span>
          <strong className="farm-inventory-count" aria-label={count === null ? (walletConnected ? 'Bakiye okunuyor' : 'Cüzdan bağlı değil') : `${count.toLocaleString('tr-TR')} adet`}>
            {count?.toLocaleString('tr-TR') ?? '—'}
          </strong>
        </>;
        return (
          <li key={variety} data-available={count !== null && count > 0}>
            {onSelect ? <button type="button" className="farm-inventory-crop" aria-pressed={selected === variety} onClick={() => onSelect(variety)}>
              {body}
            </button> : <div className="farm-inventory-crop">{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}

export function FarmInventoryDialog({ snapshot, supply, balances, walletConnected, connecting, walletError, onConnect, onClose }: InventoryProps & {
  snapshot?: FarmSnapshot;
  supply?: SupplyControl;
  connecting: boolean;
  walletError?: string;
  onConnect: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [picked, setPicked] = useState<PepperVariety>();
  const progress = snapshot?.collection === undefined ? undefined : collectionProgress(snapshot.collection);
  const harvested = VARIETIES.filter(variety => (balances?.[variety] ?? 0) > 0);
  const varieties = onlyOwned ? harvested : VARIETIES;
  const selected = picked && varieties.includes(picked) ? picked : harvested[0] ?? (onlyOwned ? undefined : DEFAULT_PEPPER);
  const total = balances ? Object.values(balances).reduce((sum, count) => sum + count, 0) : undefined;
  const count = selected && balances ? (balances[selected] ?? 0) : undefined;
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="farm-inventory-dialog" aria-labelledby="farm-inventory-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      onKeyDown={event => event.stopPropagation()}>
      <div className="farm-inventory-shell">
        <header className="farm-inventory-header">
          <img src={harvest} alt="" width="1000" height="563" />
          <div className="farm-inventory-heading">
            <Archive size={26} strokeWidth={1.5} aria-hidden="true" />
            <h2 id="farm-inventory-title">Hasat ambarı</h2>
            {total !== undefined ? <p>{total.toLocaleString('tr-TR')} biber <span>·</span> {harvested.length} çeşit</p>
              : <p>{walletConnected ? 'Bakiye okunuyor…' : 'Bakiyeni görmek için cüzdanını bağla.'}</p>}
          </div>
          <button type="button" className="farm-inventory-close" aria-label="Envanteri kapat" onClick={onClose}><X size={19} aria-hidden="true" /></button>
        </header>
        {progress && <section className="farm-mastery" aria-label="Kalıcı hasat koleksiyonu">
          <Award size={30} aria-hidden="true" />
          <div>
            <strong>{progress.rank} <span>{progress.count} / {VARIETIES.length} çeşit</span></strong>
            <div className="farm-mastery-track" aria-hidden="true">{VARIETIES.map(v => <i key={v} data-earned={progress.earned.includes(v)} />)}</div>
            <p>{progress.target ? `Sonraki unvan için ${progress.target - progress.count} yeni çeşit hasat et.` : 'Tüm biber çeşitlerini yetiştirdin.'}</p>
          </div>
        </section>}
        <div className="farm-inventory-content">
          <section aria-label="Ambar ürünleri">
            <div className="farm-inventory-filters" role="group" aria-label="Envanter filtresi">
              <button type="button" aria-pressed={!onlyOwned} onClick={() => setOnlyOwned(false)}><Layers3 size={14} aria-hidden="true" /> Tüm çeşitler</button>
              <button type="button" aria-pressed={onlyOwned} disabled={!balances} onClick={() => setOnlyOwned(true)}><Check size={14} aria-hidden="true" /> Cüzdandakiler</button>
            </div>
            {varieties.length > 0 ? <FarmInventoryGrid balances={balances} walletConnected={walletConnected}
              varieties={varieties} selected={selected} onSelect={setPicked} />
              : <p className="farm-inventory-empty" role="status">Hasat ettiğin biberler burada görünecek.</p>}
          </section>
          {selected && <aside className="farm-inventory-detail" aria-label="Seçilen biber">
            <div className="farm-inventory-specimen"><InventoryCropIcon variety={selected} /></div>
            <h3>{cropName(selected)}</h3>
            <dl><dt>Cüzdandaki miktar</dt><dd>{count?.toLocaleString('tr-TR') ?? '—'}</dd></dl>
            {progress && <small className="farm-specimen-status">{progress.earned.includes(selected) ? 'Koleksiyonda' : 'Hasat ederek aç'}</small>}
          </aside>}
        </div>
        {supply && snapshot?.economy && selected && <ProjectSupply snapshot={snapshot} control={{ ...supply, send: (project, variety, approval) => {
          setPicked(variety);
          supply.send(project, variety, approval);
        } }} variety={selected} />}
        {!walletConnected && <footer className="farm-inventory-footer">
          {walletError && <p role="status">{walletError}</p>}
          <button type="button" className="farm-interface-button" onClick={onConnect} disabled={connecting} aria-busy={connecting}>
            <Wallet size={17} aria-hidden="true" /> {connecting ? 'Cüzdan onayı bekleniyor' : 'Cüzdanı bağla'}
          </button>
        </footer>}
      </div>
    </dialog>
  );
}
