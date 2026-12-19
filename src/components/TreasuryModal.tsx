import { X, RefreshCw, Flame, ShieldCheck, ArrowRightLeft } from 'lucide-react';
import {
  GameState,
  PEPPER_PER_CHZ_DEX_RATE,
  formatCompactPEPPER,
  formatNumberTR,
} from '../game/economy';
import { formatChz } from '../game/landPricing';

interface TreasuryModalProps {
  state: GameState;
  onClose: () => void;
  onExecuteBuyback: () => void;
}

export function TreasuryModal({ state, onClose, onExecuteBuyback }: TreasuryModalProps) {
  const { treasury } = state;
  const estimatedPepperOut = Math.floor(treasury.buybackChz * PEPPER_PER_CHZ_DEX_RATE);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="treasury-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#141b16] text-[#f3f1ea] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 id="treasury-modal-title" className="font-display text-xl font-bold">
              Döngüsel Ekonomi &amp; Hazine (CHZ → PEPPER)
            </h2>
            <p className="mt-0.5 text-xs text-[#a3aea4]">
              Tarla NFT satışlarından elde edilen CHZ geliri ödül havuzunu besler.
            </p>
          </div>
          <button
            type="button"
            aria-label="Ekonomi penceresini kapat"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#d6d3c9] hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-6">
          {/* Top Metrics */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-white/10 bg-[#1a241d] p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-[#a3aea4]">
                <ShieldCheck className="h-4 w-4 text-lime-400" aria-hidden="true" />
                <span>Simülasyon Ödül Havuzu</span>
              </div>
              <p className="font-mono-num mt-1.5 text-2xl font-bold text-[#f3f1ea]">
                {formatCompactPEPPER(state.rewardPoolPepper)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#8c968d]">
                %10 hasat vergisi otomatik buraya döner
              </p>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#1a241d] p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-[#a3aea4]">
                <Flame className="h-4 w-4 text-red-400" aria-hidden="true" />
                <span>Yakılan / Kilitlenen PEPPER</span>
              </div>
              <p className="font-mono-num mt-1.5 text-2xl font-bold text-red-300">
                {formatNumberTR(state.burnedPepper)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#8c968d]">
                2x Gübre ve Tarla Yükseltme yakımları
              </p>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#1a241d] p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-[#a3aea4]">
                <ArrowRightLeft className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span>Toplam CHZ Geliri</span>
              </div>
              <p className="font-mono-num mt-1.5 text-2xl font-bold text-amber-300">
                {formatChz(treasury.totalRevenueChz, 'tr-TR')} CHZ
              </p>
              <p className="mt-0.5 text-[11px] text-[#8c968d]">
                {treasury.totalBuybacksExecuted} adet DEX buyback tamamlandı
              </p>
            </div>
          </div>

          {/* Treasury CHZ Split & Kayen Buyback Execution */}
          <div className="rounded-xl border border-amber-500/25 bg-[#19221b] p-4">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h3 className="text-sm font-bold text-[#f3f1ea]">
                  Hazine Dağılımı &amp; Kayen DEX Geri Alımı
                </h3>
                <p className="mt-1 text-xs text-[#a3aea4]">
                  Gelir dağılımı: %50 PEPPER Geri Alım ({formatChz(treasury.buybackChz, 'tr-TR')} CHZ
                  bekliyor) · %30 Likidite ({formatChz(treasury.liquidityChz, 'tr-TR')} CHZ) · %20
                  Geliştirme ({formatChz(treasury.operationsChz, 'tr-TR')} CHZ)
                </p>
              </div>

              <button
                type="button"
                disabled={estimatedPepperOut < 1}
                onClick={onExecuteBuyback}
                className="flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-bold text-[#141b16] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/40 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {estimatedPepperOut > 0
                    ? `Buyback Çalıştır (+${formatCompactPEPPER(estimatedPepperOut)})`
                    : 'Geri alım için CHZ birikiyor'}
                </span>
              </button>
            </div>

            {treasury.totalPepperBoughtBack > 0 && (
              <p className="mt-3 border-t border-white/10 pt-2.5 font-mono-num text-xs text-lime-300">
                Toplam Geri Alınan: {formatNumberTR(treasury.totalPepperBoughtBack)} PEPPER (1 CHZ ={' '}
                {formatNumberTR(PEPPER_PER_CHZ_DEX_RATE)} PEPPER)
              </p>
            )}
          </div>

          {/* Recent On-Chain / Sim Activity Log */}
          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-[#a3aea4]">
              Son Protokol İşlemleri
            </h3>
            <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-white/10 bg-[#0e1410] p-3">
              {state.activities.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 border-b border-white/5 pb-1.5 text-xs last:border-none last:pb-0"
                >
                  <span className="text-[#e7e5dc]">{item.summary}</span>
                  <span className="font-mono-num shrink-0 text-[11px] text-[#8c968d]">
                    {item.hour}sa
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
