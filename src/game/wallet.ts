import type { FarmWallet } from './farmWeb3';

declare global {
  interface Window {
    ethereum?: FarmWallet;
  }
}

export interface FarmWalletNetwork {
  name: string;
  rpcUrl: string;
  chainId: number;
  currencySymbol: string;
}

export function shortenAddress(address: string): string {
  return address.length <= 12 ? address : `${address.slice(0, 6)}…${address.slice(-4)}`;
}
