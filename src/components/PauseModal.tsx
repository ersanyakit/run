import { Play, RotateCcw, Home } from 'lucide-react';
import { formatCompactPEPPER, formatNumberTR } from '../game/economy';

interface PauseModalProps {
  ownedLands: number;
  totalStaked: number;
  rewardPool: number;
  onResume: () => void;
  onReset: () => void;
  onBackToTitle: () => void;
}

export function PauseModal({
  ownedLands,
  totalStaked,
  rewardPool,
  onResume,
  onReset,
  onBackToTitle,
}: PauseModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#141b16] p-6 text-[#f3f1ea] shadow-2xl">
        <h2 id="pause-modal-title" className="font-display text-2xl font-bold">
          Simülasyon Duraklatıldı
        </h2>
        <p className="mt-1 text-sm text-[#a3aea4]">
          Zincirdeki ekim ve hasat süreleri oyun menüsü açıkken de ilerler.
        </p>

        <div className="my-5 grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-white/10 bg-[#1a241d] p-3">
            <span className="text-[11px] text-[#a3aea4]">Tarla NFT</span>
            <p className="font-mono-num mt-1 text-lg font-bold">{ownedLands}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#1a241d] p-3">
            <span className="text-[11px] text-[#a3aea4]">Toplam Stake</span>
            <p className="font-mono-num mt-1 text-lg font-bold">
              {formatCompactPEPPER(totalStaked)}
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#1a241d] p-3">
            <span className="text-[11px] text-[#a3aea4]">Ödül Havuzu</span>
            <p className="font-mono-num mt-1 text-lg font-bold text-amber-300">
              {formatNumberTR(rewardPool / 1_000_000)}M
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#dc2626] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#b91c1c] cursor-pointer"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>Devam Et</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-[#f3f1ea] hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Çiftliği Sıfırla</span>
          </button>

          <button
            type="button"
            onClick={onBackToTitle}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-transparent px-4 py-2 text-sm font-medium text-[#a3aea4] hover:bg-white/5 hover:text-white cursor-pointer"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>Ana Ekrana Dön</span>
          </button>
        </div>
      </div>
    </div>
  );
}
