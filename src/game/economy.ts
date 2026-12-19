import { getDefaultPlotGeo, snapToGeoCell } from './geo';
import { farmPolygonsOverlap, getFarmPolygon, getFarmPolygons, getFarmRegionArea, type FarmLocation, type FarmPlacementPreview } from './farmFootprint';
import { CHZ_DECIMAL_PLACES, CHZ_UNITS_PER_TOKEN, formatChz, getLandPriceChz, getLandPriceUnits, getLandPricing } from './landPricing';
import { DEFAULT_PEPPER, HARVEST_COOLDOWN_HOURS, PEPPERS, PepperVariety, getCropStage, getPepperVariety } from './peppers';

export { HARVEST_COOLDOWN_HOURS } from './peppers';

export type LandTierId = 'small' | 'medium' | 'large' | 'golden';

export interface LandTier {
  id: LandTierId;
  name: string;
  rarity: string;
  areaM2: number;
  baseCapacity: number;
  multiplier: number;
  description: string;
  imagePath: string;
  accentHex: string;
}

export interface GeoCoord extends FarmLocation {
  cellId: string;
  label?: string;
  areaM2?: number;
  placement?: FarmPlacementPreview['placement'];
}

export interface FarmPlot {
  slotIndex: number;
  tokenId: number;
  tierId: LandTierId;
  level: number;
  stakedPepper: number;
  pendingPepper: number;
  cooldownHoursRemaining: number;
  fertilizerHoursRemaining: number;
  totalHarvested: number;
  mintedAtHour: number;
  pepperVariety?: PepperVariety;
  harvestCount?: number;
  chainCropReadyAt?: number;
  geo?: GeoCoord;
}

export interface TreasuryState {
  totalRevenueChz: number;
  buybackChz: number;
  liquidityChz: number;
  operationsChz: number;
  totalBuybacksExecuted: number;
  totalPepperBoughtBack: number;
}

export interface EconomyActivity {
  id: string;
  hour: number;
  type: 'mint' | 'stake' | 'unstake' | 'harvest' | 'fertilize' | 'upgrade' | 'buyback' | 'faucet';
  summary: string;
}

export interface GameState {
  walletAddress: string | null;
  walletMode: 'demo' | 'injected';
  chainId: number;
  chzBalance: number;
  pepperBalance: number;
  rewardPoolPepper: number;
  burnedPepper: number;
  totalStakedPepper: number;
  gameHoursElapsed: number;
  plots: (FarmPlot | null)[];
  pepperInventory?: Partial<Record<PepperVariety, number>>;
  nextTokenId: number;
  treasury: TreasuryState;
  activities: EconomyActivity[];
}

export interface ActionResult {
  ok: boolean;
  state: GameState;
  message: string;
  highlightAmount?: number;
}

export const MAX_PLOT_LEVEL = 3;
export const BASE_DAILY_YIELD_RATE = 0.025; // 2.5% per 24 game-hours at 1.0x multiplier
export const HARVEST_TAX_RATE = 0.10; // 10% returns to Reward Pool
export const FERTILIZER_COST_PEPPER = 50_000;
export const FERTILIZER_DURATION_HOURS = 24;
export const FERTILIZER_SPEED_MULTIPLIER = 2;
export const PEPPER_PER_CHZ_DEX_RATE = 4_500;

export const UPGRADE_COST_BY_LEVEL: Record<number, number> = {
  1: 150_000,
  2: 400_000,
};

export const TREASURY_SPLIT = {
  buyback: 0.50,
  liquidity: 0.30,
  operations: 0.20,
} as const;

export const CHILIZ_NETWORKS = {
  mainnet: {
    chainId: 88888,
    chainIdHex: '0x15b38',
    name: 'Chiliz Chain Mainnet',
    rpcUrl: 'https://rpc.ankr.com/chiliz',
    explorerUrl: 'https://chiliscan.com',
    symbol: 'CHZ',
  },
  spicy: {
    chainId: 88882,
    chainIdHex: '0x15b32',
    name: 'Chiliz Spicy Testnet',
    rpcUrl: 'https://spicy-rpc.chiliz.com',
    explorerUrl: 'https://testnet.chiliscan.com',
    symbol: 'CHZ',
  },
} as const;

export const LAND_TIERS: Record<LandTierId, LandTier> = {
  small: {
    id: 'small',
    name: 'Küçük Bahçe',
    rarity: 'Standart',
    areaM2: 1_000,
    baseCapacity: 1_000_000,
    multiplier: 1.0,
    description: 'Başlangıç çiftçileri için 1M PEPPER kapasiteli ahşap çitli tarla NFT.',
    imagePath: '/src/assets/images/land_common_1797429089018.jpg',
    accentHex: '#65a30d',
  },
  medium: {
    id: 'medium',
    name: 'Verimli Tarla',
    rarity: 'Nadir',
    areaM2: 2_500,
    baseCapacity: 3_000_000,
    multiplier: 1.25,
    description: 'Taş sulama kanallı ve %25 ek verim çarpanlı genişletilmiş parsel.',
    imagePath: '/src/assets/images/land_common_1797429089018.jpg',
    accentHex: '#0ea5e9',
  },
  large: {
    id: 'large',
    name: 'Büyük Çiftlik',
    rarity: 'Epik',
    areaM2: 5_000,
    baseCapacity: 7_500_000,
    multiplier: 1.4,
    description: 'Yüksek kapasiteli (7.5M PEPPER) taş duvarlı profesyonel üretim alanı.',
    imagePath: '/src/assets/images/land_epic_1797429089523.jpg',
    accentHex: '#dc2626',
  },
  golden: {
    id: 'golden',
    name: 'Altın Tarla',
    rarity: 'Efsanevi',
    areaM2: 10_000,
    baseCapacity: 15_000_000,
    multiplier: 1.5,
    description: '15M PEPPER kapasitesi ve 1.5x verim çarpanıyla zirve hasat tarlası.',
    imagePath: '/src/assets/images/land_legendary_1797429091470.jpg',
    accentHex: '#f59e0b',
  },
};

export function getLandTierForArea(areaM2: number): LandTierId | undefined {
  if (!Number.isSafeInteger(areaM2) || areaM2 <= 0) return undefined;
  return (Object.values(LAND_TIERS) as LandTier[]).reduce<LandTier | undefined>((best, tier) =>
    areaM2 >= tier.areaM2 && (!best || tier.areaM2 > best.areaM2) ? tier : best, undefined)?.id ?? 'small';
}

export function createInitialState({ withStarterPlot = true } = {}): GameState {
  const starterPlot: FarmPlot | undefined = withStarterPlot ? {
    slotIndex: 0,
    tokenId: 101,
    tierId: 'small',
    level: 1,
    stakedPepper: 500_000,
    pendingPepper: 9_375,
    cooldownHoursRemaining: 6,
    fertilizerHoursRemaining: 0,
    totalHarvested: 0,
    mintedAtHour: 0,
    pepperVariety: DEFAULT_PEPPER,
    geo: {
      lat: 40.9908,
      lng: 29.0295,
      cellId: '34159_19353',
      label: 'İstanbul · Kadıköy',
      areaM2: LAND_TIERS.small.areaM2,
    },
  } : undefined;
  const starterPriceChz = starterPlot ? getLandPriceChz(LAND_TIERS.small.areaM2) : 0;

  return {
    walletAddress: '0x71C...9A4F',
    walletMode: 'demo',
    chainId: CHILIZ_NETWORKS.spicy.chainId,
    chzBalance: 1_500,
    pepperBalance: 2_500_000,
    rewardPoolPepper: 50_000_000,
    burnedPepper: 0,
    totalStakedPepper: starterPlot?.stakedPepper ?? 0,
    gameHoursElapsed: starterPlot ? 18 : 0,
    plots: starterPlot ? [starterPlot] : [],
    pepperInventory: {},
    nextTokenId: (starterPlot?.tokenId ?? 100) + 1,
    treasury: {
      totalRevenueChz: starterPriceChz,
      buybackChz: starterPriceChz * TREASURY_SPLIT.buyback,
      liquidityChz: starterPriceChz * TREASURY_SPLIT.liquidity,
      operationsChz: starterPriceChz * TREASURY_SPLIT.operations,
      totalBuybacksExecuted: 0,
      totalPepperBoughtBack: 0,
    },
    activities: starterPlot ? [
      {
        id: 'init-1',
        hour: 0,
        type: 'mint',
        summary: `Parsel #1 (Küçük Bahçe #101) ${formatChz(starterPriceChz, 'tr-TR')} CHZ ile mint edildi.`,
      },
      {
        id: 'init-2',
        hour: 0,
        type: 'stake',
        summary: 'Parsel #1 üzerine 500.000 PEPPER stake edildi.',
      },
    ] : [],
  };
}

export function getOwnedLandCount(state: GameState): number {
  return state.plots.filter((plot): plot is FarmPlot => plot !== null).length;
}

export function getPlotAreaM2(plot: FarmPlot): number {
  return plot.geo?.areaM2 ?? LAND_TIERS[plot.tierId].areaM2;
}

export function getPlotCapacity(plot: FarmPlot): number {
  const tier = LAND_TIERS[plot.tierId];
  return Math.round(tier.baseCapacity * (1 + (plot.level - 1) * 0.25));
}

export function getPlotMultiplier(plot: FarmPlot): number {
  const tier = LAND_TIERS[plot.tierId];
  return Number((tier.multiplier + (plot.level - 1) * 0.15).toFixed(2));
}

export function getPlotHourlyYield(plot: FarmPlot): number {
  if (plot.stakedPepper <= 0) return 0;
  const multiplier = getPlotMultiplier(plot);
  const fertFactor = plot.fertilizerHoursRemaining > 0 ? FERTILIZER_SPEED_MULTIPLIER : 1;
  return (plot.stakedPepper * BASE_DAILY_YIELD_RATE * multiplier * fertFactor) / 24;
}

let nextActivitySeq = 1;

function appendActivity(
  activities: EconomyActivity[],
  hour: number,
  type: EconomyActivity['type'],
  summary: string
): EconomyActivity[] {
  const entry: EconomyActivity = {
    id: `${type}-${hour.toFixed(2)}-${Date.now().toString(36)}-${nextActivitySeq++}`,
    hour: Math.floor(hour),
    type,
    summary,
  };
  return [entry, ...activities].slice(0, 14);
}

export function mintLandPlot(
  state: GameState,
  slotIndex: number,
  tierId: LandTierId,
  geo?: GeoCoord,
  pepperVariety: PepperVariety = DEFAULT_PEPPER,
  pricing = getLandPricing(),
): ActionResult {
  if (!Number.isSafeInteger(slotIndex) || slotIndex < 0 || slotIndex > state.plots.length) {
    return { ok: false, state, message: 'Geçersiz parsel konumu.' };
  }
  if (state.plots[slotIndex]) {
    return { ok: false, state, message: 'Bu parselde zaten bir Tarla NFT bulunuyor.' };
  }

  const tier = LAND_TIERS[tierId];
  const areaM2 = geo?.areaM2 ?? tier.areaM2;
  if (geo?.region && getFarmRegionArea(geo.region) !== areaM2) {
    return { ok: false, state, message: 'Bölge alanı doğrulanamadı.' };
  }
  if (getLandTierForArea(areaM2) !== tierId) {
    return { ok: false, state, message: 'Choose a valid area for this plot.' };
  }
  const priceUnits = getLandPriceUnits(areaM2, pricing, geo?.region?.id);
  if (!Number.isSafeInteger(priceUnits) || priceUnits <= 0) {
    return { ok: false, state, message: 'Land pricing is unavailable.' };
  }
  const priceChz = priceUnits / CHZ_UNITS_PER_TOKEN;
  if (state.chzBalance < priceChz) {
    return {
      ok: false,
      state,
      message: `Yetersiz CHZ bakiyesi. ${tier.name} için ${formatChz(priceChz, 'tr-TR')} CHZ gerekiyor.`,
    };
  }

  const isOccupied = (location: FarmLocation) => state.plots.some(plot => {
    if (!plot?.geo) return false;
    const other = plot.geo;
    if (location.region && !other.region) {
      return !!location.footprint && farmPolygonsOverlap(location.footprint, getFarmPolygon(other, getPlotAreaM2(plot)));
    }
    return getFarmPolygons(location, areaM2).some(boundary => getFarmPolygons(other, getPlotAreaM2(plot))
      .some(polygon => farmPolygonsOverlap(boundary, polygon)));
  });
  const location = geo ?? getDefaultPlotGeo(slotIndex, (_cellId, point) => isOccupied(point));
  const plotGeo = { ...location, cellId: snapToGeoCell(location.lat, location.lng).cellId, areaM2 };
  if (isOccupied(plotGeo)) {
    return { ok: false, state, message: 'This map parcel is unavailable. Choose another area.' };
  }

  const newPlot: FarmPlot = {
    slotIndex,
    tokenId: state.nextTokenId,
    tierId,
    level: 1,
    stakedPepper: 0,
    pendingPepper: 0,
    cooldownHoursRemaining: HARVEST_COOLDOWN_HOURS,
    fertilizerHoursRemaining: 0,
    totalHarvested: 0,
    mintedAtHour: state.gameHoursElapsed,
    pepperVariety: getPepperVariety(pepperVariety),
    geo: plotGeo,
  };

  const nextPlots = [...state.plots];
  nextPlots[slotIndex] = newPlot;

  const buybackShare = priceChz * TREASURY_SPLIT.buyback;
  const liquidityShare = priceChz * TREASURY_SPLIT.liquidity;
  const opsShare = priceChz * TREASURY_SPLIT.operations;
  // Split percentages can produce an extra decimal place even at the smallest price unit.
  const creditTreasury = (balance: number, amount: number) => Number((balance + amount).toFixed(CHZ_DECIMAL_PLACES + 1));

  const nextState: GameState = {
    ...state,
    chzBalance: Number((state.chzBalance - priceChz).toFixed(CHZ_DECIMAL_PLACES)),
    plots: nextPlots,
    nextTokenId: state.nextTokenId + 1,
    treasury: {
      ...state.treasury,
      totalRevenueChz: creditTreasury(state.treasury.totalRevenueChz, priceChz),
      buybackChz: creditTreasury(state.treasury.buybackChz, buybackShare),
      liquidityChz: creditTreasury(state.treasury.liquidityChz, liquidityShare),
      operationsChz: creditTreasury(state.treasury.operationsChz, opsShare),
    },
    activities: appendActivity(
      state.activities,
      state.gameHoursElapsed,
      'mint',
      `Parsel #${slotIndex + 1} (${tier.name} #${newPlot.tokenId}) ${formatChz(priceChz, 'tr-TR')} CHZ ile mint edildi.`
    ),
  };

  return {
    ok: true,
    state: nextState,
    message: `${PEPPERS[getPepperVariety(newPlot.pepperVariety)].name} planted in plot #${slotIndex + 1}.`,
  };
}

export function stakePepper(
  state: GameState,
  slotIndex: number,
  rawAmount: number
): ActionResult {
  const amount = Math.floor(rawAmount);
  if (getOwnedLandCount(state) === 0) {
    return {
      ok: false,
      state,
      message: 'Stake için cüzdanınızda en az 1 Tarla NFT olmalı.',
    };
  }
  const plot = state.plots[slotIndex];
  if (!plot) {
    return { ok: false, state, message: 'Önce bu parsele bir Tarla NFT mint etmelisiniz.' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, state, message: 'Geçerli bir PEPPER miktarı girin.' };
  }
  if (state.pepperBalance < amount) {
    return { ok: false, state, message: 'Cüzdanınızdaki PEPPER bakiyesi yetersiz.' };
  }

  const maxCap = getPlotCapacity(plot);
  const remainingCap = maxCap - plot.stakedPepper;
  if (amount > remainingCap) {
    return {
      ok: false,
      state,
      message: `Tarla kapasitesi aşıldı. En fazla ${remainingCap.toLocaleString('tr-TR')} PEPPER ekebilirsiniz.`,
    };
  }

  const nextPlots = [...state.plots];
  nextPlots[slotIndex] = {
    ...plot,
    stakedPepper: plot.stakedPepper + amount,
  };

  const nextState: GameState = {
    ...state,
    pepperBalance: state.pepperBalance - amount,
    totalStakedPepper: state.totalStakedPepper + amount,
    plots: nextPlots,
    activities: appendActivity(
      state.activities,
      state.gameHoursElapsed,
      'stake',
      `Parsel #${slotIndex + 1} üzerine ${amount.toLocaleString('tr-TR')} PEPPER stake edildi.`
    ),
  };

  return {
    ok: true,
    state: nextState,
    message: `${amount.toLocaleString('tr-TR')} PEPPER tarlaya ekildi.`,
    highlightAmount: amount,
  };
}

export function unstakePepper(
  state: GameState,
  slotIndex: number,
  rawAmount: number
): ActionResult {
  const amount = Math.floor(rawAmount);
  const plot = state.plots[slotIndex];
  if (!plot) {
    return { ok: false, state, message: 'Seçili parselde Tarla NFT yok.' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, state, message: 'Çekilecek geçerli bir miktar girin.' };
  }
  if (amount > plot.stakedPepper) {
    return { ok: false, state, message: 'Tarlada bu kadar stake edilmiş PEPPER yok.' };
  }

  const nextPlots = [...state.plots];
  nextPlots[slotIndex] = {
    ...plot,
    stakedPepper: plot.stakedPepper - amount,
  };

  const nextState: GameState = {
    ...state,
    pepperBalance: state.pepperBalance + amount,
    totalStakedPepper: Math.max(0, state.totalStakedPepper - amount),
    plots: nextPlots,
    activities: appendActivity(
      state.activities,
      state.gameHoursElapsed,
      'unstake',
      `Parsel #${slotIndex + 1} üzerinden ${amount.toLocaleString('tr-TR')} PEPPER çekildi.`
    ),
  };

  return {
    ok: true,
    state: nextState,
    message: `${amount.toLocaleString('tr-TR')} PEPPER cüzdana geri çekildi.`,
  };
}

export function applyFertilizer(state: GameState, slotIndex: number): ActionResult {
  const plot = state.plots[slotIndex];
  if (!plot) {
    return { ok: false, state, message: 'Önce bir Tarla NFT seçin.' };
  }
  if (plot.stakedPepper <= 0) {
    return { ok: false, state, message: 'Gübre uygulamak için tarlada stake edilmiş PEPPER olmalı.' };
  }
  if (plot.fertilizerHoursRemaining > 0) {
    return { ok: false, state, message: 'Bu tarlada 2x Gübre takviyesi zaten aktif.' };
  }
  if (state.pepperBalance < FERTILIZER_COST_PEPPER) {
    return {
      ok: false,
      state,
      message: `Gübre için ${FERTILIZER_COST_PEPPER.toLocaleString('tr-TR')} PEPPER gerekiyor.`,
    };
  }

  const nextPlots = [...state.plots];
  nextPlots[slotIndex] = {
    ...plot,
    fertilizerHoursRemaining: FERTILIZER_DURATION_HOURS,
  };

  const nextState: GameState = {
    ...state,
    pepperBalance: state.pepperBalance - FERTILIZER_COST_PEPPER,
    burnedPepper: state.burnedPepper + FERTILIZER_COST_PEPPER,
    plots: nextPlots,
    activities: appendActivity(
      state.activities,
      state.gameHoursElapsed,
      'fertilize',
      `Parsel #${slotIndex + 1} için 24sa 2x Gübre uygulandı (${FERTILIZER_COST_PEPPER.toLocaleString('tr-TR')} PEPPER yakıldı).`
    ),
  };

  return {
    ok: true,
    state: nextState,
    message: '2x Gübre uygulandı! 24 oyun-saati boyunca verim iki katına çıktı.',
  };
}

export function upgradePlot(state: GameState, slotIndex: number): ActionResult {
  const plot = state.plots[slotIndex];
  if (!plot) {
    return { ok: false, state, message: 'Yükseltilecek tarla bulunamadı.' };
  }
  if (plot.level >= MAX_PLOT_LEVEL) {
    return { ok: false, state, message: 'Bu tarla maksimum seviyeye (Lv.3) ulaştı.' };
  }
  const cost = UPGRADE_COST_BY_LEVEL[plot.level];
  if (state.pepperBalance < cost) {
    return {
      ok: false,
      state,
      message: `Seviye yükseltme için ${cost.toLocaleString('tr-TR')} PEPPER gerekiyor.`,
    };
  }

  const nextLevel = plot.level + 1;
  const nextPlots = [...state.plots];
  nextPlots[slotIndex] = {
    ...plot,
    level: nextLevel,
  };

  const nextState: GameState = {
    ...state,
    pepperBalance: state.pepperBalance - cost,
    burnedPepper: state.burnedPepper + cost,
    plots: nextPlots,
    activities: appendActivity(
      state.activities,
      state.gameHoursElapsed,
      'upgrade',
      `Parsel #${slotIndex + 1} Lv.${nextLevel} seviyesine yükseltildi (${cost.toLocaleString('tr-TR')} PEPPER yakıldı).`
    ),
  };

  return {
    ok: true,
    state: nextState,
    message: `Tarla Lv.${nextLevel} oldu! Kapasite +%25 ve çarpan +0.15x arttı.`,
  };
}

export function advanceSimulation(state: GameState, deltaGameHours: number): GameState {
  if (deltaGameHours <= 0) return state;

  let remainingPool = state.rewardPoolPepper;

  const nextPlots = state.plots.map((plot) => {
    if (!plot) return null;

    let accrued = 0;
    if (plot.stakedPepper > 0 && remainingPool > 0) {
      const multiplier = getPlotMultiplier(plot);
      const baseHourly = (plot.stakedPepper * BASE_DAILY_YIELD_RATE * multiplier) / 24;

      const fertHours = Math.min(deltaGameHours, plot.fertilizerHoursRemaining);
      const normalHours = Math.max(0, deltaGameHours - fertHours);

      const rawAccrued =
        baseHourly * fertHours * FERTILIZER_SPEED_MULTIPLIER + baseHourly * normalHours;

      accrued = Math.min(rawAccrued, remainingPool);
      remainingPool = Math.max(0, remainingPool - accrued);
    }

    return {
      ...plot,
      pendingPepper: plot.pendingPepper + accrued,
      cooldownHoursRemaining: Math.max(0, plot.cooldownHoursRemaining - deltaGameHours),
      fertilizerHoursRemaining: Math.max(0, plot.fertilizerHoursRemaining - deltaGameHours),
    };
  });

  return {
    ...state,
    gameHoursElapsed: state.gameHoursElapsed + deltaGameHours,
    plots: nextPlots,
  };
}

export function harvestPlot(state: GameState, slotIndex: number): ActionResult {
  const plot = state.plots[slotIndex];
  if (!plot) {
    return { ok: false, state, message: 'Hasat edilecek tarla seçilmedi.' };
  }
  if (getCropStage(plot).level !== 11) {
    return {
      ok: false,
      state,
      message: `Harvest available in ${Math.ceil(plot.cooldownHoursRemaining)} game hours.`,
    };
  }
  const grossReward = Math.floor(plot.pendingPepper);
  const availableGross = Math.max(0, Math.min(grossReward, Math.floor(state.rewardPoolPepper)));
  const variety = getPepperVariety(plot.pepperVariety);
  const pepperName = PEPPERS[variety].name;
  const taxToPool = Math.floor(availableGross * HARVEST_TAX_RATE);
  const netToWallet = availableGross - taxToPool;

  const nextPlots = [...state.plots];
  nextPlots[slotIndex] = {
    ...plot,
    pendingPepper: Math.max(0, plot.pendingPepper - availableGross),
    cooldownHoursRemaining: HARVEST_COOLDOWN_HOURS,
    totalHarvested: plot.totalHarvested + netToWallet,
    harvestCount: (plot.harvestCount ?? 0) + 1,
  };

  const nextState: GameState = {
    ...state,
    pepperBalance: state.pepperBalance + netToWallet,
    rewardPoolPepper: Math.max(0, state.rewardPoolPepper - availableGross + taxToPool),
    pepperInventory: { ...state.pepperInventory, [variety]: (state.pepperInventory?.[variety] ?? 0) + 1 },
    plots: nextPlots,
    activities: appendActivity(
      state.activities,
      state.gameHoursElapsed,
      'harvest',
      `Plot #${slotIndex + 1}: 1 ${pepperName} added to inventory and ${netToWallet.toLocaleString('en-US')} PEPPER paid.`
    ),
  };

  return {
    ok: true,
    state: nextState,
    message: `1 ${pepperName} added to inventory.${netToWallet ? ` +${netToWallet.toLocaleString('en-US')} PEPPER.` : ''}`,
    highlightAmount: netToWallet,
  };
}

export function executeTreasuryBuyback(state: GameState): ActionResult {
  const buybackChz = state.treasury.buybackChz;
  if (buybackChz <= 0) {
    return { ok: false, state, message: 'Buyback havuzunda henüz CHZ birikmedi.' };
  }

  const pepperBought = Math.floor(buybackChz * PEPPER_PER_CHZ_DEX_RATE);
  if (pepperBought < 1) {
    return { ok: false, state, message: 'Biriken CHZ henüz 1 PEPPER geri alımı için yeterli değil.' };
  }

  const nextState: GameState = {
    ...state,
    rewardPoolPepper: state.rewardPoolPepper + pepperBought,
    treasury: {
      ...state.treasury,
      buybackChz: 0,
      totalBuybacksExecuted: state.treasury.totalBuybacksExecuted + 1,
      totalPepperBoughtBack: state.treasury.totalPepperBoughtBack + pepperBought,
    },
    activities: appendActivity(
      state.activities,
      state.gameHoursElapsed,
      'buyback',
      `DEX Buyback: ${formatChz(buybackChz, 'tr-TR')} CHZ ile ${pepperBought.toLocaleString('tr-TR')} PEPPER alınıp havuza eklendi.`
    ),
  };

  return {
    ok: true,
    state: nextState,
    message: `Kayen DEX Buyback tamamlandı: +${pepperBought.toLocaleString('tr-TR')} PEPPER ödül havuzuna aktarıldı!`,
    highlightAmount: pepperBought,
  };
}

export function claimTestnetFaucet(state: GameState): ActionResult {
  const nextState: GameState = {
    ...state,
    chzBalance: state.chzBalance + 500,
    pepperBalance: state.pepperBalance + 1_000_000,
    activities: appendActivity(
      state.activities,
      state.gameHoursElapsed,
      'faucet',
      'Testnet Musluk: +500 CHZ ve +1.000.000 PEPPER cüzdana eklendi.'
    ),
  };
  return {
    ok: true,
    state: nextState,
    message: 'Spicy Faucet: +500 CHZ ve +1.000.000 PEPPER eklendi.',
  };
}

export function formatNumberTR(value: number): string {
  return Math.floor(value).toLocaleString('tr-TR');
}

export function formatCompactPEPPER(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2).replace('.', ',')}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace('.', ',')}K`;
  }
  return Math.floor(value).toLocaleString('tr-TR');
}
