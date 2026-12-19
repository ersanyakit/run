import { useLayoutEffect, useRef, useState } from 'react';
import { Copy, Wallet, X } from 'lucide-react';
import type { FarmWalletNetwork } from '../game/wallet';
import './FarmWalletSetupDialog.css';

export function FarmWalletSetupDialog({ network, connecting, error, onRetry, onClose }: {
  network: FarmWalletNetwork;
  connecting: boolean;
  error?: string;
  onRetry: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copyStatus, setCopyStatus] = useState('');
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);

  const copyRpc = async () => {
    try {
      await navigator.clipboard.writeText(network.rpcUrl);
      setCopyStatus('RPC adresi kopyalandı.');
    } catch {
      setCopyStatus('RPC adresini seçip kopyalayabilirsin.');
    }
  };

  return (
    <dialog ref={dialog} className="farm-wallet-setup" aria-labelledby="farm-wallet-setup-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => event.stopPropagation()}>
      <header>
        <Wallet size={21} aria-hidden="true" />
        <h2 id="farm-wallet-setup-title">Cüzdana ağı ekle</h2>
        <button type="button" onClick={onClose} aria-label="Ağ kurulumunu kapat"><X size={19} aria-hidden="true" /></button>
      </header>
      <p>Cüzdanında <strong>Özel ağ ekle</strong> ekranını aç. Bu bilgileri kaydet ve ardından oyuna dön.</p>
      <dl>
        <div><dt>Ağ adı</dt><dd>{network.name}</dd></div>
        <div className="farm-wallet-network-rpc">
          <dt>RPC adresi</dt>
          <dd><code>{network.rpcUrl}</code><button type="button" onClick={copyRpc} aria-label="RPC adresini kopyala"><Copy size={16} aria-hidden="true" /></button></dd>
        </div>
        <div><dt>Zincir kimliği</dt><dd>{network.chainId}</dd></div>
        <div><dt>Para birimi</dt><dd>{network.currencySymbol}</dd></div>
      </dl>
      {copyStatus && <p role="status">{copyStatus}</p>}
      {error && <p role="alert">{error}</p>}
      <button type="button" className="farm-wallet-setup-retry" onClick={onRetry} disabled={connecting} aria-busy={connecting}>
        {connecting ? 'Cüzdan onayı bekleniyor' : 'Ağı ekledim, bağlan'}
      </button>
    </dialog>
  );
}
