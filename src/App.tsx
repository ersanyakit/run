import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Archive, Hammer, Layers3 } from 'lucide-react';
import { type FarmPlot, getPlotAreaM2, getOwnedLandCount } from './game/economy';
import { WORLD_HUBS, type OtherPlayerFarm, type MapFilterMode } from './game/worldMap';
import { getRegionFieldPolygon, type FarmAreaSelection, type FarmPlacementPreview } from './game/farmFootprint';
import { loadProvinceAt } from './game/regionSearch';
import { DEFAULT_PEPPER, type PepperVariety } from './game/peppers';
import { farmAudio } from './game/audio';
import type { FarmWalletNetwork } from './game/wallet';
import { farmError, type ChainRegion, type FarmSnapshot } from './game/farmWeb3';
import { getCultivationCommand, getFarmQuote, getPurchaseCommand } from './game/farmCommand';
import { useFarmWeb3 } from './game/useFarmWeb3';
import { useFarmVillage } from './game/useFarmVillage';
import { arenaBounds, planVillageStart, type VillageBuildOptions, type VillageCommandCategory, type VillagePlacementMode,
  type VillagePoint } from './game/village';
import { toFarmMapState } from './game/farmMapState';
import { LandingScreen, TitleScreen } from './components/TitleScreen';
import { WorldMapView, type FarmMapFocusTarget } from './components/WorldMapView';
import { PlotInspector, type PlotInspectorProps } from './components/PlotInspector';
import { FarmCommandDeck } from './components/FarmCommandDeck';
import { FarmGameHeader } from './components/FarmGameHeader';
import { PauseModal } from './components/PauseModal';
import { FarmWalletSetupDialog } from './components/FarmWalletSetupDialog';
import { VillageHarvestDialog } from './components/VillageHarvestDialog';
import { FarmInventoryDialog } from './components/FarmInventory';
import { VillageMobileDeck } from './components/FarmVillageControls';
import { VillageBuildDialog } from './components/VillageBuildDialog';
import { FarmDockTabs } from './components/FarmDockTabs';
import './components/FarmInterface.css';

type AppScreenState = 'landing' | 'title' | 'playing' | 'paused';
const DESKTOP_COMMAND_QUERY = '(min-width: 1024px)';
const MOBILE_WORLD_TABS = [
  { id: 'farms', label: 'Tarlalarım', icon: Layers3 },
  { id: 'build', label: 'İnşa', icon: Hammer },
  { id: 'inventory', label: 'Ambar', icon: Archive },
] as const;

function isPlayingScreen(screen: AppScreenState) {
  return screen === 'playing' || screen === 'paused';
}

function loadInitialScreen(): AppScreenState {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return 'playing';
    }
    if (params.get('ekran') === 'acilis') return 'title';
  }
  return 'landing';
}

export default function App() {
  const web3 = useFarmWeb3();
  const { state: gameState, otherFarms } = useMemo(
    () => toFarmMapState(web3.client, web3.snapshot, web3.account),
    [web3.client, web3.snapshot, web3.account],
  );
  const regions = useMemo(() => new Map(web3.snapshot?.regions.map(region => [region.id, region])),
    [web3.snapshot]);
  const [screen, setScreen] = useState<AppScreenState>(loadInitialScreen);
  const [showLandingGuide, setShowLandingGuide] = useState(false);
  const transactionPending = useRef(false);
  const [isTransacting, setIsTransacting] = useState(false);
  const walletConnectionPending = useRef(false);
  const [walletConnecting, setWalletConnecting] = useState(false);
  const [walletError, setWalletError] = useState<string>();
  const [walletSetup, setWalletSetup] = useState<FarmWalletNetwork>();
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [mapFilter, setMapFilter] = useState<MapFilterMode>('all');
  const [mapResetCount, setMapResetCount] = useState(0);
  const [preferredSlot, setSelectedSlot] = useState(0);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const selectedSlot = selectedRegionId
    ? gameState.plots.findIndex(plot => plot?.geo?.region?.id === selectedRegionId) : preferredSlot;
  const selectedOtherFarm = selectedRegionId ? otherFarms.find(farm => farm.id === selectedRegionId) ?? null : null;
  const [camera, setCamera] = useState({ lat: WORLD_HUBS[0].lat, lng: WORLD_HUBS[0].lng });
  const [compassTarget, setCompassTarget] = useState<HTMLDivElement | null>(null);
  const [mapFocusTarget, setMapFocusTarget] = useState<FarmMapFocusTarget | null>(null);
  const [showBatchReview, setShowBatchReview] = useState(false);
  const [buildWheel, setBuildWheel] = useState<'build' | 'expand' | 'land' | { field: number } | { point: VillagePoint }>();
  const [landIntent, setLandIntent] = useState<{ kind: VillagePlacementMode; options?: VillageBuildOptions }>();
  const [parcelError, setParcelError] = useState<string | null>(null);
  const [batch, setBatch] = useState<FarmPlacementPreview[]>([]);
  const [defaultPlantingVariety, setDefaultPlantingVariety] = useState(DEFAULT_PEPPER);
  const [parcelVarieties, setParcelVarieties] = useState<ReadonlyMap<FarmPlacementPreview, PepperVariety>>(() => new Map());
  const [pendingParcels, setPendingParcels] = useState<FarmAreaSelection['anchor'][]>([]);
  const batchPending = pendingParcels.length;
  const batchRef = useRef<FarmPlacementPreview[]>([]);
  const batchEpoch = useRef(0);
  const provinceRequests = useRef(new Set<AbortController>());
  const starterHomeFocus = useRef<string>(undefined);
  const starterArenaFocus = useRef<{ regionId: string; point: VillagePoint }>(undefined);
  const [muted, setMuted] = useState<boolean>(false);
  const context = {
    gameState, otherFarms, screen, defaultPlantingVariety, regions,
    client: web3.client, account: web3.account, refresh: web3.refresh,
  };
  const placementContext = useRef(context);
  placementContext.current = context;
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [showCommandDeck, setShowCommandDeck] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia(DESKTOP_COMMAND_QUERY).matches);
  const hudRef = useRef<HTMLElement | null>(null);
  const gameTools = useRef<HTMLDetailsElement | null>(null);
  const parcelControlsRef = useRef<HTMLDivElement | null>(null);
  const villageDockRef = useRef<HTMLElement | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    text: string;
    tone: 'ok' | 'error';
  } | null>(null);

  const isGameScreen = isPlayingScreen(screen);
  useEffect(() => {
    if (web3.account) setWalletSetup(undefined);
  }, [web3.account]);

  useEffect(() => {
    const media = window.matchMedia(DESKTOP_COMMAND_QUERY);
    const update = () => setShowCommandDeck(media.matches);
    media.addEventListener('change', update);
    update();
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const menu = gameTools.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    window.addEventListener('pointerdown', closeOutside);
    return () => window.removeEventListener('pointerdown', closeOutside);
  }, []);

  // Sync body dataset.state for game shell contract
  useEffect(() => {
    document.body.dataset.state = screen;
  }, [screen]);

  // Auto-dismiss transient toast feedback
  useEffect(() => {
    if (!feedbackBanner) return;
    const timer = window.setTimeout(() => setFeedbackBanner(null), 3600);
    return () => window.clearTimeout(timer);
  }, [feedbackBanner]);

  const showFeedback = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    setFeedbackBanner({ text, tone });
  }, []);

  const handleStartGame = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo(0, 0);
    setScreen('playing');
    farmAudio.playSelect();
  }, []);

  const handleLaunch = () => {
    window.scrollTo(0, 0);
    setScreen('title');
  };

  const openLanding = (showGuide = false) => {
    setShowLandingGuide(showGuide);
    if (!showGuide) window.scrollTo(0, 0);
    setScreen('landing');
  };

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      farmAudio.muted = next;
      return next;
    });
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isPlayingScreen(screen)) return;
      if (e.key === 'Escape' && gameTools.current?.open) {
        gameTools.current.open = false;
        gameTools.current.querySelector('summary')?.focus();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        setScreen((prev) => (prev === 'playing' ? 'paused' : 'playing'));
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, toggleMute]);

  const cancelPendingParcels = useCallback(() => {
    batchEpoch.current += 1;
    for (const request of provinceRequests.current) request.abort();
    provinceRequests.current.clear();
    setPendingParcels([]);
    setParcelError(null);
  }, []);

  const focusPlantedFarm = useCallback((plot: FarmPlot, anchor?: FarmAreaSelection['anchor']) => {
    const geo = plot.geo;
    if (!geo) return;
    const location = geo.region && anchor ? anchor : geo;
    setMapFocusTarget({
      lat: location.lat, lng: location.lng,
      zoom: geo.region ? 17.2 : undefined,
      areaM2: geo.region ? undefined : getPlotAreaM2(plot),
      nonce: Date.now(), showOwnFarm: true,
    });
  }, []);

  const handleSelectSlot = (slotIndex: number, anchor?: FarmAreaSelection['anchor'], knownPlot?: FarmPlot) => {
    cancelPendingParcels();
    setShowBatchReview(false);
    setSelectedSlot(slotIndex);
    setIsInspectorOpen(true);
    const plot = knownPlot ?? placementContext.current.gameState.plots[slotIndex];
    setSelectedRegionId(plot?.geo?.region?.id ?? null);
    if (plot?.geo?.region && placementContext.current.account) handleOpenVillage(plot, 'build', anchor);
    else {
      setBuildWheel(undefined);
      if (plot) focusPlantedFarm(plot, anchor);
    }
    farmAudio.playSelect();
  };

  const handleSelectOtherFarm = useCallback((farm: OtherPlayerFarm) => {
    cancelPendingParcels();
    setShowBatchReview(false);
    setSelectedRegionId(farm.id);
    setIsInspectorOpen(true);
    setBuildWheel(undefined);
    setLandIntent(undefined);
    farmAudio.playSelect();
  }, [cancelPendingParcels]);

  const updateBatch = (next: FarmPlacementPreview[]) => {
    batchRef.current = next;
    setBatch(next);
  };

  const removeBatchPreview = (preview: FarmPlacementPreview) => {
    if (!batchRef.current.includes(preview)) return;
    const remaining = batchRef.current.filter(item => item !== preview);
    updateBatch(remaining);
    if (!remaining.length) setBuildWheel(undefined);
    setParcelVarieties(current => {
      const next = new Map(current);
      next.delete(preview);
      return next;
    });
    setFeedbackBanner(current => current?.tone === 'error' ? null : current);
  };

  const clearParcelSelection = () => {
    cancelPendingParcels();
    setBuildWheel(undefined);
    setLandIntent(undefined);
    setShowBatchReview(false);
    updateBatch([]);
    setParcelVarieties(new Map());
  };

  const openParcelReview = () => {
    setSelectedRegionId(null);
    setShowBatchReview(true);
    setIsInspectorOpen(true);
  };

  const reviewSelectedParcels = () => {
    openParcelReview();
    setBuildWheel('land');
  };

  const locateBatchPlot = ({ location, areaM2 }: FarmPlacementPreview) => {
    setMapFocusTarget({ ...location, areaM2, nonce: Date.now() });
  };

  const selectBatchPreview = (preview: FarmPlacementPreview) => {
    const current = batchRef.current;
    if (!current.includes(preview)) return;
    if (current.at(-1) !== preview) updateBatch([...current.filter(item => item !== preview), preview]);
    openParcelReview();
    setBuildWheel('land');
  };

  const closeInspector = () => {
    cancelPendingParcels();
    setBuildWheel(undefined);
    setLandIntent(undefined);
    setShowBatchReview(false);
    setIsInspectorOpen(false);
    window.requestAnimationFrame(() => {
      const launcher = document.querySelector<HTMLButtonElement>('#farm-context-launcher button');
      const focusTarget = launcher?.offsetWidth ? launcher : document.querySelector<HTMLElement>('.farm-command-tabs h2');
      focusTarget?.focus({ preventScroll: true });
    });
  };

  const handleBatchMapCell = async (anchor: FarmAreaSelection['anchor']) => {
    const epoch = batchEpoch.current;
    const request = new AbortController();
    provinceRequests.current.add(request);
    setParcelError(null);
    setPendingParcels(current => [...current, anchor]);
    openParcelReview();
    try {
      const parcel = await loadProvinceAt(anchor, request.signal);
      if (request.signal.aborted || !isPlayingScreen(placementContext.current.screen)) return;
      const error = parcel
        ? await handleChooseFarmRegion(parcel, request.signal)
        : 'Bu noktayı kapsayan bir zincir sınırı bulunamadı.';
      if (!request.signal.aborted && error) setParcelError(error);
    } catch {
      if (!request.signal.aborted && epoch === batchEpoch.current) setParcelError('Zincir sınırı yüklenemedi. Haritada tekrar dokunun.');
    } finally {
      provinceRequests.current.delete(request);
      if (epoch === batchEpoch.current) setPendingParcels(current => current.filter(pending => pending !== anchor));
    }
  };

  const handleChooseFarmRegion = async (preview: FarmPlacementPreview, signal: AbortSignal) => {
    if (preview.placement !== 'region') return;
    const { region } = preview.location;
    if (signal.aborted || !isPlayingScreen(placementContext.current.screen)) return;
    if (transactionPending.current) return 'Zincir işleminin tamamlanmasını bekleyin.';
    const beforeRead = placementContext.current;
    const refreshed = beforeRead.regions.has(region.id) ? undefined : await beforeRead.refresh();
    if (signal.aborted) return;
    const current = placementContext.current;
    const cachedListing = current.regions.get(region.id);
    const listing = cachedListing ?? refreshed?.regions.find(entry => entry.id === region.id);
    if (!listing?.areaM2) return 'Bu bölge zincirin satış kataloğunda bulunmuyor.';
    if (listing.owner) {
      const { state, otherFarms } = refreshed && !cachedListing
        ? toFarmMapState(current.client, refreshed, current.account)
        : { state: current.gameState, otherFarms: current.otherFarms };
      const owned = state.plots.find(plot => plot?.geo?.region?.id === region.id);
      if (owned) {
        handleSelectSlot(owned.slotIndex, preview.selection.anchor, owned);
      } else {
        const otherFarm = otherFarms.find(farm => farm.id === region.id);
        if (!otherFarm) return 'Bu bölge zincirde zaten satın alınmış.';
        handleSelectOtherFarm(otherFarm);
        setMapFocusTarget({ lat: otherFarm.lat, lng: otherFarm.lng, zoom: 8, region, nonce: Date.now() });
      }
      return;
    }
    if (listing.overlapsSoldLand) return 'Bu bölge daha önce satılmış bir ülke veya bölge ile çakışıyor.';
    const alreadySelected = batchRef.current.find(item => item.location.region?.id === region.id);
    if (alreadySelected) {
      selectBatchPreview(alreadySelected);
      locateBatchPlot(alreadySelected);
      return;
    }
    if (batchRef.current.some(item => {
      const candidate = current.regions.get(item.location.region?.id ?? '');
      return candidate && (candidate.parentId === listing.id || listing.parentId === candidate.id);
    })) return 'Ülkenin tamamını ve içindeki ili aynı seçimde satın alamazsın.';
    const plantedPreview = {
      ...preview,
      location: { ...preview.location, footprint: getRegionFieldPolygon(region), region },
    };
    updateBatch([...batchRef.current, plantedPreview]);
    setParcelError(null);
    setParcelVarieties(varieties => new Map(varieties).set(plantedPreview, placementContext.current.defaultPlantingVariety));
    setFeedbackBanner(current => current?.tone === 'error' ? null : current);
    openParcelReview();
    setBuildWheel('land');
    locateBatchPlot(plantedPreview);
    farmAudio.playSelect();
  };

  const locateOtherFarm = (farm: OtherPlayerFarm) => {
    setMapFocusTarget({
      lat: farm.lat, lng: farm.lng, zoom: 8, region: farm.region, nonce: Date.now(),
    });
  };

  const handleWalletConnect = async () => {
    if (walletConnectionPending.current) return;
    walletConnectionPending.current = true;
    setWalletConnecting(true);
    setWalletError(undefined);
    try {
      const setup = await web3.connect();
      setWalletSetup(setup);
      if (!setup) showFeedback('Hardhat cüzdanı bağlandı.', 'ok');
    } catch (error) {
      const message = farmError(error);
      setWalletError(message);
      showFeedback(message, 'error');
    } finally {
      walletConnectionPending.current = false;
      setWalletConnecting(false);
    }
  };

  const transact = async (action: () => Promise<void>, onConfirmed: (snapshot?: FarmSnapshot) => void,
    onFailed?: (message: string) => void) => {
    if (transactionPending.current) return;
    transactionPending.current = true;
    setIsTransacting(true);
    try {
      await action();
      onConfirmed(await web3.refresh());
    } catch (error) {
      await web3.refresh();
      const message = farmError(error);
      onFailed?.(message);
      showFeedback(message, 'error');
      farmAudio.playError();
    } finally {
      transactionPending.current = false;
      setIsTransacting(false);
    }
  };

  const village = useFarmVillage(web3.client, web3.account, web3.snapshot, isTransacting, transact,
    cell => setBuildWheel({ field: cell }), point => setBuildWheel({ point }));
  const villageLat = village.site?.lat;
  const villageLng = village.site?.lng;
  const villageId = village.active?.id;
  const villageEstablished = village.state?.established;
  const inVillage = !!village.active;

  useLayoutEffect(() => {
    const hud = hudRef.current;
    const workspace = hud?.parentElement;
    const parcelControls = parcelControlsRef.current;
    const villageDock = villageDockRef.current;
    if (!hud || !workspace) return;

    const syncDockLayout = () => {
      workspace.style.setProperty('--farm-hud-bottom', `${hud.offsetTop + hud.offsetHeight}px`);
      const panel = parcelControls?.getBoundingClientRect();
      if (panel?.height) {
        const bottom = workspace.getBoundingClientRect().bottom - panel.top + 10;
        workspace.style.setProperty('--farm-map-controls-bottom', `${bottom}px`);
      } else workspace.style.removeProperty('--farm-map-controls-bottom');
      if (villageDock) workspace.style.setProperty('--farm-village-dock-height', `${villageDock.offsetHeight}px`);
      else workspace.style.removeProperty('--farm-village-dock-height');
    };
    syncDockLayout();
    const observer = new ResizeObserver(syncDockLayout);
    observer.observe(hud);
    observer.observe(workspace);
    if (parcelControls) observer.observe(parcelControls);
    if (villageDock) observer.observe(villageDock);
    return () => observer.disconnect();
  }, [isGameScreen, isInspectorOpen, showCommandDeck, inVillage]);

  const locateVillage = useCallback(() => {
    if (villageLat === undefined || villageLng === undefined || !villageId) return;
    if (starterHomeFocus.current === villageId) {
      if (!villageEstablished) return;
      starterHomeFocus.current = undefined;
      const point = { lat: villageLat, lng: villageLng };
      setMapFocusTarget({ ...point, arenaBounds: arenaBounds(point, 24, 24), nonce: Date.now() });
      return;
    }
    const stadium = starterArenaFocus.current;
    if (stadium?.regionId === villageId) {
      if (!villageEstablished) return;
      starterArenaFocus.current = undefined;
      setMapFocusTarget({ ...stadium.point, arenaBounds: arenaBounds(stadium.point, 88, 66), nonce: Date.now() });
    } else setMapFocusTarget({ lat: villageLat, lng: villageLng, village: true, nonce: Date.now() });
  }, [villageLat, villageLng, villageId, villageEstablished]);
  const locateArenas = () => {
    const sites = village.state?.arenas?.map(point => arenaBounds(point));
    if (!sites?.length || !village.site) return;
    const bounds = sites.reduce(([west, south, east, north], next) => [
      Math.min(west, next[0]), Math.min(south, next[1]), Math.max(east, next[2]), Math.max(north, next[3]),
    ]);
    setMapFocusTarget({ ...village.site, arenaBounds: bounds, nonce: Date.now() });
  };
  const openBuildWheel = () => {
    village.chooseMode('build');
    setBuildWheel('build');
  };
  const openArenaExpansion = () => {
    village.chooseMode('build');
    setBuildWheel('expand');
  };
  const placeFromWheel = (kind: VillagePlacementMode, area?: VillagePoint) => {
    setBuildWheel(undefined);
    if (kind === 'stadium' && village.site) {
      const focus = area ?? village.site;
      setMapFocusTarget({ ...focus, arenaBounds: arenaBounds(focus, area ? 98 : 260, area ? 74 : 210), nonce: Date.now() });
    } else locateVillage();
  };
  useEffect(() => { locateVillage(); }, [locateVillage, showCommandDeck]);
  useEffect(() => {
    if (!inVillage || showCommandDeck) return;
    const orientation = window.matchMedia('(orientation: landscape)');
    let frame = 0;
    const refit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(locateVillage);
    };
    orientation.addEventListener('change', refit);
    return () => {
      orientation.removeEventListener('change', refit);
      cancelAnimationFrame(frame);
    };
  }, [inVillage, showCommandDeck, locateVillage]);

  function handleOpenVillage(plot: FarmPlot, category?: VillageCommandCategory, point?: VillagePoint) {
    cancelPendingParcels();
    setShowBatchReview(false);
    setLandIntent(undefined);
    setBuildWheel(category === 'build' ? (point ? { point } : 'build') : undefined);
    village.open(plot, category, point);
  }

  const handleStartBuilding = () => {
    if (showBatchReview || !web3.account) {
      setBuildWheel('land');
      return;
    }
    if (web3.error || web3.snapshot?.account !== web3.account) {
      showFeedback(web3.error ?? 'Tarlaların zincirden okunuyor.', 'error');
      return;
    }
    const selected = selectedOtherFarm ? null : gameState.plots[selectedSlot];
    const plot = selected?.geo?.region ? selected : gameState.plots.find(entry => entry?.geo?.region);
    if (plot) {
      handleOpenVillage(plot, 'build');
    } else {
      setBuildWheel('land');
    }
  };

  const handleVisitVillage = (farm: OtherPlayerFarm) => {
    setBuildWheel(undefined);
    setLandIntent(undefined);
    village.visit(farm);
  };

  const handleMintBatch = async () => {
    const { client, account, snapshot } = web3;
    if (!client || !snapshot || web3.error || batchPending || !batchRef.current.length) return;
    if (!account) return handleWalletConnect();
    const wallet = window.ethereum;
    if (!wallet || snapshot.account !== account || !snapshot.canPlant) return;
    const chosen = batchRef.current.map(preview => ({
      region: regions.get(preview.location.region?.id ?? ''),
      variety: parcelVarieties.get(preview) ?? DEFAULT_PEPPER,
    }));
    if (chosen.some(({ region }) => !region?.areaM2 || region.owner || region.overlapsSoldLand)) {
      showFeedback('Seçimde artık satışa açık olmayan bölge var.', 'error');
      return;
    }
    const sale = chosen.map(({ region }) => region as ChainRegion);
    await transact(
      () => client.buy(wallet, account, sale, chosen.map(({ variety }) => variety)),
      () => {
        const last = sale[sale.length - 1];
        const slot = client.regionIds.indexOf(last.id);
        clearParcelSelection();
        setSelectedSlot(slot);
        setSelectedRegionId(last.id);
        setIsInspectorOpen(true);
        const province = client.provinces.get(last.id);
        if (province) {
          const [lng, lat] = province.center;
          setMapFocusTarget({ lat, lng, zoom: 17.2, nonce: Date.now(), showOwnFarm: true });
        }
        showFeedback(`${sale.length} bölge satın alındı ve ekildi.`, 'ok');
        farmAudio.playMint();
      },
      setParcelError,
    );
  };

  const handleCultivate = async (slotIndex: number, seed = defaultPlantingVariety) => {
    const { client, account, snapshot } = web3;
    const wallet = window.ethereum;
    const regionId = client?.regionIds[slotIndex];
    const region = regionId && regions.get(regionId);
    if (!client || !snapshot || !account || !wallet || !region || region.owner !== account || web3.error) return;
    await transact(
      () => client.cultivate(wallet, account, region, seed),
      () => {
        showFeedback(region.readyAt ? 'Hasat tamamlandı. Güncel stok ambarda.' : 'Yeni biber ekildi.', 'ok');
        if (region.readyAt) farmAudio.playHarvest();
        else farmAudio.playMint();
      },
    );
  };

  const handleResetFarm = () => {
    if (transactionPending.current) return;
    village.close();
    clearParcelSelection();
    setMapFilter('all');
    setMapFocusTarget(null);
    setMapResetCount(count => count + 1);
    setSelectedRegionId(null);
    setSelectedSlot(0);
    setIsInspectorOpen(false);
    setScreen('playing');
    showFeedback('Harita görünümü sıfırlandı.', 'ok');
  };

  const inventoryBalances = web3.account && web3.snapshot?.account === web3.account ? gameState.pepperInventory : undefined;
  const ownedLandCount = getOwnedLandCount(gameState);
  const cropBalance = Object.values(inventoryBalances ?? {}).reduce((sum, balance) => sum + balance, 0);
  const purchaseState = {
    walletConnected: !!web3.account, walletConnecting, walletError, isTransacting,
    walletBalance: inventoryBalances ? web3.snapshot?.balance : undefined,
    saleReady: !!web3.snapshot?.canPlant && !web3.error,
    chainMessage: web3.error, batchPending,
  };
  const selectedParcel = showBatchReview ? batch.at(-1) : undefined;
  const setupOwnedVillage = !!village.active?.owner && village.state?.established === false && buildWheel !== 'land';
  const starterRegion = setupOwnedVillage ? village.active?.region : selectedParcel?.location.region;
  const starterPoint = setupOwnedVillage
    ? (typeof buildWheel === 'object' && 'point' in buildWheel ? buildWheel.point : village.site)
    : selectedParcel?.selection.anchor;
  const landCommand = selectedParcel ? getPurchaseCommand(getFarmQuote([selectedParcel], regions), purchaseState)
    : { kind: 'buy' as const, label: 'Haritada bölge seç', enabled: !batchPending && !isTransacting };
  const starterPlans = useMemo(() => {
    if (!starterRegion || !starterPoint || !buildWheel) return undefined;
    return {
      field: planVillageStart(starterPoint, starterRegion, 'field'),
      home: planVillageStart(starterPoint, starterRegion, 'home'),
      stadium: planVillageStart(starterPoint, starterRegion, 'stadium'),
    };
  }, [starterRegion, starterPoint, buildWheel]);
  const starterListing = selectedParcel && !setupOwnedVillage ? regions.get(selectedParcel.location.region?.id ?? '') : undefined;
  const starterAccount = web3.account;
  const starterClient = web3.client;
  const starterBalance = purchaseState.walletBalance;
  const estimateFee = useMemo(() => {
    if (!starterListing || !starterClient || !starterAccount || starterBalance === undefined) return;
    return async (kind: VillagePlacementMode, seed?: PepperVariety, team?: number, residence?: VillageBuildOptions['residence']) => {
      const plan = starterPlans?.[kind];
      if (!plan) throw new Error('Konum seçilmedi.');
      const fee = await starterClient.starterFee(starterAccount, starterListing, { ...plan, residence }, seed, team);
      return { fee, enough: starterBalance >= starterListing.price + fee };
    };
  }, [starterListing, starterClient, starterAccount, starterBalance, starterPlans]);
  const buyStarter = (kind: VillagePlacementMode, options?: VillageBuildOptions) => {
    const { client, account, snapshot } = web3;
    const wallet = window.ethereum;
    const plan = starterPlans?.[kind];
    if (setupOwnedVillage && villageId) {
      const plot = gameState.plots.find(item => item?.geo?.region?.id === villageId);
      if (village.unavailable || !client || !account || !snapshot || !wallet || !plan || !plot) return;
      setParcelError(null);
      void transact(
        () => client.establishAndBuild(wallet, account, villageId, { ...plan, residence: options?.residence }, options?.variety, options?.team),
        () => {
          setBuildWheel(undefined);
          if (kind === 'home') starterHomeFocus.current = villageId;
          if (plan.arena) starterArenaFocus.current = { regionId: villageId, point: plan.arena };
          village.open(plot, 'worker', plan.site);
          showFeedback('Köy kuruldu ve inşa emri verildi.', 'ok');
        },
        setParcelError,
      );
      return;
    }
    if (!selectedParcel) {
      setLandIntent({ kind, options });
      setBuildWheel(undefined);
      showFeedback('İnşa edeceğin bölgeyi haritada seç.');
      return;
    }
    if (landCommand.kind === 'connect') return void handleWalletConnect();
    const listing = regions.get(selectedParcel.location.region?.id ?? '');
    if (!landCommand.enabled || !client || !account || !snapshot || !wallet || !listing || !plan) return;
    setParcelError(null);
    void transact(
      () => client.buyAndBuild(wallet, account, listing, { ...plan, residence: options?.residence }, options?.variety, options?.team),
      refreshed => {
        removeBatchPreview(selectedParcel);
        setBuildWheel(undefined);
        setLandIntent(undefined);
        setShowBatchReview(false);
        setIsInspectorOpen(true);
        setSelectedRegionId(listing.id);
        const plot = toFarmMapState(client, refreshed, account).state.plots.find(item => item?.geo?.region?.id === listing.id);
        if (plot) {
          setSelectedSlot(plot.slotIndex);
          cancelPendingParcels();
          if (kind === 'home') starterHomeFocus.current = listing.id;
          if (plan.arena) starterArenaFocus.current = { regionId: listing.id, point: plan.arena };
          village.open(plot, 'worker', plan.site);
        }
        showFeedback('Bölge satın alındı ve inşa emri verildi.', 'ok');
        farmAudio.playMint();
      },
      setParcelError,
    );
  };
  const regionPlot = village.active?.owner && buildWheel !== 'land' ? gameState.plots.find(plot => plot?.geo?.region?.id === villageId) : undefined;
  const regionCommand = regionPlot ? getCultivationCommand(regionPlot, {
    isTransacting, farmingPaused: !!web3.snapshot?.paused || !!web3.error, saleReady: purchaseState.saleReady,
  }) : undefined;
  const inspectorProps: PlotInspectorProps = {
    state: gameState, regions, otherFarms,
    walletConnected: !!web3.account,
    walletConnecting,
    walletError: web3.account ? undefined : walletError,
    walletBalance: web3.account && web3.snapshot?.account === web3.account ? web3.snapshot?.balance : undefined,
    saleReady: !!web3.snapshot?.canPlant && !web3.error,
    farmingPaused: !!web3.snapshot?.paused || !!web3.error,
    chainMessage: web3.error, isTransacting,
    mapFilter, onMapFilterChange: setMapFilter,
    selectedSlot, selectedOtherFarm,
    onStartBuilding: handleStartBuilding,
    batchReview: showBatchReview ? batch : null,
    selectedCount: batch.length, batchPending, onReviewBatch: reviewSelectedParcels,
    onRemoveBatchPlot: removeBatchPreview,
    onLocateBatchPlot: locateBatchPlot, onSelectBatchPlot: selectBatchPreview,
    defaultPlantingVariety, onDefaultPlantingVarietyChange: setDefaultPlantingVariety,
    parcelVarieties,
    onParcelVarietyChange: (preview, variety) => setParcelVarieties(current => new Map(current).set(preview, variety)),
    onConnectWallet: handleWalletConnect, onClose: closeInspector,
    parcelError, onSelectSlot: handleSelectSlot,
    onClearExternalSelection: () => setSelectedRegionId(null),
    onLocateOwnPlot: focusPlantedFarm, onLocateOtherFarm: locateOtherFarm, onSelectOtherFarm: handleSelectOtherFarm,
    onCultivate: handleCultivate, onOpenVillage: handleOpenVillage, onVisitVillage: handleVisitVillage,
  };

  return (
    <div className={`relative min-h-full w-full bg-[#0e1410] text-[#f3f1ea] ${isGameScreen ? 'overflow-x-hidden lg:h-full lg:overflow-hidden' : ''}`}>
      {screen === 'landing' ? (
        <LandingScreen onLaunch={handleLaunch} showGuide={showLandingGuide} />
      ) : screen === 'title' ? (
        <TitleScreen onStart={handleStartGame} onWebsite={() => openLanding()} onGuide={() => openLanding(true)}
          muted={muted} onToggleMute={toggleMute} />
      ) : (
        <main data-farm-inspector-open={isInspectorOpen} data-farm-village={inVillage}
          onKeyDown={event => {
            if (event.key !== 'Escape' || !village.active || event.target instanceof HTMLSelectElement
              || inventoryOpen || screen === 'paused' || gameTools.current?.open) return;
            event.stopPropagation();
            if (village.busy) return;
            if (village.placing) village.chooseMode('build');
            else village.close();
          }}
          className="farm-command-layout relative isolate grid h-dvh w-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden p-3 md:p-4">
          <div className="farm-command-map-frame">
            <WorldMapView
              key={mapResetCount}
              plots={gameState.plots}
              otherFarms={otherFarms}
              filterMode={mapFilter}
              onFilterChange={setMapFilter}
              selectedSlot={isInspectorOpen && !showBatchReview ? selectedSlot : -1}
              selectedOtherFarm={isInspectorOpen && !showBatchReview ? selectedOtherFarm : null}
              batchPreviews={batch}
              pendingParcels={pendingParcels}
              onRemoveBatchPreview={removeBatchPreview}
              onSelectBatchPreview={selectBatchPreview}
              focusTarget={mapFocusTarget}
              client={web3.client} snapshot={web3.snapshot}
              walkingAllowed={screen === 'playing' && !village.placing && !buildWheel && !inventoryOpen && !village.harvestView && !isTransacting}
              villageMode={inVillage}
              village={village.scene}
              onVillagePoint={village.onPoint}
              onLocateVillage={locateVillage}
              onViewportChange={showCommandDeck ? setCamera : undefined}
              compassTarget={showCommandDeck || inVillage ? compassTarget : null}
              onSelectPlayerPlot={handleSelectSlot}
              onSelectOtherFarm={handleSelectOtherFarm}
              onSelectEmptyMapCell={handleBatchMapCell}
              onChooseFarmRegion={handleChooseFarmRegion}
            />
          </div>

          <FarmGameHeader chainId={gameState.chainId} headerRef={hudRef} toolsRef={gameTools} walletAddress={web3.account} connecting={walletConnecting}
            balance={inventoryBalances ? gameState.chzBalance : undefined}
            harvests={inventoryBalances ? cropBalance : undefined}
            landCount={inventoryBalances ? ownedLandCount : undefined}
            muted={muted} onConnect={handleWalletConnect} onOpenInventory={() => setInventoryOpen(true)} onToggleMute={toggleMute}
            onPause={() => { if (gameTools.current) gameTools.current.open = false; setScreen('paused'); }}
            onResetView={() => { if (gameTools.current) gameTools.current.open = false; handleResetFarm(); }} />

          {showCommandDeck ? <FarmCommandDeck {...inspectorProps}
            selectedSlot={isInspectorOpen ? selectedSlot : -1}
            selectedOtherFarm={isInspectorOpen ? selectedOtherFarm : null}
            camera={camera}
            onCompassMount={setCompassTarget}
            onOpenInventory={() => setInventoryOpen(true)}
            village={village}
            onLocateVillage={locateVillage}
            onLocateArenas={locateArenas}
            onOpenBuild={openBuildWheel}
            onExpandStadium={openArenaExpansion}
            onNavigate={point => {
              village.close();
              setMapFocusTarget({ ...point, zoom: 6, pitch: 0, nonce: Date.now() });
            }}
            onWorldView={() => {
              village.close();
              setMapFocusTarget({ lat: 0, lng: 0, worldOverview: true, nonce: Date.now() });
            }}
          /> : inVillage ? (
            <VillageMobileDeck game={village} onLocate={locateVillage} onLocateArenas={locateArenas} onOpenBuild={openBuildWheel} dockRef={villageDockRef}
              onExpandStadium={openArenaExpansion} onCompassMount={setCompassTarget} onOpenInventory={() => setInventoryOpen(true)} />
          ) : isInspectorOpen ? (
            <div id="parcel-controls" ref={parcelControlsRef} className="farm-context-panel farm-command-mobile"
              data-reviewing={showBatchReview}>
              <PlotInspector {...inspectorProps} />
            </div>
          ) : (
            <div id="farm-context-launcher" className="farm-mobile-world-dock farm-command-mobile">
              <FarmDockTabs items={MOBILE_WORLD_TABS} label="Oyun komutları"
                onSelect={tab => {
                  if (tab === 'inventory') setInventoryOpen(true);
                  else if (tab === 'build') handleStartBuilding();
                  else if (batch.length) reviewSelectedParcels();
                  else setIsInspectorOpen(true);
                }} />
            </div>
          )}
          {buildWheel && screen === 'playing'
            && (buildWheel === 'land' || setupOwnedVillage || (village.active?.owner && village.state?.established)) && (
            <VillageBuildDialog key={buildWheel === 'land' ? selectedParcel?.location.region?.id ?? 'select' : villageId}
              game={village} expanding={buildWheel === 'expand'}
              sowCell={typeof buildWheel === 'object' && 'field' in buildWheel ? buildWheel.field : undefined}
              point={typeof buildWheel === 'object' && 'point' in buildWheel ? buildWheel.point : undefined}
              initialChoice={buildWheel === 'land' && selectedParcel ? landIntent : undefined}
              land={buildWheel === 'land' || setupOwnedVillage ? {
                name: setupOwnedVillage ? village.active?.label ?? 'Köy' : selectedParcel?.selection.regionLabel ?? 'Haritadan bir bölge seç',
                selected: !!selectedParcel || setupOwnedVillage,
                confirmLabel: setupOwnedVillage ? 'Köyü kur ve inşa et' : 'Bölgeyi al ve kur',
                canSow: village.canPlant, estimateFee, feeAccount: starterAccount ?? undefined,
                command: setupOwnedVillage ? { kind: 'buy', label: 'Köyü kur ve inşa et', enabled: !village.unavailable } : landCommand,
                canBuild: kind => (!selectedParcel && !setupOwnedVillage) || !!starterPlans?.[kind],
                buy: buyStarter,
                buyBatch: batch.length > 1 ? handleMintBatch : undefined,
                batchCommand: batch.length > 1 ? getPurchaseCommand(getFarmQuote(batch, regions), purchaseState) : undefined,
                error: parcelError ?? undefined,
              } : undefined}
              regional={regionPlot && regionCommand ? {
                command: regionCommand, run: seed => void handleCultivate(regionPlot.slotIndex, seed),
              } : undefined}
              onClose={() => { setBuildWheel(undefined); setLandIntent(undefined); }} onPlace={placeFromWheel} />
          )}

          {feedbackBanner && (
            <div
              role="status"
              aria-live="polite"
              className={`farm-context-feedback pointer-events-none absolute z-20 rounded-lg border px-3.5 py-2 text-xs font-semibold shadow-lg ${
                feedbackBanner.tone === 'error'
                  ? 'border-red-500/40 bg-[#2a1212]/95 text-red-200'
                  : 'border-lime-500/35 bg-[#142016]/95 text-lime-200'
              }`}
            >
              {feedbackBanner.text}
            </div>
          )}
        </main>
      )}

      {screen === 'paused' && (
        <PauseModal
          ownedLands={ownedLandCount}
          totalStaked={gameState.totalStakedPepper}
          rewardPool={gameState.rewardPoolPepper}
          onResume={() => setScreen('playing')}
          onReset={handleResetFarm}
          onBackToTitle={() => { clearParcelSelection(); village.close(); setInventoryOpen(false); setScreen('title'); }}
        />
      )}
      {screen === 'playing' && village.active?.owner && village.harvestView && web3.client && web3.snapshot && web3.account &&
        <VillageHarvestDialog game={village} client={web3.client} snapshot={web3.snapshot} account={web3.account}
          regionId={village.active.id} initialCell={village.harvestView.cell}
          onSow={field => { village.closeHarvest(); setBuildWheel({ field }); }} />}
      {inventoryOpen && screen === 'playing' && (
        <FarmInventoryDialog snapshot={inventoryBalances ? web3.snapshot : undefined} balances={inventoryBalances} walletConnected={!!web3.account}
          supply={web3.client && web3.account ? {
            client: web3.client, busy: isTransacting, send: (project, variety, approval) => {
              const { account, client } = web3;
              const wallet = window.ethereum;
              if (!account || !client || !wallet) return;
              void transact(() => client.supply(wallet, account, project, variety, approval),
                () => showFeedback(approval ? 'İzin verildi. Teslimatı onaylayabilirsin.' : 'Biber rezerve alındı.', 'ok'));
            },
          } : undefined}
          connecting={walletConnecting} walletError={walletError}
          onConnect={handleWalletConnect} onClose={() => setInventoryOpen(false)} />
      )}
      {walletSetup && !web3.account && isGameScreen && (
        <FarmWalletSetupDialog network={walletSetup} connecting={walletConnecting} error={walletError}
          onRetry={handleWalletConnect} onClose={() => setWalletSetup(undefined)} />
      )}
    </div>
  );
}
