import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatEther } from 'ethers';
import { Check, ChevronRight, Clock3, Sprout, Wheat, X } from 'lucide-react';
import orchard from '../assets/images/landing/pepper-valley.avif';
import { farmError, type FarmClient, type FarmSnapshot } from '../game/farmWeb3';
import { PEPPERS } from '../game/peppers';
import { cropProgress, timeLeft, harvestQuote } from '../game/production';
import type { FarmVillageGame } from '../game/useFarmVillage';
import type { HarvestPick } from '../game/village';
import { InventoryCropIcon } from './FarmInventory';
import './VillageHarvestDialog.css';

const pickKey = ({ cell, variety, readyAt }: HarvestPick) => [cell, variety, readyAt].join('/');

export function VillageHarvestDialog({ game, client, snapshot, regionId, account, initialCell, onSow }: {
  game: FarmVillageGame;
  client: FarmClient;
  snapshot: FarmSnapshot;
  regionId: string;
  account: string;
  initialCell?: number;
  onSow: (cell: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [selection, setSelection] = useState(() => game.readyFields
    .filter(field => initialCell === undefined || field.cell === initialCell).map(pickKey));
  const [repeat, setRepeat] = useState(false);
  const [fee, setFee] = useState<{ key: string; wei?: bigint; error?: string }>();
  const replant = snapshot.canPlant && repeat;
  const picks = useMemo(() => game.fields.filter(f => selection.includes(pickKey(f))
    && cropProgress(f, snapshot.timestamp).phase === 'ready'), [game.fields, selection, snapshot.timestamp]);
  const key = String(replant) + ':' + picks.map(pickKey).join(',');
  const quote = fee?.key === key ? fee : undefined;
  const cost = quote?.wei;
  const insufficient = cost !== undefined && cost > snapshot.balance;
  const { tokens, recycled } = harvestQuote(snapshot.economy, picks.map(pick => pick.variety));
  const reward = Number(formatEther(BigInt(tokens) * snapshot.harvestAmount));
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    if (!picks.length || game.busy) return;
    let active = true;
    const estimate = () => client.collectionFee(account, regionId, picks, replant).then(wei => {
      if (active) setFee({ key, wei });
    }, error => {
      if (active) setFee({ key, error: farmError(error) });
    });
    void estimate();
    const timer = window.setInterval(estimate, 20000);
    return () => { active = false; window.clearInterval(timer); };
    // The key includes every quoted field, its crop cycle and the replant choice.
  }, [client, account, regionId, key, game.busy]);

  return <dialog ref={ref} className="farm-inventory-dialog village-harvest" aria-labelledby="production-title"
    onKeyDown={e => e.stopPropagation()} onCancel={e => { e.preventDefault(); game.closeHarvest(); }}
    onClick={e => { if (e.target === e.currentTarget) game.closeHarvest(); }}>
    <div>
      <header className="farm-inventory-header">
        <img src={orchard} alt="" />
        <div className="farm-inventory-heading">
          <small>{game.active?.label}</small>
          <h2 id="production-title">Köy hasadı</h2>
          <p>{game.readyFields.length} hazır · {game.fields.length} tarla</p>
        </div>
        <button type="button" className="farm-inventory-close" aria-label="Hasadı kapat" onClick={game.closeHarvest}><X size={19} /></button>
      </header>
      <div className="village-harvest-body">
        <div className="village-harvest-caption">
          <span><Clock3 size={15} />{game.growthHours} saat / ürün</span>
          {game.readyFields.length > 1 && <button type="button" disabled={game.busy}
            onClick={() => setSelection(picks.length === game.readyFields.length ? [] : game.readyFields.map(pickKey))}>
            {picks.length === game.readyFields.length ? 'Seçimi kaldır' : 'Tümünü seç'}
          </button>}
        </div>
        {game.fields.map((field, index) => {
          const { phase, remaining, percent } = cropProgress(field, snapshot.timestamp);
          const ready = phase === 'ready';
          const empty = phase === 'empty';
          const label = ready ? 'Hasada hazır' : empty ? 'Tohum seç' : phase === 'building' ? 'Kuruluyor' : phase === 'waiting' ? 'Köylü yolda' : 'Yetişiyor';
          const id = pickKey(field);
          const selected = ready && selection.includes(id);
          return <button type="button" className="village-crop-row" key={field.cell} data-phase={phase}
            disabled={game.busy || (!ready && !empty)} aria-pressed={ready ? selected : undefined}
            onClick={() => empty ? onSow(field.cell) : setSelection(prev => selected ? prev.filter(p => p !== id) : [...prev, id])}>
            <span className="village-crop-medal">
              {field.readyAt ? <InventoryCropIcon variety={field.variety} /> : <Sprout size={23} />}
            </span>
            <span className="village-crop-info">
              <strong>{field.readyAt ? PEPPERS[field.variety].name.replace(/ Pepper$/, '') : 'Boş tarla'} <small>· {index + 1}</small></strong>
              <span>{label}{remaining > 0 && ' · ' + timeLeft(remaining)}</span>
              {!empty && <span className="village-growth"><i style={{ width: percent + '%' }} /></span>}
            </span>
            {ready ? <span className="village-tick">{selected && <Check size={15} />}</span>
              : empty ? <ChevronRight size={18} /> : <small>%{percent}</small>}
          </button>;
        })}
        {game.readyFields.length > 0 && <>
          {snapshot.canPlant ? <label className="village-replant">
            <input type="checkbox" checked={repeat} disabled={game.busy} onChange={e => setRepeat(e.target.checked)} />
            Aynı çeşitleri yeniden ek
          </label> : <p>Yeni ekim kapalı. Hazır ürünleri toplayabilirsin.</p>}
          {picks.length > 0 && <div className="village-yield">
            <strong>+{reward.toLocaleString('tr-TR')} ürün jetonu · +{picks.length} XP</strong>
            {recycled > 0 && <span>{recycled} ürün rezervden geri dönecek.</span>}
            {tokens < picks.length && <span>{picks.length - tokens} hasat yalnız XP verir. Jeton için önce ambardan aynı çeşidi teslim et.</span>}
            <span>{cost !== undefined ? 'Tahmini ağ ücreti ≈ ' + Number(formatEther(cost)).toLocaleString('tr-TR', { maximumSignificantDigits: 4 }) + ' CHZ'
              : quote?.error ? 'Ücret hesaplanamadı' : 'Ağ ücreti hesaplanıyor…'}</span>
          </div>}
          <button type="button" className="village-collect" disabled={!picks.length || game.unavailable || cost === undefined || insufficient}
            onClick={() => game.collect(picks.map(field => field.cell), replant)}>
            <Wheat size={20} />{game.busy ? 'Onay bekleniyor…' : !picks.length ? 'Hazır tarla seç' :
              replant ? 'Topla ve yeniden ek' : `${picks.length} tarlayı topla`}
          </button>
          {(game.orderError || quote?.error || game.error || insufficient || snapshot.paused) &&
            <p role="alert">{game.orderError ?? quote?.error ?? game.error ?? (insufficient ? 'Ağ ücreti için CHZ yetersiz.' : 'Üretim duraklatıldı.')}</p>}
        </>}
      </div>
    </div>
  </dialog>;
}
