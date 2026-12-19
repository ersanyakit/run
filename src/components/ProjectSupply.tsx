import { useEffect, useState } from 'react';
import basket from '../assets/images/village/basket.webp';
import { CHILIZ_PROJECTS } from '../game/chilizProjects';
import type { FarmClient, FarmSnapshot } from '../game/farmWeb3';
import { PepperVariety, PEPPERS } from '../game/peppers';
import { harvestQuote } from '../game/production';

export interface SupplyControl {
  client: FarmClient;
  busy: boolean;
  send: (project: string, variety: PepperVariety, approval: boolean) => void;
}

export function ProjectSupply({ snapshot, variety, control }: {
  snapshot: FarmSnapshot; variety: PepperVariety; control: SupplyControl;
}) {
  const [project, setProject] = useState(CHILIZ_PROJECTS[0]);
  const [read, setRead] = useState<{ key: string; approved?: boolean; personal?: bigint; total?: bigint; failed?: boolean }>();
  const { client, busy, send } = control;
  const { account, economy } = snapshot;
  const key = [project.address, account, variety, client.deployment.diamond].join('/');
  useEffect(() => {
    if (!account || !economy || busy) return;
    let active = true;
    void client.supplyInfo(account, project.address, variety).then(value => {
      if (active) setRead({ key, ...value });
    }, () => { if (active) setRead({ key, failed: true }); });
    return () => { active = false; };
  }, [client, key, busy, snapshot.blockNumber, !!economy]);
  if (!account || !economy) return null;
  const index = Object.values(PepperVariety).indexOf(variety);
  const status = read?.key === key ? read : undefined;
  const stock = Math.max(0, economy.limit - economy.issued[index]);
  const available = (snapshot.inventory[variety] ?? 0) >= 1;
  const quote = harvestQuote(economy, [variety]);
  return <section className="farm-supply" aria-label="Proje desteği">
    <header><img src={basket} alt="" width={32} height={32} /> <strong>{PEPPERS[variety].name} · Proje desteği</strong>
      <span>{String(economy.harvests)} XP · {String(economy.deliveries)} teslimat</span></header>
    <p>İlk üretim hakkı {stock}/{economy.limit} · Rezerv {economy.returned[index]} · Sonraki hasat {quote.recycled ? 'rezervden 1 jeton' : quote.tokens ? '1 yeni jeton' : 'yalnız 1 XP'}</p>
    <div>
      <select aria-label="Desteklenecek proje" value={project.address} disabled={busy}
        onChange={e => setProject(CHILIZ_PROJECTS[e.currentTarget.selectedIndex])}>
        {CHILIZ_PROJECTS.map(item => <option key={item.address} value={item.address}>
          {item.name}{item.symbol !== item.name && ' · ' + item.symbol}
        </option>)}
      </select>
      <button type="button" disabled={busy || !available || !economy.limit || snapshot.paused || status?.approved === undefined}
        onClick={() => send(project.address, variety, !status?.approved)}>
        {busy ? 'Onay bekleniyor…' : snapshot.paused ? 'Oyun duraklatıldı' : !economy.limit ? 'Bölge gerekli'
          : !available ? '1 biber gerekli' : status?.failed ? 'Bağlantı hatası' : !status ? 'Kontrol ediliyor…'
            : status.approved ? '1 biber teslim et' : '1 biber için izin ver'}
      </button>
    </div>
    {status?.total !== undefined && <p>{project.symbol} · Senin katkın {String(status.personal)} · Toplam {String(status.total)}</p>}
    <small>Bir biberi çiftlik rezervine gönder, seçtiğin projeye 1 destek puanı yazılsın.
      Aynı çeşidi hasat edince 1 biber geri gelir. Projeye para aktarılmaz. CHZ getirisi yoktur. İzin ve teslimat ayrı ağ ücreti gerektirir.</small>
  </section>;
}
