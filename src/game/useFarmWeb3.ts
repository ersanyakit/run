import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserProvider, getAddress, toQuantity } from 'ethers';
import { FarmClient, farmError, openFarm, type FarmSnapshot } from './farmWeb3';
import type { FarmWalletNetwork } from './wallet';

export function useFarmWeb3() {
  const [client, setClient] = useState<FarmClient>();
  const [account, setAccount] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<FarmSnapshot>();
  const [error, setError] = useState<string>();
  const readId = useRef(0);
  const inFlight = useRef(0);
  const activeAccount = useRef(account);
  activeAccount.current = account;

  useEffect(() => {
    let active = true;
    void openFarm().then(value => {
      if (active) setClient(value);
    }).catch(reason => {
      if (active) setError(farmError(reason));
    });
    return () => { active = false; };
  }, []);

  const refresh = useCallback(async () => {
    if (!client) return;
    const id = ++readId.current;
    inFlight.current = id;
    try {
      const next = await client.read(activeAccount.current);
      if (id === readId.current) {
        setSnapshot(next);
        setError(undefined);
      }
      return next;
    } catch (reason) {
      if (id === readId.current) setError(farmError(reason));
    } finally {
      if (inFlight.current === id) inFlight.current = 0;
    }
  }, [client]);

  useEffect(() => {
    void refresh();
    if (client) void client.loadSaleCatalog().then(refresh, () => {});
    const tick = () => {
      if (!document.hidden && !inFlight.current) void refresh();
    };
    const poll = window.setInterval(tick, 6000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      ++readId.current;
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [account, client, refresh]);

  useEffect(() => {
    const wallet = window.ethereum;
    if (!client || !wallet) return;
    let current = true;
    let eventId = 0;
    const sync = async () => {
      const id = ++eventId;
      try {
        const [chainId, accounts] = await Promise.all([
          wallet.request({ method: 'eth_chainId' }),
          wallet.request({ method: 'eth_accounts' }),
        ]);
        if (!current || id !== eventId) return;
        const [address] = accounts as string[];
        if (BigInt(chainId as string) !== BigInt(client.deployment.chainId) || !address) {
          setAccount(null);
          return;
        }
        await client.verifyDeployment(new BrowserProvider(wallet));
        if (current && id === eventId) setAccount(getAddress(address));
      } catch {
        if (current && id === eventId) setAccount(null);
      }
    };
    void sync();
    wallet.on?.('accountsChanged', sync);
    wallet.on?.('chainChanged', sync);
    wallet.on?.('disconnect', sync);
    return () => {
      current = false;
      wallet.removeListener?.('accountsChanged', sync);
      wallet.removeListener?.('chainChanged', sync);
      wallet.removeListener?.('disconnect', sync);
    };
  }, [client]);

  const connect = async (): Promise<FarmWalletNetwork | undefined> => {
    if (!client) throw new Error(error ?? 'Hardhat çiftliği henüz yüklenmedi.');
    const wallet = window.ethereum;
    if (!wallet) throw new Error('Satın almak için MetaMask gibi bir tarayıcı cüzdanı gerekli.');
    const chainId = toQuantity(client.deployment.chainId);
    const network: FarmWalletNetwork = {
      name: client.deployment.chainId === 31337 ? 'HABAFARM · Hardhat Local' : client.deployment.chainId === 88888 ? 'Chiliz Chain' : 'Chiliz Spicy',
      chainId: client.deployment.chainId,
      rpcUrl: client.deployment.rpcUrl,
      currencySymbol: 'CHZ',
    };
    const isFarmChain = async () =>
      BigInt(await wallet.request({ method: 'eth_chainId' }) as string) === BigInt(chainId);
    if (!(await isFarmChain())) {
      try {
        await wallet.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
      } catch (reason) {
        const error = reason as { code?: number; data?: { originalError?: { code?: number } } } | null;
        const code = Number(error?.data?.originalError?.code ?? error?.code);
        if (code === 4200 || (code === 4902 && new URL(network.rpcUrl).protocol !== 'https:')) return network;
        if (code !== 4902) throw reason;
        await wallet.request({ method: 'wallet_addEthereumChain', params: [{
          chainId, chainName: network.name,
          nativeCurrency: { name: network.chainId === 88888 ? 'Chiliz' : 'Test CHZ', symbol: network.currencySymbol, decimals: 18 },
          rpcUrls: [network.rpcUrl],
        }] });
        if (!(await isFarmChain())) await wallet.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
      }
    }
    const [address] = await wallet.request({ method: 'eth_requestAccounts' }) as string[];
    if (!address) throw new Error('Cüzdan hesabı seçilmedi.');
    await client.verifyDeployment(new BrowserProvider(wallet));
    setAccount(getAddress(address));
  };

  return { client, account, snapshot, error, refresh, connect };
}
