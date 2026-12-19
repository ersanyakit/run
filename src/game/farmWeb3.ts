import {
  BrowserProvider, Contract, decodeBytes32String, encodeBytes32String, formatEther, getBytes, JsonRpcProvider, ZeroAddress, ZeroHash,
  type ContractTransactionResponse, type Eip1193Provider,
} from 'ethers';
import type { FarmPolygon } from './farmFootprint';
import { LOCAL_FARMS, type AtlasEntry, type CatalogRegion, type RegionPayload } from './regionCatalog';
export type { AtlasEntry } from './regionCatalog';
import { regionPriceWei } from './landPricing';
import { DEFAULT_PEPPER, PepperVariety } from './peppers';
import { VILLAGE_KIND, type HarvestPick, type VillageBuilding, type VillageOrder, type VillageStarterPlan, type VillageState } from './village';

const FARM_ABI = [
  'function farmConfig() view returns (bool paused, uint64 growthTime, uint256 harvestAmount)',
  'function farmEconomy(address) view returns (uint256 limitPerVariety,uint64[12] issued,uint64[12] returned,uint256 harvests,uint256 deliveries)',
  'function projectSupport(address,address) view returns (uint256 total,uint256 personal)',
  'function supplyProject(address,uint8,uint32)',
  'error InvalidDelivery()',
  'function harvestCollection(address) view returns (uint16)',
  'function collectVillageCrops(bytes32,(uint16 cell,uint64 readyAt,uint8 variety)[],bool)',
  'error InvalidHarvestOrder()',
  'function atlasRegionCount() view returns (uint256)',
  'function getAtlasPage(uint256,uint256) view returns ((bytes32 id, bytes32 parentId, string name, int32[6] coordinates)[])',
  'function getRegionGeometry(bytes32) view returns (bytes)',
  'function getCropTokens() view returns (address[12])',
  'function getRegions(bytes32[]) view returns ((uint64 areaM2, uint256 price, address owner, (address farmer, uint64 harvestCount, (uint64 plantedAt, uint64 readyAt, uint8 varietyId) crop) plot)[])',
  'function catalogRoot() view returns (bytes32)',
  'function buyRegions((bytes32 id,bytes32 parentId,string name,int32[6] coordinates,uint64 areaM2,bytes geometry,bytes32[] proof,uint8 variety)[]) payable',
  'function buyRegionAndBuild((bytes32 id,bytes32 parentId,string name,int32[6] coordinates,uint64 areaM2,bytes geometry,bytes32[] proof,uint8 variety), (int32 lngE6,int32 latE6,uint8 kind,uint16 cell,bool sow,int32 arenaLngE6,int32 arenaLatE6,uint16 team)) payable',
  'function establishAndBuild(bytes32,(int32 lngE6,int32 latE6,uint8 kind,uint16 cell,bool sow,int32 arenaLngE6,int32 arenaLatE6,uint16 team),uint8)',
  'function getPurchasedRegions(address) view returns (bytes32[])',
  'function getVillage(bytes32) view returns (bool established, int32 lngE6, int32 latE6, (uint16 from,uint16 via,uint16 to,uint64 startedAt,uint64 arrivesAt)[2] workers, (uint16 cell,uint8 kind,(uint64 plantedAt,uint64 readyAt,uint8 varietyId) crop,uint32 harvests)[] buildings)',
  'function getVillageOrders(bytes32) view returns (bytes[2] paths, uint64[] construction, uint16[] stadiumTeams)',
  'function getVillageArenas(bytes32) view returns ((int32 lngE6,int32 latE6,uint16 team)[] arenas)',
  'function establishVillage(bytes32,int32,int32)',
  'function moveVillageWorker(bytes32,uint8,uint16)',
  'function buildVillage(bytes32,uint8,uint16,uint8)',
  'function buildAndSowVillageField(bytes32,uint8,uint16,uint8)',
  'function facetAddress(bytes4) view returns (address)',
  'function buildVillageArena(bytes32,uint8,int32,int32,uint16)',
  'function expandVillageStadium(bytes32,uint8,uint16,int32,int32)',
  'function removeVillageArena(bytes32,int32,int32)',
  'function removeVillageStructure(bytes32,uint16)',
  'function sowVillageField(bytes32,uint8,uint16,uint8)',
  'function harvestVillageField(bytes32,uint8,uint16)',
  'error NotVillageOwner()',
  'error VillageNotEstablished()',
  'error VillageAlreadyEstablished()',
  'error InvalidVillageSite()',
  'error InvalidVillageCell()',
  'error InvalidVillageWorker()',
  'error VillageWorkerMoving(uint64 arrivesAt)',
  'error VillageCellOccupied()',
  'error VillageRouteBlocked()',
  'error InvalidVillageBuilding()',
  'error InvalidStadiumTeam()',
  'error InvalidArenaSite()',
  'error VillageBuildingLimit()',
  'error VillageConstructionInProgress(uint64 readyAt)',
  'error VillageProtectedBuilding()',
  'error VillageFieldAlreadyPlanted()',
  'error VillageFieldEmpty()',
  'error VillageFieldNotReady(uint64 readyAt)',
  'error BatchTooLarge()', 
  'function harvest(bytes32)',
  'function plant(bytes32, uint8)',
  'error IncorrectPayment(uint256 expected, uint256 received)',
  'error RegionAlreadyOwned(bytes32 regionId)',
  'error RegionOverlapsSoldLand(bytes32 regionId)',
  'error RegionNotForSale(bytes32 regionId)',
  'error FarmingPaused()',
  'error CropNotReady(uint64 readyAt)',
  'error NoCropPlanted()',
  'error PlotAlreadyPlanted()',
  'error NotPlotFarmer()',
];

const LEGACY_VILLAGE_ORDERS = [
  'function getVillageOrders(bytes32) view returns (bytes[2] paths, uint64[] construction)',
];
const VARIETIES = Object.values(PepperVariety);

export type FarmWallet = Eip1193Provider & {
  on?: (event: string, handler: () => void) => void;
  removeListener?: (event: string, handler: () => void) => void;
};

export interface FarmDeployment {
  chainId: number;
  rpcUrl: string;
  diamond: string;
}

export interface ChainRegion {
  id: string;
  parentId: string | null;
  areaM2: number;
  price: bigint;
  owner: string | null;
  overlapsSoldLand: boolean;
  harvestCount: number;
  readyAt: number;
  variety: PepperVariety;
}

export interface FarmProvince extends AtlasEntry {
  polygons: FarmPolygon[];
}

export interface FarmSnapshot {
  regions: ChainRegion[];
  account: string | null;
  balance: bigint;
  inventory: Partial<Record<PepperVariety, number>>;
  timestamp: number;
  blockNumber: number;
  growthTime: number;
  harvestAmount: bigint;
  collection?: number;
  economy?: {
    limit: number;
    issued: number[];
    returned: number[];
    harvests: bigint;
    deliveries: bigint;
  };
  canPlant: boolean;
  paused: boolean;
}

interface RegionContractResult {
  areaM2: bigint;
  price: bigint;
  owner: string;
  plot: { harvestCount: bigint; crop: { readyAt: bigint; varietyId: bigint } };
}

interface VillageContractResult {
  established: boolean;
  lngE6: bigint;
  latE6: bigint;
  workers: { from: bigint; via: bigint; to: bigint; startedAt: bigint; arrivesAt: bigint }[];
  buildings: { cell: bigint; kind: bigint; crop: { plantedAt: bigint; readyAt: bigint; varietyId: bigint }; harvests: bigint }[];
}

type RegionSummary = Omit<CatalogRegion, 'polygons'>;
type CatalogOffer = Omit<RegionPayload, 'geometry'> & { geometry: string };

async function readCatalogApi<T>(suffix = ''): Promise<T> {
  const base = import.meta.env.VITE_FARM_CATALOG_URL ?? `${import.meta.env.BASE_URL}api/farm/catalog`;
  const response = await fetch(base + suffix, { cache: 'no-store', signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error('Bölge kataloğu okunamadı.');
  return response.json();
}

async function decodeBoundary(value: string): Promise<FarmPolygon[]> {
  const bytes = Uint8Array.from(getBytes(value));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

const PAGE_SIZE = 50;
let farmPromise: Promise<FarmClient> | undefined;

export function openFarm() {
  farmPromise ??= discoverFarm().catch(error => {
    farmPromise = undefined;
    throw error;
  });
  return farmPromise;
}

async function discoverFarm() {
  const rpcUrl = import.meta.env.VITE_FARM_RPC_URL ?? 'http://127.0.0.1:8545';
  const chainId = Number(import.meta.env.VITE_FARM_CHAIN_ID ?? 31337);
  if (chainId !== 31337 && (!import.meta.env.VITE_FARM_DIAMOND || !import.meta.env.VITE_FARM_RPC_URL)) {
    throw new Error('Bu ağ için RPC ve Diamond adresleri gerekli.');
  }
  const provider = new JsonRpcProvider(rpcUrl);
  try {
    if ((await provider.getNetwork()).chainId !== BigInt(chainId)) {
      throw new Error('Çiftlik RPC ağ kimliği eşleşmiyor.');
    }
    const genesis = await provider.getBlock(0);
    if (!genesis?.hash) throw new Error('Çiftlik zinciri okunamadı.');
    const candidates = import.meta.env.VITE_FARM_DIAMOND ? [import.meta.env.VITE_FARM_DIAMOND] : LOCAL_FARMS;
    for (const address of candidates) {
      if (await provider.getCode(address) === '0x') continue;
      const diamond = new Contract(address, FARM_ABI, provider);
      try {
        const [tokens, root] = await Promise.all([diamond.getCropTokens(), diamond.catalogRoot()]);
        if (root === ZeroHash) continue;
        const client = new FarmClient({ chainId, rpcUrl, diamond: address }, provider, genesis.hash, Array.from(tokens));
        await client.syncAtlas();
        void client.loadSaleCatalog().catch(() => {});
        return client;
      } catch {
        // Candidates without an atlas facet are older deployments.
      }
    }
    throw new Error('Bu ağda zincir üstü harita dağıtımı bulunamadı.');
  } catch (error) {
    provider.destroy();
    throw error;
  }
}

export class FarmClient {
  readonly provinces = new Map<string, FarmProvince>();
  readonly catalog = new Map<string, AtlasEntry>();
  readonly regionIds: string[] = [];
  private readonly diamond: Contract;
  private readonly pendingGeometry = new Map<string, Promise<FarmProvince | undefined>>();
  private atlasRequest: Promise<void> | undefined;
  private readonly soldRegions = new Set<string>();
  private saleCatalog?: Promise<{ root: string; entries: RegionSummary[] }>;
  private presale = new Map<string, RegionSummary>();
  private readonly offers = new Map<string, Promise<CatalogOffer>>();

  constructor(
    readonly deployment: FarmDeployment,
    readonly provider: JsonRpcProvider,
    private readonly genesisHash: string,
    private readonly cropTokens: string[],
  ) {
    this.diamond = new Contract(deployment.diamond, FARM_ABI, provider);
  }

  loadSaleCatalog() {
    this.saleCatalog ??= readCatalogApi<{ root: string; entries: RegionSummary[] }>().then(({ root, entries }) => {
      this.presale = new Map(entries.map(entry => [entry.id, entry]));
      for (const entry of entries) {
        if (this.catalog.has(entry.id)) continue;
        this.catalog.set(entry.id, entry);
        this.regionIds.push(entry.id);
      }
      return { root, entries };
    }).catch(error => {
      this.saleCatalog = undefined;
      throw error;
    });
    return this.saleCatalog;
  }

  syncAtlas(): Promise<void> {
    this.atlasRequest ??= this.loadAtlas().finally(() => { this.atlasRequest = undefined; });
    return this.atlasRequest;
  }

  private async loadAtlas() {
    const count = Number(await this.diamond.atlasRegionCount());
    while (this.soldRegions.size < count) {
      const entries = await this.diamond.getAtlasPage(this.soldRegions.size, PAGE_SIZE);
      if (!entries.length) break;
      for (const entry of entries) {
        const id = decodeBytes32String(entry.id);
        const [lng, lat, west, south, east, north] = Array.from(entry.coordinates, coordinate => Number(coordinate) / 1e6);
        if (!this.catalog.has(id)) this.regionIds.push(id);
        this.soldRegions.add(id);
        this.catalog.set(id, {
          id, parentId: entry.parentId === ZeroHash ? null : decodeBytes32String(entry.parentId),
          name: entry.name, center: [lng, lat], bounds: [[south, west], [north, east]],
        });
      }
    }
  }

  private loadOffer(id: string) {
    let offer = this.offers.get(id);
    if (!offer) {
      offer = readCatalogApi<CatalogOffer>('/' + encodeURIComponent(id)).catch(error => {
        this.offers.delete(id);
        throw error;
      });
      this.offers.set(id, offer);
    }
    return offer;
  }

  async loadProvince(id: string): Promise<FarmProvince | undefined> {
    if (!this.soldRegions.has(id)) {
      await this.loadSaleCatalog();
      const entry = this.presale.get(id);
      if (!entry) return;
      const offer = await this.loadOffer(id);
      return { ...entry, polygons: await decodeBoundary(offer.geometry) };
    }
    const existing = this.provinces.get(id);
    if (existing) return existing;
    const entry = this.catalog.get(id);
    if (!entry) return;
    let pending = this.pendingGeometry.get(id);
    if (!pending) {
      pending = this.diamond.getRegionGeometry(encodeBytes32String(id)).then(async (value: string) => {
        const province = { ...entry, polygons: await decodeBoundary(value) };
        this.provinces.set(id, province);
        return province;
      }).finally(() => this.pendingGeometry.delete(id));
      this.pendingGeometry.set(id, pending);
    }
    return pending;
  }

  async verifyDeployment(provider: BrowserProvider | JsonRpcProvider) {
    const { chainId } = await provider.getNetwork();
    if (chainId !== BigInt(this.deployment.chainId)) throw new Error('Cüzdanı çiftlik ağına bağlayın.');
    const [genesis, code] = await Promise.all([provider.getBlock(0), provider.getCode(this.deployment.diamond)]);
    if (genesis?.hash !== this.genesisHash || code === '0x') {
      throw new Error('Cüzdan çiftliğin bağlı olduğu zinciri kullanmıyor.');
    }
  }

  async read(account: string | null): Promise<FarmSnapshot> {
    await this.syncAtlas();
    const regionIds = this.regionIds.slice();
    const sold = Array.from(this.soldRegions);
    const block = await this.provider.send('eth_getBlockByNumber', ['latest', false]);
    if (!block) throw new Error('Zincir okunamadı.');
    const blockTag = Number(block.number);
    // Hardhat mines only on transactions. Its pending timestamp advances while
    // idle. Public chains always use the actual block that supplied the state.
    const pending = this.deployment.chainId === 31337
      ? await this.provider.send('eth_getBlockByNumber', ['pending', false]) : undefined;
    const timestamp = Number(pending?.timestamp ?? block.timestamp);
    const overrides = { blockTag };
    const [config, pages, balance, tokens, collection, economy] = await Promise.all([
      this.diamond.farmConfig(overrides),
      Promise.all(Array.from({ length: Math.ceil(sold.length / PAGE_SIZE) }, (_, page) =>
        this.diamond.getRegions(sold.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(encodeBytes32String), overrides))),
      account ? this.provider.getBalance(account, blockTag) : 0n,
      account ? Promise.all(this.cropTokens.map(token =>
        new Contract(token, ['function balanceOf(address) view returns (uint256)'], this.provider)
          .balanceOf(account, overrides) as Promise<bigint>)) : [],
      account ? this.diamond.harvestCollection(account, overrides).catch((error: { code?: string }) => {
        if (error.code !== 'CALL_EXCEPTION' && error.code !== 'BAD_DATA') throw error;
        return undefined;
      }) : undefined,
      account ? this.diamond.farmEconomy(account, overrides).catch((error: { code?: string }) => {
        if (error.code !== 'CALL_EXCEPTION' && error.code !== 'BAD_DATA') throw error;
        return undefined;
      }) : undefined,
    ]);

    const rows = pages.flatMap(page => Array.from(page) as RegionContractResult[]);
    const owned = new Map<string, RegionContractResult>();
    sold.forEach((id, index) => {
      const row = rows[index];
      if (row?.owner && row.owner !== ZeroAddress) owned.set(id, row);
    });
    const occupiedParents = new Set(Array.from(owned.keys(), id => this.catalog.get(id)?.parentId));
    for (let i = 0; i < sold.length; i += 8) {
      await Promise.all(sold.slice(i, i + 8).map(id => this.loadProvince(id)));
    }
    return {
      account,
      balance,
      timestamp,
      blockNumber: blockTag,
      paused: config.paused,
      growthTime: Number(config.growthTime), harvestAmount: config.harvestAmount,
      economy: economy && {
        limit: Number(economy.limitPerVariety), issued: Array.from(economy.issued, Number),
        returned: Array.from(economy.returned, Number), harvests: economy.harvests, deliveries: economy.deliveries,
      },
      collection: collection === undefined ? undefined : Number(collection),
      canPlant: !config.paused,
      inventory: Object.fromEntries(tokens.map((value, index) => [VARIETIES[index], Number(formatEther(value))])),
      regions: regionIds.map(id => {
        const row = owned.get(id);
        const parentId = this.catalog.get(id)?.parentId ?? null;
        const areaM2 = Number(row?.areaM2 ?? this.presale.get(id)?.areaM2 ?? 0);
        const price = row?.price ?? regionPriceWei(BigInt(areaM2));
        return {
          id, parentId, areaM2, price,
          owner: row ? row.owner : null,
          overlapsSoldLand: occupiedParents.has(id) || (parentId !== null && owned.has(parentId)),
          harvestCount: Number(row?.plot.harvestCount ?? 0),
          readyAt: Number(row?.plot.crop.readyAt ?? 0),
          variety: VARIETIES[Number(row?.plot.crop.varietyId ?? 0)],
        };
      }),
    };
  }

  async buy(wallet: FarmWallet, account: string, regions: ChainRegion[], seeds: PepperVariety[]) {
    const value = regions.reduce((sum, region) => sum + region.price, 0n);
    const purchases = await this.loadPurchases(regions, seeds);
    if (purchases.reduce((size, purchase) => size + getBytes(purchase.geometry).length, 0) > 95_000) {
      throw new Error('Bu seçim tek işlem için çok büyük. Bölge sayısını azaltın.');
    }
    const diamond = await this.signerContract(wallet, account);
    await this.confirm(diamond.buyRegions(purchases, { value }));
  }

  async starterFee(account: string, region: ChainRegion, plan: VillageStarterPlan, variety?: PepperVariety, team = 0) {
    const [purchase] = await this.loadPurchases([region], [variety ?? DEFAULT_PEPPER]);
    const [gas, price] = await Promise.all([
      this.diamond.buyRegionAndBuild.estimateGas(purchase, this.starterPlanData(plan, variety, team),
        { from: account, value: region.price }),
      this.provider.send('eth_gasPrice', []),
    ]);
    return BigInt(gas) * BigInt(price);
  }

  async buyAndBuild(wallet: FarmWallet, account: string, region: ChainRegion,
    plan: VillageStarterPlan, variety?: PepperVariety, team = 0) {
    const [purchase] = await this.loadPurchases([region], [variety ?? DEFAULT_PEPPER]);
    const diamond = await this.signerContract(wallet, account);
    await this.confirm(diamond.buyRegionAndBuild(purchase, this.starterPlanData(plan, variety, team), { value: region.price }));
  }

  async establishAndBuild(wallet: FarmWallet, account: string, regionId: string,
    plan: VillageStarterPlan, variety?: PepperVariety, team = 0) {
    const diamond = await this.signerContract(wallet, account);
    await this.confirm(diamond.establishAndBuild(encodeBytes32String(regionId),
      this.starterPlanData(plan, variety, team), VARIETIES.indexOf(variety ?? DEFAULT_PEPPER)));
  }

  private starterPlanData(plan: VillageStarterPlan, variety?: PepperVariety, team = 0) {
    return {
      lngE6: Math.round(plan.site.lng * 1e6),
      latE6: Math.round(plan.site.lat * 1e6),
      kind: plan.kind === 'home' ? plan.residence ?? VILLAGE_KIND.home : VILLAGE_KIND[plan.kind],
      cell: plan.cell,
      sow: variety !== undefined,
      arenaLngE6: Math.round((plan.arena?.lng ?? 0) * 1e6),
      arenaLatE6: Math.round((plan.arena?.lat ?? 0) * 1e6),
      team,
    };
  }

  private async loadPurchases(regions: ChainRegion[], seeds: PepperVariety[]) {
    const { root } = await this.loadSaleCatalog();
    if (await this.diamond.catalogRoot() !== root) throw new Error('Satış kataloğu zincirdeki doğrulama köküyle eşleşmiyor.');
    return Promise.all(regions.map(async (region, index) => ({
      ...await this.loadOffer(region.id), variety: VARIETIES.indexOf(seeds[index]),
    })));
  }

  async cultivate(wallet: FarmWallet, account: string, region: ChainRegion, seed: PepperVariety) {
    const diamond = await this.signerContract(wallet, account);
    const id = encodeBytes32String(region.id);
    await this.confirm(region.readyAt
      ? diamond.harvest(id)
      : diamond.plant(id, VARIETIES.indexOf(seed)));
  }

  async readArenas(regionId: string, blockTag: number) {
    const rows: { lngE6: bigint; latE6: bigint; team: bigint }[] =
      await this.diamond.getVillageArenas(encodeBytes32String(regionId), { blockTag });
    return rows.map(row => ({ lng: Number(row.lngE6) / 1e6, lat: Number(row.latE6) / 1e6, team: Number(row.team) }));
  }

  async readVillage(regionId: string): Promise<VillageState> {
    const id = encodeBytes32String(regionId);
    const blockTag = Number(await this.provider.send('eth_blockNumber', []));
    const ordersAtBlock = this.diamond.getVillageOrders(id, { blockTag }).catch((error: { code?: string }) => {
      if (error.code !== 'BAD_DATA') throw error;
      const legacy = new Contract(this.deployment.diamond, LEGACY_VILLAGE_ORDERS, this.provider);
      return legacy.getVillageOrders(id, { blockTag });
    });
    const arenasAtBlock = this.diamond.getVillageArenas(id, { blockTag }).catch((error: { code?: string }) => {
      if (error.code === 'BAD_DATA' || error.code === 'CALL_EXCEPTION') return undefined;
      throw error;
    });
    const fieldSelector = this.diamond.interface.getFunction('buildAndSowVillageField')!.selector;
    const collectSelector = this.diamond.interface.getFunction('collectVillageCrops')!.selector;
    const [row, orders, arenas, fieldFacet, collectFacet]: [
      VillageContractResult,
      { paths: string[]; construction: bigint[]; stadiumTeams?: bigint[] },
      { lngE6: bigint; latE6: bigint; team: bigint }[] | undefined,
      string, string,
    ] = await Promise.all([
      this.diamond.getVillage(id, { blockTag }), ordersAtBlock, arenasAtBlock, this.diamond.facetAddress(fieldSelector, { blockTag }),
      this.diamond.facetAddress(collectSelector, { blockTag }),
    ]);
    return {
      established: row.established,
      supportsStadiums: !!arenas,
      supportsCollection: collectFacet !== ZeroAddress,
      supportsSeededFields: fieldFacet !== ZeroAddress,
      arenas: arenas?.map(arena => ({ lng: Number(arena.lngE6) / 1e6, lat: Number(arena.latE6) / 1e6, team: Number(arena.team) })),
      site: { lng: Number(row.lngE6) / 1e6, lat: Number(row.latE6) / 1e6 },
      workers: Array.from(row.workers, (unit, index) => ({
        from: Number(unit.from), via: Number(unit.via), to: Number(unit.to),
        startedAt: Number(unit.startedAt), arrivesAt: Number(unit.arrivesAt),
        path: Array.from(getBytes(orders.paths[index])),
      })),
      buildings: Array.from(row.buildings, (building, index) => ({
        cell: Number(building.cell), kind: Number(building.kind) as VillageBuilding['kind'],
        constructionReadyAt: Number(orders.construction[index]), plantedAt: Number(building.crop.plantedAt),
        variety: VARIETIES[Number(building.crop.varietyId)], readyAt: Number(building.crop.readyAt),
        harvests: Number(building.harvests),
        stadiumTeam: Number(orders.stadiumTeams?.[index]) || undefined,
      })),
    };
  }

  private pickingData(picks: HarvestPick[]) {
    return picks.map(({ cell, readyAt, variety }) => ({ cell, readyAt, variety: VARIETIES.indexOf(variety) }));
  }

  async collectionFee(account: string, regionId: string, picks: HarvestPick[], replant: boolean) {
    const [gas, gasPrice] = await Promise.all([
      this.diamond.collectVillageCrops.estimateGas(encodeBytes32String(regionId), this.pickingData(picks), replant, { from: account }),
      this.provider.send('eth_gasPrice', []),
    ]);
    return BigInt(gas) * BigInt(gasPrice);
  }

  async orderVillage(wallet: FarmWallet, account: string, regionId: string, order: VillageOrder) {
    const diamond = await this.signerContract(wallet, account);
    const id = encodeBytes32String(regionId);
    switch (order.mode) {
      case 'collect':
        return this.confirm(diamond.collectVillageCrops(id, this.pickingData(order.picks), order.replant));
      case 'establish':
        return this.confirm(diamond.establishVillage(id, Math.round(order.site.lng * 1e6), Math.round(order.site.lat * 1e6)));
      case 'move':
        return this.confirm(diamond.moveVillageWorker(id, order.worker, order.cell));
      case 'remove':
        return this.confirm(diamond.removeVillageStructure(id, order.cell));
      case 'removeArena':
        return this.confirm(diamond.removeVillageArena(id, Math.round(order.site.lng * 1e6), Math.round(order.site.lat * 1e6)));
      case 'field':
        return this.confirm(order.variety
          ? diamond.buildAndSowVillageField(id, order.worker, order.cell, VARIETIES.indexOf(order.variety))
          : diamond.buildVillage(id, order.worker, order.cell, VILLAGE_KIND.field));
      case 'home':
        return this.confirm(diamond.buildVillage(id, order.worker, order.cell, order.residence));
      case 'stadium': {
        const lng = Math.round(order.site.lng * 1e6);
        const lat = Math.round(order.site.lat * 1e6);
        return this.confirm(order.expandCell === undefined
          ? diamond.buildVillageArena(id, order.worker, lng, lat, order.team)
          : diamond.expandVillageStadium(id, order.worker, order.expandCell, lng, lat));
      }
      case 'sow':
        return this.confirm(diamond.sowVillageField(id, order.worker, order.cell, VARIETIES.indexOf(order.variety)));
      case 'harvest':
        return this.confirm(diamond.harvestVillageField(id, order.worker, order.cell));
    }
  }

  async supplyInfo(account: string, project: string, variety: PepperVariety) {
    const token = new Contract(this.cropTokens[VARIETIES.indexOf(variety)],
      ['function allowance(address,address) view returns (uint256)'], this.provider);
    const [allowance, [total, personal]] = await Promise.all([
      token.allowance(account, this.deployment.diamond), this.diamond.projectSupport(project, account),
    ]);
    return { approved: allowance >= 10n ** 18n, total: BigInt(total), personal: BigInt(personal) };
  }

  async supply(wallet: FarmWallet, account: string, project: string, variety: PepperVariety, approve: boolean) {
    const diamond = await this.signerContract(wallet, account);
    const index = VARIETIES.indexOf(variety);
    if (approve) {
      const token = new Contract(this.cropTokens[index], ['function approve(address,uint256) returns (bool)'], diamond.runner);
      return this.confirm(token.approve(this.deployment.diamond, 10n ** 18n));
    }
    await this.confirm(diamond.supplyProject(project, index, 1));
  }

  private async signerContract(wallet: FarmWallet, account: string) {
    const provider = new BrowserProvider(wallet);
    await this.verifyDeployment(provider);
    const signer = await provider.getSigner(account);
    return new Contract(this.deployment.diamond, FARM_ABI, signer);
  }

  private async confirm(pending: Promise<ContractTransactionResponse>) {
    const tx = await pending;
    const receipt = await tx.wait(1, 120_000);
    if (!receipt || receipt.status !== 1) throw new Error('Zincir işlemi onaylanmadı.');
  }
}

export function farmError(error: unknown): string {
  if (typeof error !== 'object' || error === null) return 'Zincir işlemi tamamlanamadı.';
  const detail = error as { code?: string | number; revert?: { name: string }; shortMessage?: string; message?: string };
  if (detail.code === 'ACTION_REJECTED' || Number(detail.code) === 4001) return 'Cüzdan işlemi iptal edildi.';
  if (detail.revert?.name === 'RegionOverlapsSoldLand') return 'Ülke veya içindeki bir bölge zaten satılmış.';
  if (detail.revert?.name === 'RegionAlreadyOwned') return 'Bu bölge başka bir cüzdan tarafından satın alındı.';
  if (detail.revert?.name === 'CropNotReady') return 'Ürün hasat için henüz hazır değil.';
  const villageErrors: Record<string, string> = {
    InvalidHarvestOrder: 'Tarla değişti. Güncel hasadı kontrol et.',
    NotVillageOwner: 'Köyü yalnızca bölgenin sahibi yönetebilir.',
    VillageNotEstablished: 'Önce köyü kur.',
    VillageAlreadyEstablished: 'Bu bölgede zaten bir köy var.',
    InvalidVillageSite: 'Köyün konumu bölgenin sınırları içinde olmalı.',
    VillageWorkerMoving: 'Köylünün varmasını bekle.',
    VillageCellOccupied: 'Bu kare dolu.',
    InvalidVillageCell: 'Yapının tamamı köy ızgarasının içinde olmalı.',
    InvalidStadiumTeam: 'Stadyum için listeden bir takım seç.',
    InvalidArenaSite: 'Stadyumun tamamı, köyün ve diğer stadyumların dışında, satın aldığın bölgeye sığmalı.',
    VillageRouteBlocked: 'Köylünün bu hedefe ulaşabileceği açık bir yol yok.',
    VillageBuildingLimit: 'Bu köyün yapı veya tarla sınırına ulaşıldı.',
    VillageConstructionInProgress: 'Tarla henüz inşa ediliyor.',
    VillageProtectedBuilding: 'Köy merkezi kaldırılamaz.',
    VillageFieldAlreadyPlanted: 'Bu tarlada zaten biber yetişiyor.',
    VillageFieldEmpty: 'Bu tarla henüz ekilmedi.',
    VillageFieldNotReady: 'Bu tarla hasada hazır değil.',
  };
  if (detail.revert && villageErrors[detail.revert.name]) return villageErrors[detail.revert.name];
  if (detail.code === 'INSUFFICIENT_FUNDS') return 'İşlem ve ağ ücreti için yeterli CHZ yok.';
  return detail.shortMessage ?? detail.message ?? 'Zincir işlemi tamamlanamadı.';
}
