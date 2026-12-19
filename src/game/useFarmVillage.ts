import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FarmPlot } from './economy';
import type { FarmRegion } from './farmFootprint';
import type { OtherPlayerFarm } from './worldMap';
import { farmError, type FarmClient, type FarmSnapshot } from './farmWeb3';
import { RESIDENCES } from './residences';
import { farmAudio } from './audio';
import { cropProgress } from './production';
import type { PepperVariety } from './peppers';
import {
  arenaAt, chooseArenaSite, chooseVillageSite, findArenaSite, findVillageSite, isVillagePlacementMode, VILLAGE_KIND,
  type ResidenceKind, type VillageArena, type VillageBuildOptions, type VillageMode,
  type VillageOrder, type VillagePlacementMode, type VillagePoint, type VillageState, VILLAGE_WIDTH,
  villageBuildingCells, villageCellAt, villageCellCenter, villageCommandCategory, villageDistance, villageNeighbors, villageReachableCells,
  type VillageCommandCategory,
} from './village';

// The dev transform can preserve App while replacing this imported hook's body.
// Remount the page on hook edits so its old Hook slots are never reused.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());

export interface VillageMapScene {
  site: VillagePoint;
  state?: VillageState;
  worker: number | null;
  mode: VillageMode;
  workerMoving: boolean;
  targets: number[];
  readyCells: string;
  placement?: {
    kind: VillagePlacementMode;
    team: number;
    residence: ResidenceKind;
    variety?: PepperVariety;
    draft?: VillagePoint;
    ready: boolean;
    locate: (point: VillagePoint) => VillagePlacementPoint;
    confirm: () => void;
  };
  onWorker: (worker: number) => void;
  now: () => number;
}

interface VillagePlacementPoint {
  point: VillagePoint;
  valid: boolean;
  cell?: number;
}

export type VillageMapAction = 'walk' | 'preview';

export function useFarmVillage(
  client: FarmClient | undefined,
  account: string | null,
  snapshot: FarmSnapshot | undefined,
  busy: boolean,
  transact: (action: () => Promise<void>, onConfirmed: () => void) => Promise<void>,
  onChooseFieldSeed: (cell: number) => void,
  onOpenBuildAt: (point: VillagePoint) => void,
) {
  const [session, setSession] = useState<{
    id: string; account: string | null; owner: boolean; label: string; site?: VillagePoint; region?: FarmRegion;
  }>();
  const [read, setRead] = useState<{ id: string; state?: VillageState; error?: string }>();
  const [worker, setWorker] = useState<number | null>(null);
  const [mode, setMode] = useState<VillageMode>('move');
  const [placementVariety, setPlacementVariety] = useState<PepperVariety>();
  const [residence, setResidence] = useState<ResidenceKind>(VILLAGE_KIND.home);
  const [stadiumTeam, setStadiumTeam] = useState(0);
  const [expandCell, setExpandCell] = useState<number>();
  const [notice, setNotice] = useState<string>();
  const [orderError, setOrderError] = useState<string>();
  const [removalCell, setRemovalCell] = useState<number>();
  const [removalArena, setRemovalArena] = useState<VillageArena>();
  const [placementDraft, setPlacementDraft] = useState<VillagePoint>();
  const [harvestView, setHarvestView] = useState<{ cell?: number }>();
  const [, setClock] = useState(0);
  const anchorClock = useRef({ chain: 0, calledAt: 0 });
  const latestTimestamp = snapshot?.timestamp ?? 0;
  if (latestTimestamp !== anchorClock.current.chain) {
    anchorClock.current = { chain: latestTimestamp, calledAt: performance.now() };
  }
  // Interpolate movement only. Eligibility uses the RPC timestamp, never the device clock.
  const now = useCallback(() => anchorClock.current.chain + (performance.now() - anchorClock.current.calledAt) / 1000, []);
  const active = session && session.account === account ? session : undefined;
  const activeRef = useRef(active);
  activeRef.current = active;
  const readId = useRef(0);
  const refreshVillage = useCallback(async (currentClient: FarmClient, currentSession: NonNullable<typeof active>) => {
    const requestId = ++readId.current;
    const isCurrent = () => requestId === readId.current && activeRef.current === currentSession;
    try {
      const next = await currentClient.readVillage(currentSession.id);
      if (isCurrent()) setRead({ id: currentSession.id, state: next });
    } catch (reason) {
      if (!isCurrent()) return;
      const detail = reason as { code?: string } | null;
      setRead(previous => ({
        id: currentSession.id, state: previous?.id === currentSession.id ? previous.state : undefined,
        error: detail?.code === 'BAD_DATA' || detail?.code === 'CALL_EXCEPTION'
          ? 'Köy komutları zincirden okunamadı. Yerel oyun dağıtımını kontrol et.' : farmError(reason),
      }));
    }
  }, []);

  useEffect(() => {
    if (active && client) void refreshVillage(client, active);
  }, [active, client, snapshot?.blockNumber, refreshVillage]);

  const state = read?.id === active?.id ? read?.state : undefined;
  const error = read?.id === active?.id ? read?.error : undefined;
  const time = now();
  const moving = !!state?.workers.some(unit => unit.arrivesAt > time);
  const growing = !!state?.buildings.some(building => building.readyAt > time || building.constructionReadyAt > time);
  useEffect(() => {
    if (!active || (!moving && !growing)) return;
    const timer = window.setInterval(() => setClock(now()), moving ? 300 : 1000);
    return () => window.clearInterval(timer);
  }, [active, growing, moving, now]);

  const open = (plot: FarmPlot, category: VillageCommandCategory = 'worker', point?: VillagePoint) => {
    const geo = plot.geo;
    if (!geo?.region || !account) return;
    const site = findVillageSite(point ?? geo, geo.region);
    setHarvestView(undefined);
    setRead(undefined);
    setWorker(null);
    setMode(category === 'build' ? 'build' : 'move');
    setNotice(undefined);
    setOrderError(undefined);
    setRemovalCell(undefined);
    setRemovalArena(undefined);
    setPlacementDraft(undefined);
    setPlacementVariety(undefined);
    setExpandCell(undefined);
    setSession({ id: geo.region.id, account, owner: true, label: geo.label ?? 'Köy', site, region: geo.region });
  };
  const visit = (farm: OtherPlayerFarm) => {
    if (!farm.region) return;
    setHarvestView(undefined);
    setRead(undefined);
    setWorker(null);
    setMode('move');
    setNotice(undefined);
    setOrderError(undefined);
    setRemovalCell(undefined);
    setRemovalArena(undefined);
    setPlacementDraft(undefined);
    setPlacementVariety(undefined);
    setExpandCell(undefined);
    setSession({ id: farm.id, account, owner: false, label: farm.regionName });
  };
  const close = () => setSession(undefined);
  const selectWorker = useCallback((index: number) => {
    setWorker(index);
    setNotice(undefined);
    setRemovalCell(undefined);
    setRemovalArena(undefined);
  }, []);
  const chooseMode = (next: VillageMode) => {
    setMode(next);
    setNotice(undefined);
    setOrderError(undefined);
    setRemovalCell(undefined);
    setRemovalArena(undefined);
    setPlacementDraft(undefined);
    setPlacementVariety(undefined);
    setExpandCell(undefined);
  };
  const category = villageCommandCategory(mode);
  const chooseCategory = (next: VillageCommandCategory) => {
    if (next !== category) chooseMode(next === 'build' ? 'build' : 'move');
  };
  const unit = worker === null ? undefined : state?.workers[worker];
  const unitMoving = !!unit && unit.arrivesAt > time;
  const unavailable = !active?.owner || busy || !!error || !!snapshot?.paused || !snapshot || snapshot.account !== account;
  const site = state?.established ? state.site : active?.site;
  const structureCount = (state?.buildings.length ?? 0) + (state?.arenas?.length ?? 0);
  const idleWorker = worker !== null && !unitMoving
    ? worker : state?.workers.findIndex(candidate => candidate.arrivesAt <= time) ?? -1;
  const placementReady = !!state?.established && !unavailable && idleWorker >= 0;
  const placing = isVillagePlacementMode(mode);
  const canPlant = !!snapshot?.canPlant;
  const fields = useMemo(() => state?.buildings.filter(b => b.kind === VILLAGE_KIND.field) ?? [], [state]);
  const readyFields = fields.filter(field => cropProgress(field, latestTimestamp).phase === 'ready');
  const openHarvest = (cell?: number) => {
    setOrderError(undefined);
    setHarvestView({ cell });
  };
  const canPlace = placing && placementReady && worker !== null && !unitMoving
    && (mode !== 'stadium' || (!!stadiumTeam && !!state?.supportsStadiums))
    && (mode !== 'field' || !placementVariety || (canPlant && !!state?.supportsSeededFields))
    && (expandCell !== undefined || structureCount < 13);

  const preparePlacement = (kind: VillagePlacementMode, options?: VillageBuildOptions) => {
    const { team, expandCell: existingCell, variety, point } = options ?? {};
    if (!placementReady || (existingCell === undefined && structureCount >= 13)
      || (kind === 'field' && variety && (!canPlant || !state?.supportsSeededFields))
      || (kind === 'stadium' && (!team || !state?.supportsStadiums))) return false;
    if (worker !== idleWorker) selectWorker(idleWorker);
    if (team) setStadiumTeam(team);
    setResidence(options?.residence ?? VILLAGE_KIND.home);
    chooseMode(kind);
    setPlacementVariety(variety);
    setExpandCell(existingCell);
    const area = kind === 'stadium' && state && active?.region
      ? (point ? chooseArenaSite(point, active.region, state) : undefined) ?? findArenaSite(active.region, state) : undefined;
    if (kind === 'stadium') {
      setPlacementDraft(area);
      if (!area) setNotice('Önerilebilecek bir alan bulunamadı. Satın aldığın bölgede uygun bir yer seç.');
    } else if (point && site && state) {
      const cell = villageCellAt(site, point);
      if (cell !== undefined && cell !== state.workers[idleWorker]?.to
        && villageReachableCells(state, idleWorker, time).has(cell)) {
        const [lng, lat] = villageCellCenter(site, cell);
        setPlacementDraft({ lng, lat });
      }
    }
    return { area };
  };

  const reachable = useMemo(() => state?.established && worker !== null && !unitMoving
    ? villageReachableCells(state, worker, time) : new Set<number>(), [state, worker, unitMoving, Math.floor(time)]);

  const targets = useMemo(() => {
    if (!state?.established || unavailable) return [];
    if (mode === 'remove') {
      return state.buildings.filter(building => building.kind !== VILLAGE_KIND.hall && !building.readyAt)
        .map(building => building.cell);
    }
    if (!unit || unitMoving || mode === 'move' || mode === 'build' || mode === 'stadium') return [];
    if (mode === 'field' || mode === 'home') {
      if (structureCount >= 13 || (mode === 'field' && state.buildings.filter(b => b.kind === VILLAGE_KIND.field).length >= 4)) {
        return [];
      }
      return Array.from(reachable).filter(cell => cell !== unit.to);
    }
    return state.buildings.filter(building => building.kind === VILLAGE_KIND.field
      && building.constructionReadyAt <= time
      && villageNeighbors(building.cell).some(cell => reachable.has(cell))
      && (mode === 'sow' ? !building.readyAt && canPlant : building.readyAt > 0 && building.readyAt <= latestTimestamp))
      .map(building => building.cell);
  }, [unit, state, unitMoving, mode, unavailable, reachable, time, latestTimestamp, canPlant, structureCount]);

  const locatePlacement = useCallback((point: VillagePoint): VillagePlacementPoint => {
    if (!state || !site || !canPlace) return { point, valid: false };
    if (mode === 'stadium') {
      const proposed = active?.region && chooseArenaSite(point, active.region, state);
      return proposed ? { point: proposed, valid: true } : { point, valid: false };
    }
    const cell = villageCellAt(site, point);
    if (cell === undefined) return { point, valid: false };
    const [lng, lat] = villageCellCenter(site, cell);
    return { point: { lng, lat }, cell, valid: targets.includes(cell) };
  }, [active?.region, canPlace, mode, state, site, targets]);

  const submit = (order: VillageOrder, message: string) => {
    if (!active || !client || !account || !window.ethereum || unavailable) return;
    const wallet = window.ethereum;
    setNotice(undefined);
    setOrderError(undefined);
    void transact(async () => {
      try {
        await client.orderVillage(wallet, account, active.id, order);
      } catch (failure) {
        if (activeRef.current === active) setOrderError(farmError(failure));
        throw failure;
      }
      await refreshVillage(client, active);
    }, () => {
      if (activeRef.current === active) {
        if (isVillagePlacementMode(order.mode)) {
          setMode(current => current === order.mode ? 'build' : current);
          setPlacementDraft(undefined);
          setPlacementVariety(undefined);
          setExpandCell(undefined);
        }
        if (order.mode === 'collect') {
          setHarvestView(undefined);
          farmAudio.playHarvest();
        }
        setNotice(message);
      }
    });
  };
  const collect = (cells: number[], replant: boolean) => {
    const picks = readyFields.filter(field => cells.includes(field.cell));
    if (!picks.length || picks.length !== cells.length || (replant && !canPlant) || !state?.supportsCollection) return;
    submit({ mode: 'collect', picks, replant },
      replant ? `${picks.length} ürün toplandı ve aynı çeşitler yeniden ekildi.` : `${picks.length} ürün toplandı.`);
  };
  const establish = () => {
    if (site && state && !state.established) submit({ mode: 'establish', site }, 'Köy kuruldu. Haritadan bir köylü seç.');
  };
  const dismissRemoval = () => {
    setRemovalCell(undefined);
    setRemovalArena(undefined);
    setNotice(undefined);
  };
  const confirmRemoval = () => {
    if (mode !== 'remove') return;
    if (removalArena && arenaAt(removalArena, state?.arenas)) {
      dismissRemoval();
      submit({ mode: 'removeArena', site: removalArena }, 'Stadyum kaldırıldı.');
    } else if (removalCell !== undefined && targets.includes(removalCell)) {
      dismissRemoval();
      submit({ mode: 'remove', cell: removalCell }, 'Yapı kaldırıldı.');
    }
  };
  const buildAt = (target: VillagePlacementPoint) => {
    if (!target.valid || !canPlace || worker === null) return;
    if (mode === 'stadium') {
      submit({ mode, worker, team: stadiumTeam, site: target.point, expandCell },
        expandCell === undefined ? 'Stadyum kuruldu.' : 'Stadyum tam boyuta taşındı.');
    } else if (mode === 'field' && target.cell !== undefined) {
      submit({ mode, worker, cell: target.cell, variety: placementVariety },
        placementVariety ? 'Köylü tarlayı kurup seçtiğin biberi ekecek.' : 'Tarla inşa emri verildi.');
    } else if (mode === 'home' && target.cell !== undefined) {
      submit({ mode, worker, cell: target.cell, residence }, `${RESIDENCES[residence].name} için inşa emri verildi.`);
    }
  };
  const confirmPlacement = () => {
    if (!placementDraft || !canPlace) return;
    const target = locatePlacement(placementDraft);
    if (target.valid) buildAt(target);
    else setOrderError('Bu alan artık uygun değil. Başka bir yer seç.');
  };
  const fieldSower = (cell: number) => {
    if (!state?.established || unavailable || !canPlant) return;
    const field = state.buildings.find(entry => entry.cell === cell && entry.kind === VILLAGE_KIND.field);
    if (!field || field.readyAt || field.constructionReadyAt > time) return;
    const neighbors = villageNeighbors(cell);
    const candidates = worker === null ? [0, 1] : [worker, 1 - worker];
    return candidates.find(index => {
      if (!state.workers[index] || state.workers[index].arrivesAt > time) return false;
      const reachable = villageReachableCells(state, index, time);
      return neighbors.some(neighbor => reachable.has(neighbor));
    });
  };
  const plantField = (cell: number, variety: PepperVariety) => {
    const sower = fieldSower(cell);
    if (sower === undefined) return false;
    if (sower !== worker) selectWorker(sower);
    submit({ mode: 'sow', worker: sower, cell, variety }, 'Ekim emri verildi.');
    return true;
  };
  const choosePoint = (point: VillagePoint, action?: VillageMapAction) => {
    if (!state || unavailable) return;
    const walkOnly = action === 'walk';
    if (walkOnly && !state.established) return;
    if (!state.established && active?.region) {
      const planned = chooseVillageSite(point, active.region);
      if (!planned) {
        setNotice('Köy alanının tamamı satın aldığın bölgeye sığmalı.');
        return;
      }
      setSession({ ...active, site: planned });
      setNotice('Köy merkezi seçildi. Kurmak için cüzdan onayı ver.');
      return;
    }
    if (!site) return;
    if (placing) {
      if (walkOnly) {
        chooseMode('build');
        return;
      }
      if (!canPlace) return;
      const target = locatePlacement(point);
      if (!target.valid) {
        setOrderError(mode === 'stadium'
          ? 'Stadyum burada sığmıyor. Kendi bölgen içinde, yapılardan uzak bir yer seç.'
          : 'Bu kareye inşa edilemiyor. İşaretli boş karelerden birini seç.');
        return;
      }
      setOrderError(undefined);
      setNotice(undefined);
      setPlacementDraft(target.point);
      if (action !== 'preview') buildAt(target);
      return;
    }
    const command = walkOnly ? 'move' : mode;
    if (command === 'remove') {
      const arena = arenaAt(point, state.arenas);
      setRemovalArena(arena);
      if (arena) {
        setRemovalCell(undefined);
        setNotice('Seçili stadyumun kaldırılmasını onayla.');
        return;
      }
    }
    const cell = villageCellAt(site, point);
    if (cell === undefined) {
      setNotice('Köy ızgarasının içinde bir kare seç.');
      return;
    }
    const building = state.buildings.find(entry => villageBuildingCells(entry).includes(cell));
    if (command === 'remove') {
      if (!building || !targets.includes(building.cell)) {
        setRemovalCell(undefined);
        setNotice('Kaldırmak için boş bir tarla, ev veya stadyum seç.');
      } else {
        setRemovalCell(building.cell);
        setNotice('Seçili yapının kaldırılmasını onayla.');
      }
      return;
    }
    if (!walkOnly && state.supportsCollection && building?.kind === VILLAGE_KIND.field && building.readyAt) {
      openHarvest(building.cell);
      return;
    }
    if (!walkOnly && (command === 'move' || command === 'build' || command === 'sow') && building?.kind === VILLAGE_KIND.field) {
      if (!building.readyAt) {
        setOrderError(undefined);
        onChooseFieldSeed(cell);
      } else if (building.constructionReadyAt > time) {
        setNotice('Köylü tarlayı kurup seçtiğin biberi ekecek.');
      } else if (building.readyAt > time) setNotice('Bu tarlada biber yetişiyor.');
      else chooseMode('harvest');
      return;
    }
    if ((!walkOnly && command === 'move' && worker === null && !building) || (command === 'build' && !building)) {
      onOpenBuildAt(point);
      return;
    }
    if (command === 'build') return;
    if (worker === null || !unit) {
      setNotice('Komut vermek için önce bir köylü seç.');
      return;
    }
    if (unitMoving) {
      setNotice('Köylü yolda. Başka bir köylü seçebilir veya varışını bekleyebilirsin.');
      return;
    }
    if (command === 'move') {
      if (building) {
        setNotice('Yürüyüş için boş bir kare seç.');
        return;
      }
      if (cell === unit.to) return;
      if (cell >= VILLAGE_WIDTH ** 2 || !reachable.has(cell)) {
        setNotice('Köylünün bu kareye ulaşabileceği açık bir yol yok.');
        return;
      }
      submit({ mode: command, worker, cell }, 'Yürüme emri verildi.');
      return;
    }
    if (!targets.includes(cell)) {
      setNotice('Bu komut için işaretli bir kare seç.');
      return;
    }
    if (command === 'harvest') {
      submit({ mode: command, worker, cell }, villageDistance(unit.to, cell) === 1
        ? 'Hasat tamamlandı.' : 'Köylü varınca hasat için tarlaya tekrar dokun.');
    }
  };

  const pointOrder = useRef(choosePoint);
  pointOrder.current = choosePoint;
  const onPoint = useCallback((point: VillagePoint, action?: VillageMapAction) => pointOrder.current(point, action), []);
  const confirmOrder = useRef(confirmPlacement);
  confirmOrder.current = confirmPlacement;
  const onConfirm = useCallback(() => confirmOrder.current(), []);
  const readyCells = readyFields.map(f => f.cell).join(',');
  const sceneTargets = targets.join(',');
  const scene = useMemo<VillageMapScene | undefined>(() => active && site
    ? {
        site, state, worker, mode, readyCells, workerMoving: unitMoving, targets: sceneTargets ? sceneTargets.split(',').map(Number) : [],
        placement: isVillagePlacementMode(mode)
          ? { kind: mode, team: stadiumTeam, residence, variety: placementVariety, draft: placementDraft, ready: canPlace, locate: locatePlacement, confirm: onConfirm }
          : undefined,
        onWorker: selectWorker, now,
      }
    : undefined, [active, site, state, worker, mode, unitMoving, sceneTargets, readyCells, selectWorker, now, canPlace, placementDraft,
      stadiumTeam, residence, placementVariety, locatePlacement, onConfirm]);
  return {
    active, state, site, error, orderError, scene, worker, mode, category, notice, busy, time,
    fields, readyFields, harvestView, openHarvest, closeHarvest: () => setHarvestView(undefined), collect,
    growthHours: (snapshot?.growthTime ?? 86400) / 3600,
    unavailable, canPlant, unitMoving, targets,
    open, visit, close, establish, selectWorker, chooseMode, chooseCategory, choosePoint, onPoint,
    placementReady, structureCount, preparePlacement, canPlace, placing,
    placementDraft, placementVariety, residence, confirmPlacement, expandingArena: expandCell !== undefined,
    canSowField: (cell: number) => fieldSower(cell) !== undefined, plantField,
    removalCell, removalArena, confirmRemoval, dismissRemoval,
  };
}

export type FarmVillageGame = ReturnType<typeof useFarmVillage>;
