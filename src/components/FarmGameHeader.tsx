import type { Ref } from 'react';
import { Archive, Coins, MapPinned, Pause, RotateCcw, Settings2, Sprout, Volume2, VolumeX, Wallet, type LucideIcon } from 'lucide-react';
import { formatChz } from '../game/landPricing';
import { shortenAddress } from '../game/wallet';
import './FarmGameHeader.css';

interface ResourceProps {
  label: string;
  accessibleLabel?: string;
  value: string;
  icon: LucideIcon;
  accent: 'gold' | 'clay' | 'leaf';
  title?: string;
  onClick?: () => void;
  opensDialog?: boolean;
  busy?: boolean;
}

function GameResource({ label, accessibleLabel, value, icon: Icon, accent, title, onClick, opensDialog, busy }: ResourceProps) {
  const content = <>
    <span className="farm-hud-resource-icon"><Icon size={21} strokeWidth={1.7} aria-hidden="true" /></span>
    <span className="farm-hud-resource-text">
      <span>{label}</span>
      <strong>{value}</strong>
    </span>
  </>;
  return onClick
    ? <button type="button" className={`farm-hud-resource${opensDialog ? ' farm-hud-inventory' : ''}`}
      data-accent={accent} aria-label={accessibleLabel} title={title}
      aria-haspopup={opensDialog ? 'dialog' : undefined} aria-busy={busy} disabled={busy} onClick={onClick}>{content}</button>
    : <div className="farm-hud-resource" data-accent={accent} aria-label={accessibleLabel} title={title}>{content}</div>;
}

export function FarmGameHeader({
  headerRef, toolsRef, chainId, walletAddress, connecting, balance, harvests, landCount, muted,
  onConnect, onOpenInventory, onToggleMute, onPause, onResetView,
}: {
  headerRef: Ref<HTMLElement>;
  chainId: number;
  toolsRef: Ref<HTMLDetailsElement>;
  walletAddress: string | null;
  connecting: boolean;
  balance: number | undefined;
  harvests: number | undefined;
  landCount: number | undefined;
  muted: boolean;
  onConnect: () => void;
  onOpenInventory: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onResetView: () => void;
}) {
  const currency = chainId === 88888 ? 'CHZ' : 'Test CHZ';
  const network = chainId === 88888 ? 'Chiliz' : chainId === 88882 ? 'Spicy' : chainId === 31337 ? 'Hardhat' : String(chainId);
  const shortBalance = balance?.toLocaleString('tr-TR', { maximumFractionDigits: balance >= 1 ? 2 : 6 });
  const exactBalance = balance === undefined ? undefined : `${formatChz(balance, 'tr-TR')} ${currency} · ${network}`;
  const harvestText = harvests?.toLocaleString('tr-TR') ?? '—';
  const landText = landCount?.toLocaleString('tr-TR') ?? '—';

  return <header ref={headerRef} className="farm-hud">
    <div className="farm-hud-resources" role="group" aria-label="Oyun kaynakları">
      <span className="farm-hud-seal" aria-hidden="true"><Sprout size={25} strokeWidth={1.55} /></span>
      {walletAddress
        ? <GameResource label={currency} accessibleLabel="CHZ bakiye" value={shortBalance ?? '—'} icon={Coins} accent="gold"
          title={exactBalance ?? 'CHZ bakiyesi okunuyor'} />
        : <GameResource label={currency} accessibleLabel="Cüzdanı bağla" value={connecting ? 'Bekleniyor' : 'Bağla'} icon={Wallet}
          accent="gold" busy={connecting} onClick={onConnect} />}
      <GameResource label="Hasat" accessibleLabel="Hasat envanterini aç" value={harvestText} icon={Archive} accent="clay"
        title={harvests === undefined ? 'Hasat ambarını aç' : `${harvestText} biber · Ambarı aç`} opensDialog onClick={onOpenInventory} />
      <GameResource label="Bölgeler" accessibleLabel="Sahip olunan bölgeler" value={landText} icon={MapPinned} accent="leaf"
        title={landCount === undefined ? undefined : `${landText} bölge`} />
    </div>

    <details ref={toolsRef} className="farm-game-tools">
      <summary aria-label="Oyun araçları" title="Oyun araçları" className="farm-hud-tool-trigger">
        <Settings2 size={22} strokeWidth={1.65} aria-hidden="true" />
      </summary>
      <div className="farm-game-tools-list">
        <button type="button" onClick={onConnect} disabled={connecting} className="farm-game-tool">
          <Wallet size={17} aria-hidden="true" />
          <span>Cüzdan <small>{connecting ? 'Bağlanıyor…' : walletAddress ? shortenAddress(walletAddress) : 'Bağla'}</small>
            {exactBalance && <small>{exactBalance}</small>}</span>
        </button>
        <button type="button" onClick={onToggleMute} className="farm-game-tool">
          {muted ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
          {muted ? 'Sesi aç' : 'Sesi kapat'}
        </button>
        <button type="button" onClick={onPause} className="farm-game-tool">
          <Pause size={17} aria-hidden="true" /> Oyunu duraklat
        </button>
        <button type="button" onClick={onResetView} className="farm-game-tool">
          <RotateCcw size={17} aria-hidden="true" /> Harita görünümünü sıfırla
        </button>
      </div>
    </details>
  </header>;
}
