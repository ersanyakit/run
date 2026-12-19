import { formatEther } from 'ethers';
import type { FarmPlot } from './economy';
import type { FarmPlacementPreview } from './farmFootprint';
import type { ChainRegion } from './farmWeb3';
import { formatChz } from './landPricing';
import { getCropStage } from './peppers';

export function getFarmQuote(previews: readonly FarmPlacementPreview[], regions: ReadonlyMap<string, ChainRegion>) {
  const listings = previews.map(preview => regions.get(preview.location.region?.id ?? ''));
  const totalWei = listings.reduce((sum, listing) => sum + (listing?.price ?? 0n), 0n);
  return {
    count: previews.length,
    areaM2: previews.reduce((sum, preview) => sum + preview.areaM2, 0),
    prices: listings.map(listing => Number(formatEther(listing?.price ?? 0n))),
    totalWei,
    price: Number(formatEther(totalWei)),
    unavailable: listings.some(listing => !listing?.areaM2 || !!listing.owner || listing.overlapsSoldLand),
  };
}

type ActionKind = 'buy' | 'connect' | 'plant' | 'harvest' | 'wait';

export interface FarmCommand {
  kind: ActionKind;
  label: string;
  enabled: boolean;
  value?: string;
  reason?: string;
  busy?: boolean;
  purchase?: {
    price: string;
    balance?: string;
    insufficientBalance: boolean;
  };
}

interface WalletConnectionState {
  walletConnecting: boolean;
  walletError?: string;
  isTransacting: boolean;
}

export function getWalletConnectionCommand(state: WalletConnectionState): FarmCommand {
  return {
    kind: 'connect',
    label: state.walletConnecting ? 'Cüzdan onayı bekleniyor' : 'Cüzdanı bağla',
    enabled: !state.walletConnecting && !state.isTransacting,
    reason: state.walletError,
    busy: state.walletConnecting,
  };
}

export function getPurchaseCommand(quote: ReturnType<typeof getFarmQuote>, state: WalletConnectionState & {
  walletConnected: boolean;
  walletBalance?: bigint;
  saleReady: boolean;
  chainMessage?: string;
  batchPending: number;
}): FarmCommand {
  const price = formatChz(quote.price, 'tr-TR');
  const value = `${price} CHZ`;
  if (!state.walletConnected || state.walletConnecting) return { ...getWalletConnectionCommand(state), value };
  const purchase = {
    price,
    balance: state.walletBalance === undefined ? undefined : formatChz(Number(formatEther(state.walletBalance)), 'tr-TR'),
    insufficientBalance: state.walletBalance !== undefined && state.walletBalance < quote.totalWei,
  };
  if (state.isTransacting) {
    return { kind: 'buy', label: 'Zincir onayı bekleniyor', enabled: false, value, purchase, busy: true };
  }
  const reason = state.chainMessage ??
    (quote.unavailable ? 'Seçimde satışa açık olmayan bölge var.' :
      !state.saleReady ? 'Çiftlik şu anda işlem almıyor.' :
        state.walletBalance === undefined ? 'Cüzdan bakiyesi okunuyor.' :
          purchase.insufficientBalance ? 'Bakiye yetersiz.' : undefined);

  return {
    kind: 'buy',
    label: 'Satın al ve başla',
    enabled: quote.count > 0 && state.batchPending === 0 && !reason,
    value,
    purchase,
    reason,
  };
}

export function getCultivationCommand(plot: FarmPlot, state: {
  isTransacting: boolean;
  farmingPaused: boolean;
  saleReady: boolean;
}): FarmCommand {
  if (state.isTransacting) return { kind: 'wait', label: 'Zincir onayı bekleniyor', enabled: false };
  if (!plot.chainCropReadyAt) {
    return { kind: 'plant', label: 'Biber ek', enabled: !state.farmingPaused && state.saleReady };
  }
  if (getCropStage(plot).level === 11) {
    return { kind: 'harvest', label: 'Hasat et', enabled: !state.farmingPaused, value: '+1 XP · stoka göre jeton' };
  }
  return {
    kind: 'wait', label: 'Hasat bekleniyor', enabled: false,
    value: plot.cooldownHoursRemaining >= 1
      ? `${Math.ceil(plot.cooldownHoursRemaining)} sa.`
      : `${Math.ceil(plot.cooldownHoursRemaining * 60)} dk.`,
  };
}
