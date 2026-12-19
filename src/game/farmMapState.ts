import { formatEther } from 'ethers';
import { createInitialState, getLandTierForArea, type FarmPlot, type GameState } from './economy';
import { getRegionFieldPolygon } from './farmFootprint';
import type { FarmClient, FarmSnapshot } from './farmWeb3';
import { snapToGeoCell, type OtherPlayerFarm } from './worldMap';

const EMPTY_STATE: GameState = {
  ...createInitialState({ withStarterPlot: false }),
  walletAddress: null,
  chzBalance: 0,
  pepperBalance: 0,
  rewardPoolPepper: 0,
};

export function toFarmMapState(client: FarmClient | undefined, snapshot: FarmSnapshot | undefined, account: string | null) {
  const plots: (FarmPlot | null)[] = Array.from({ length: snapshot?.regions.length ?? 0 }, () => null);
  const otherFarms: OtherPlayerFarm[] = [];

  snapshot?.regions.forEach((entry, slotIndex) => {
    if (!entry.owner) return;
    const province = client?.provinces.get(entry.id);
    const tierId = getLandTierForArea(entry.areaM2);
    if (!province || !tierId) return;
    const [lng, lat] = province.center;
    const region = { id: province.id, polygons: province.polygons };
    const cellId = snapToGeoCell(lat, lng).cellId;
    const stats = { tokenId: slotIndex + 1, tierId, level: 1, stakedPepper: 0, totalHarvested: entry.harvestCount };
    if (entry.owner !== account) {
      otherFarms.push({
        ...stats, id: province.id, ownerAddress: entry.owner, ownerTag: entry.owner.slice(0, 8),
        regionName: province.name, lat, lng, cellId, areaM2: entry.areaM2, region, fertilized: false,
      });
      return;
    }
    const now = snapshot.timestamp;
    plots[slotIndex] = {
      ...stats,
      slotIndex,
      pepperVariety: entry.variety,
      harvestCount: entry.harvestCount,
      chainCropReadyAt: entry.readyAt,
      cooldownHoursRemaining: Math.max(0, entry.readyAt - now) / 3600,
      pendingPepper: 0,
      fertilizerHoursRemaining: 0,
      mintedAtHour: 0,
      geo: {
        lat, lng, region, cellId, label: province.name, areaM2: entry.areaM2,
        footprint: getRegionFieldPolygon(region), placement: 'region',
      },
    };
  });

  const linked = !!snapshot && account !== null && snapshot.account === account;
  const state: GameState = {
    ...EMPTY_STATE, plots, walletAddress: account,
    chainId: client?.deployment.chainId ?? 31337,
    walletMode: account ? 'injected' : 'demo',
    chzBalance: linked ? Number(formatEther(snapshot.balance)) : 0,
    pepperInventory: linked ? snapshot.inventory : {},
  };
  return { state, otherFarms };
}
