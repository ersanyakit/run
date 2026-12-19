import { trackMapMotionForGlass } from './mapGlassBackdrop';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
import type { Feature, MultiPolygon, Point, Polygon } from 'geojson';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import mapSkyMotionUrl from '../assets/images/map-sky-motion.avif';
import mapSkyNightMotionUrl from '../assets/images/map-sky-night.avif';
import mapSkyNightUrl from '../assets/images/map-sky-night.webp';
import mapSkyUrl from '../assets/images/map-sky.webp';
import { Moon, Sun } from 'lucide-react';
import { MapCompass } from './MapCompass';
import { Footprints } from 'lucide-react';
import { StreetScene } from './StreetScene';
import { WorldArenas } from './WorldArenas';
import type { FarmClient, FarmSnapshot } from '../game/farmWeb3';
import { EXPLORER_ZOOM } from '../game/walking';
import type { PepperRun } from '../game/runPeppers';
import { PlayerWalk } from './PlayerWalk';
import { FarmVillageLayer } from './FarmVillageLayer';
import type { VillageMapAction, VillageMapScene } from '../game/useFarmVillage';
import { villageCoordinate, VILLAGE_WIDTH, type VillageArena, type VillagePoint } from '../game/village';
import { drawCropGround, getFruitBadge } from '../game/cropArt';
import { farmBoundsOverlap, getFarmGeometry, getFarmPolygon, getFarmPolygonBounds, getFarmPolygons, getFarmRegionBounds, getRegionFieldPolygon, pointInFarmPolygon, type FarmAreaSelection, type FarmPlacementPreview, type FarmPolygon, type FarmRegion } from '../game/farmFootprint';
import { farmOverviewPoint, getFarmOverviewAreas, registerFarmOverviewPattern, FARM_DETAIL_ZOOM, REGION_DETAIL_ZOOM, REGION_MODEL_MIN_ZOOM, FARM_OVERVIEW_AREAS, FARM_OVERVIEW_FILL, FARM_OVERVIEW_SOURCE, type FarmOverviewArea } from '../game/farmMapOverview';
import { CropModelLayer, type CropLayerPlot } from '../game/cropModelLayer';
import { PEPPERS, getCropStage, getPepperVariety } from '../game/peppers';
import {
  FarmPlot,
  LAND_TIERS,
  getPlotAreaM2,
  formatCompactPEPPER,
} from '../game/economy';
import {
  getPlotsMapKey,
} from '../game/mapStyle';
import {
  FIRST_ROAD_LAYER_ID,
  buildPokemonGoMapStyle,
  createPokemonGoGrassPattern,
  createPokemonGoWaterPattern,
} from '../game/pokemonGoStyle';
import {
  OtherPlayerFarm,
  type MapFilterMode,
  WORLD_HUBS,
  WorldHub,
  getFarmAtPoint,
} from '../game/worldMap';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

const MAP_PITCH = 68;
const MAP_MAX_PITCH = 74;
const FARM_INSPECTION_PITCH = 60;
const MAP_VERTICAL_FOV = 55;
const MAP_INITIAL_ZOOM = 16.3;
const MAP_INITIAL_BEARING = -16;
const MAP_MAX_ZOOM = EXPLORER_ZOOM;
const MAP_TILE_SIZE = 512;
const MERCATOR_MAX_LATITUDE = 85.05112878;
const INITIAL_HUB = WORLD_HUBS[0];

function getMapDockInset(container: HTMLElement): number {
  const workspace = container.closest('main');
  const dock = workspace?.querySelector('.farm-command-workspace > .farm-dock-tabs, .farm-village-mobile');
  const bounds = dock?.getBoundingClientRect();
  return bounds?.height ? Math.max(0, container.getBoundingClientRect().bottom - bounds.top) : 0;
}

function getMapHorizonY(map: maplibregl.Map): number {
  const height = map.getCanvas().clientHeight;
  const radians = Math.PI / 180;
  const cameraDistance = height / (2 * Math.tan(map.getVerticalFieldOfView() * radians / 2));
  // MapLibre clips distant Mercator tiles slightly before the geometric horizon.
  const horizonOffset = 0.85 * cameraDistance * Math.tan((90 - map.getPitch()) * radians);
  return Math.max(0, height / 2 - horizonOffset);
}

export interface FarmMapFocusTarget {
  arenaBounds?: [west: number, south: number, east: number, north: number];
  lat: number;
  lng: number;
  nonce: number;
  zoom?: number;
  pitch?: number;
  showOwnFarm?: boolean;
  areaM2?: number;
  region?: FarmRegion;
  keepCamera?: boolean;
  worldOverview?: boolean;
  village?: boolean;
}

interface WorldMapViewProps {
  plots: (FarmPlot | null)[];
  otherFarms: readonly OtherPlayerFarm[];
  filterMode: MapFilterMode;
  onFilterChange: (mode: MapFilterMode) => void;
  selectedSlot: number;
  selectedOtherFarm: OtherPlayerFarm | null;
  batchPreviews: FarmPlacementPreview[];
  pendingParcels: FarmAreaSelection['anchor'][];
  onRemoveBatchPreview: (preview: FarmPlacementPreview) => void;
  onSelectBatchPreview: (preview: FarmPlacementPreview) => void;
  focusTarget: FarmMapFocusTarget | null;
  client?: FarmClient;
  snapshot?: FarmSnapshot;
  walkingAllowed: boolean;
  villageMode: boolean;
  village?: VillageMapScene;
  onVillagePoint: (point: VillagePoint, action?: VillageMapAction) => void;
  onLocateVillage: () => void;
  onViewportChange?: (point: { lat: number; lng: number }) => void;
  compassTarget: HTMLDivElement | null;
  onSelectPlayerPlot: (slotIndex: number, anchor?: FarmAreaSelection['anchor']) => void;
  onSelectOtherFarm: (farm: OtherPlayerFarm) => void;
  onSelectEmptyMapCell: (anchor: FarmAreaSelection['anchor']) => void;
  onChooseFarmRegion: (preview: FarmPlacementPreview, signal: AbortSignal) => Promise<string | undefined>;
}

function cellToPolygonCoords(bounds: [[number, number], [number, number]], insetRatio = 0.08): [number, number][][] {
  const [[south, west], [north, east]] = bounds;
  const latPad = (north - south) * insetRatio;
  const lngPad = (east - west) * insetRatio;
  const s = south + latPad;
  const n = north - latPad;
  const w = west + lngPad;
  const e = east - lngPad;
  return [[
    [w, s],
    [e, s],
    [e, n],
    [w, n],
    [w, s],
  ]];
}

type GeoJsonPolygonFeature = Feature<Polygon | MultiPolygon, Record<string, string>>;

interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonPolygonFeature[];
}

function previewId({ location }: FarmPlacementPreview) {
  return location.region?.id ?? `${location.lng}:${location.lat}`;
}

function buildChiliPinHtml(
  label: string,
  pepperText: string,
  borderColor: string,
  isPlayer: boolean,
  isGolden: boolean,
  fertilized: boolean,
  fruitBadge?: string
): string {
  const safeLabel = label.replace(/[&<>]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character]!);
  const leafColor = fertilized ? '#86efac' : '#4ade80';
  const chiliColor = isGolden ? '#fbbf24' : '#ef4444';
  const chiliHighlight = isGolden ? '#fef08a' : '#fca5a5';
  const bgStyle = isPlayer
    ? 'background:linear-gradient(135deg,#15803d,#166534);border:2px solid #bef264;color:#ffffff;'
    : `background:rgba(15,28,24,0.92);border:2px solid ${borderColor};color:#ffffff;`;

  return `<div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;user-select:none;">
    ${isPlayer ? '' : `<svg width="28" height="24" viewBox="0 0 28 24" style="filter:drop-shadow(0 3px 4px rgba(0,0,0,0.35));margin-bottom:1px;" aria-hidden="true">
      <ellipse cx="14" cy="20" rx="9" ry="3" fill="rgba(0,0,0,0.28)" />
      <circle cx="9" cy="12" r="5" fill="${leafColor}" stroke="#14532d" stroke-width="1.2" />
      <circle cx="19" cy="12" r="5" fill="${leafColor}" stroke="#14532d" stroke-width="1.2" />
      <circle cx="14" cy="9" r="5.5" fill="${fertilized ? '#bbf7d0' : '#22c55e'}" stroke="#14532d" stroke-width="1.2" />
      <ellipse cx="11.5" cy="13" rx="2.1" ry="4" transform="rotate(-14 11.5 13)" fill="${chiliColor}" stroke="#7f1d1d" stroke-width="0.9" />
      <ellipse cx="16.5" cy="13" rx="2.1" ry="4" transform="rotate(14 16.5 13)" fill="${chiliColor}" stroke="#7f1d1d" stroke-width="0.9" />
      <circle cx="11" cy="11.5" r="0.7" fill="${chiliHighlight}" />
      <circle cx="16" cy="11.5" r="0.7" fill="${chiliHighlight}" />
    </svg>`}
    <div style="${bgStyle}display:flex;align-items:center;gap:4px;border-radius:8px;padding:2px 7px;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.32);">
      ${fruitBadge ? `<img src="${fruitBadge}" width="18" height="18" alt="" draggable="false" />` : ''}
      ${safeLabel}
    </div>
    ${pepperText ? `<div style="margin-top:1px;background:rgba(13,24,20,0.9);border:1px solid rgba(255,255,255,0.22);border-radius:5px;padding:0 5px;color:${
      isPlayer ? '#bef264' : '#fde047'
    };font-family:monospace;font-size:9px;font-weight:700;">
      ${pepperText}
    </div>` : ''}
  </div>`;
}

function WorldMapViewInner({
  plots,
  otherFarms,
  filterMode,
  onFilterChange,
  selectedSlot,
  selectedOtherFarm,
  batchPreviews,
  pendingParcels,
  onRemoveBatchPreview,
  onSelectBatchPreview,
  focusTarget,
  client, snapshot, walkingAllowed,
  villageMode,
  village,
  onVillagePoint,
  onLocateVillage,
  onViewportChange,
  compassTarget,
  onSelectPlayerPlot,
  onSelectOtherFarm,
  onSelectEmptyMapCell,
  onChooseFarmRegion,
}: WorldMapViewProps) {
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const skyRef = useRef<HTMLImageElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleLoadedRef = useRef<boolean>(false);
  const overviewKeyRef = useRef('');
  const overviewAreasRef = useRef<FarmOverviewArea[]>([]);
  const overviewFootprintsRef = useRef(new Map<string, FarmPolygon>());
  const markersRef = useRef(new Map<string, { marker: maplibregl.Marker; content: string; lng: number; lat: number }>());
  const cropFrameRef = useRef(0);
  const cropModelsRef = useRef<CropModelLayer | null>(null);
  const cropLayerKeysRef = useRef(new Map<string, string>());
  const detailKeyRef = useRef('');
  const selectionMarkersRef = useRef<maplibregl.Marker[]>([]);
  const searchTrigger = useRef<HTMLElement | null>(null);

  const [streetSites, setStreetSites] = useState<VillageArena[]>([]);
  const pepperRun = useRef<PepperRun | undefined>(undefined);
  const [walking, setWalking] = useState(false);
  const walkingRef = useRef(false);
  walkingRef.current = walking && walkingAllowed;
  useEffect(() => { if (!walkingAllowed) setWalking(false); }, [walkingAllowed]);
  const [compassMap, setCompassMap] = useState<maplibregl.Map | null>(null);
  const [loadedStyle, setLoadedStyle] = useState<{ map: maplibregl.Map; revision: number }>();
  const styleRevision = loadedStyle?.map === compassMap ? loadedStyle.revision : 0;
  const isVillageMapReady = useCallback((map: maplibregl.Map) =>
    mapRef.current === map && styleLoadedRef.current && !!map.getSource('claimed-farms'), []);
  const [isRegionSearchOpen, setIsRegionSearchOpen] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [nightMode, setNightMode] = useState(false);
  const SkyIcon = nightMode ? Moon : Sun;

  useEffect(() => {
    if (!compassMap || !onViewportChange) return;
    const reportCenter = () => {
      if (walkingRef.current) return;
      const { lat, lng } = compassMap.getCenter().wrap();
      onViewportChange({ lat, lng });
    };
    reportCenter();
    compassMap.on('moveend', reportCenter);
    return () => { compassMap.off('moveend', reportCenter); };
  }, [compassMap, onViewportChange]);

  const plotsRef = useRef(plots);
  const otherFarmsRef = useRef(otherFarms);
  const batchInteraction = useRef({ batchPreviews, onRemoveBatchPreview, onSelectBatchPreview });
  const filterModeRef = useRef(filterMode);
  const onSelectPlayerPlotRef = useRef(onSelectPlayerPlot);
  const onSelectOtherFarmRef = useRef(onSelectOtherFarm);
  const onSelectEmptyMapCellRef = useRef(onSelectEmptyMapCell);
  const villageInteraction = useRef({ villageMode, onVillagePoint });

  plotsRef.current = plots;
  otherFarmsRef.current = otherFarms;
  batchInteraction.current = { batchPreviews, onRemoveBatchPreview, onSelectBatchPreview };
  filterModeRef.current = filterMode;
  onSelectPlayerPlotRef.current = onSelectPlayerPlot;
  onSelectOtherFarmRef.current = onSelectOtherFarm;
  onSelectEmptyMapCellRef.current = onSelectEmptyMapCell;
  villageInteraction.current = { villageMode, onVillagePoint };

  const otherFarmsKey = otherFarms.map(farm => `${farm.id}:${farm.ownerAddress}`).join('|');
  const plotsMapKey = useMemo(() => getPlotsMapKey(plots), [plots]);
  const farmLocationsKey = useMemo(() => plots.map(plot => {
    if (!plot?.geo) return '';
    const { lng, lat, footprint, region } = plot.geo;
    return `${plot.slotIndex}:${lng}:${lat}:${getPlotAreaM2(plot)}:${region?.id ?? footprint?.map(ring => ring.join(';')).join('/') ?? ''}`;
  }).join('|'), [plots]);
  const farmLabelsKey = useMemo(() => plots.map(plot => plot
    ? `${plot.slotIndex}:${getPepperVariety(plot.pepperVariety)}:${formatCompactPEPPER(plot.stakedPepper)}`
    : '').join('|'), [plots]);

  const syncFarmSources = (map: maplibregl.Map) => {
    if (!styleLoadedRef.current) return;
    const mode = filterModeRef.current;
    const features: GeoJsonPolygonFeature[] = [];
    const points: Feature<Point>[] = [];
    const footprints = new Map<string, FarmPolygon>();

    if (mode === 'all' || mode === 'others') {
      for (const farm of otherFarmsRef.current) {
        const tier = LAND_TIERS[farm.tierId];
        const geometry = getFarmGeometry(farm, farm.areaM2 ?? tier.areaM2);
        const key = `other:${farm.id}`;
        if (geometry.type === 'Polygon') {
          footprints.set(key, geometry.coordinates);
          points.push(farmOverviewPoint(key, farm.lng, farm.lat, geometry.coordinates));
        }
        features.push({
          type: 'Feature',
          id: key,
          properties: {
            fillColor: '#784122',
            borderColor: tier.accentHex,
            ...(farm.region ? { region: farm.region.id, ownership: 'other' } : {}),
          },
          geometry,
        });
      }
    }

    if (mode === 'all' || mode === 'mine') {
      for (const plot of plotsRef.current) {
        if (!plot || !plot.geo) continue;
        const geometry = getFarmGeometry(plot.geo, getPlotAreaM2(plot));
        const key = `owned:${plot.slotIndex}`;
        if (geometry.type === 'Polygon') {
          footprints.set(key, geometry.coordinates);
          points.push(farmOverviewPoint(key, plot.geo.lng, plot.geo.lat, geometry.coordinates));
        }
        features.push({
          type: 'Feature',
          id: key,
          properties: {
            fillColor: '#715b41',
            borderColor: '#706344',
            ...(plot.geo.region ? { region: plot.geo.region.id, ownership: 'mine' } : {}),
          },
          geometry,
        });
      }
    }

    const src = map.getSource('claimed-farms') as maplibregl.GeoJSONSource | undefined;
    src?.setData({ type: 'FeatureCollection', features });
    overviewFootprintsRef.current = footprints;
    overviewKeyRef.current = '';
    overviewAreasRef.current = [];
    map.getSource<maplibregl.GeoJSONSource>(FARM_OVERVIEW_AREAS)?.setData({ type: 'FeatureCollection', features: [] });
    map.getSource<maplibregl.GeoJSONSource>(FARM_OVERVIEW_SOURCE)?.setData({ type: 'FeatureCollection', features: points });
  };

  const clearFarmMarkers = () => {
    for (const { marker } of markersRef.current.values()) marker.remove();
    markersRef.current.clear();
  };

  const nearbyFarms = (map: maplibregl.Map, margin: number) => {
    const canvas = map.getCanvas();
    const { clientWidth, clientHeight } = canvas;
    const horizon = getMapHorizonY(map);
    const view = map.getBounds();
    const nearViewport = ({ lng, lat }: { lng: number; lat: number }) => {
      const { x, y } = map.project([lng, lat]);
      return x >= -margin && x <= clientWidth + margin && y >= horizon - margin && y <= clientHeight + margin;
    };
    const plotNearViewport = (plot: FarmPlot | null) => {
      if (!plot?.geo) return false;
      // At high pitch, all four corners of a province can be behind the camera.
      if (plot.geo.region) return farmBoundsOverlap(getFarmRegionBounds(plot.geo.region),
        [[view.getSouth(), view.getWest()], [view.getNorth(), view.getEast()]]);
      const bounds = getFarmPolygonBounds(plot.geo.footprint ?? getFarmPolygon(plot.geo, getPlotAreaM2(plot)));
      const [[south, west], [north, east]] = bounds;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [lng, lat] of [[west, south], [west, north], [east, south], [east, north]]) {
        const { x, y } = map.project([lng, lat]);
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      return maxX >= -margin && minX <= clientWidth + margin
        && maxY >= horizon - margin && minY <= clientHeight + margin;
    };
    const mode = filterModeRef.current;
    return {
      otherFarms: mode === 'mine' ? [] : otherFarmsRef.current.filter(nearViewport),
      ownedPlots: mode === 'others' ? [] : plotsRef.current.filter(plotNearViewport),
    };
  };

  const hasRegionFootprintPlot = () =>
    plotsRef.current.some(plot => !!plot?.geo?.region) || otherFarmsRef.current.some(farm => !!farm.region);

  const syncFarmMarkers = (map: maplibregl.Map) => {
    const detailZoom = map.getZoom() >= FARM_DETAIL_ZOOM;
    // Region purchases must stay findable when zoomed out to the whole region:
    // keep their pin visible below detail zoom, unlike regular plots.
    if (!detailZoom && !hasRegionFootprintPlot()) {
      clearFarmMarkers();
      return;
    }

    const { ownedPlots, otherFarms } = nearbyFarms(map, 64);
    const markers = markersRef.current;
    const visible = new Set<string>();
    const showMarker = (
      id: string, location: { lng: number; lat: number }, label: string, content: string,
      render: () => string, onSelect: () => void, offset?: [number, number],
    ) => {
      visible.add(id);
      const current = markers.get(id);
      if (current) {
        if (current.lat !== location.lat || current.lng !== location.lng) {
          current.marker.setLngLat(location);
          current.lat = location.lat;
          current.lng = location.lng;
        }
        if (current.content !== content) {
          const button = current.marker.getElement();
          button.setAttribute('aria-label', label);
          button.innerHTML = render();
          current.content = content;
        }
        return;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pepper-osm-badge';
      button.setAttribute('aria-label', label);
      button.style.cssText = 'border:0;background:transparent;padding:0';
      button.innerHTML = render();
      button.addEventListener('click', event => {
        event.stopPropagation();
        onSelect();
      });
      const marker = new maplibregl.Marker({ element: button, anchor: 'bottom', offset })
        .setLngLat(location)
        .addTo(map);
      markers.set(id, { marker, content, lng: location.lng, lat: location.lat });
    };

    for (const farm of otherFarms) {
      if (!detailZoom && !farm.region) continue;
      const pepperText = farm.stakedPepper ? `${formatCompactPEPPER(farm.stakedPepper)} PEPPER` : '';
      const caption = `${farm.regionName} · ${farm.ownerTag}`;
      const color = LAND_TIERS[farm.tierId].accentHex;
      showMarker(`other:${farm.id}`, farm, `${farm.regionName} · sahip ${farm.ownerTag}`,
        `${caption}:${pepperText}:${farm.tierId}:${farm.fertilized}`,
        () => buildChiliPinHtml(caption, pepperText, color, false, farm.tierId === 'golden', farm.fertilized),
        () => onSelectOtherFarmRef.current(farm));
    }

    for (const plot of ownedPlots) {
      if (!plot?.geo) continue;
      if (!detailZoom && !plot.geo.region) continue;
      const slot = plot.slotIndex;
      const variety = getPepperVariety(plot.pepperVariety);
      const name = PEPPERS[variety].name;
      const staked = plot.stakedPepper > 0 ? `${formatCompactPEPPER(plot.stakedPepper)} PEPPER` : '';
      showMarker(`owned:${slot}`, plot.geo, `Your plot #${slot + 1}: ${name}`, `${variety}:${staked}`,
        () => buildChiliPinHtml(`#${slot + 1} · ${name}`, staked, '#bef264', true, plot.tierId === 'golden',
          plot.fertilizerHoursRemaining > 0, getFruitBadge(variety)),
        () => onSelectPlayerPlotRef.current(slot), [0, -30]);
    }

    for (const [id, { marker }] of markers) {
      if (visible.has(id)) continue;
      marker.remove();
      markers.delete(id);
    }
    updateHorizonMarkerVisibility(map);
  };

  const cancelCropDraws = () => {
    cancelAnimationFrame(cropFrameRef.current);
    cropFrameRef.current = 0;
  };

  const syncFarmDetails = (map: maplibregl.Map) => {
    if (!styleLoadedRef.current || map.isMoving()) return;
    const { ownedPlots } = nearbyFarms(map, 256);
    const zoom = map.getZoom();
    const detailedPlots = villageInteraction.current.villageMode ? [] : ownedPlots.filter(plot =>
      plot?.geo && (plot.geo.region ? zoom >= REGION_MODEL_MIN_ZOOM : zoom >= FARM_DETAIL_ZOOM));
    const view = map.getBounds();
    const cropDetails = detailedPlots.flatMap(plot => {
      if (!plot?.geo) return [];
      // A purchased region is one field over its whole area.
      const areaM2 = getPlotAreaM2(plot);
      const footprint = plot.geo.region ? getRegionFieldPolygon(plot.geo.region) : plot.geo.footprint;
      const boundary = footprint ?? getFarmPolygon(plot.geo, areaM2);
      let bounds = plot.geo.region ? getFarmRegionBounds(plot.geo.region) : getFarmPolygonBounds(boundary);
      const overviewZoom = plot.geo.region && zoom < REGION_DETAIL_ZOOM ? Math.floor(zoom) : undefined;
      if (overviewZoom !== undefined) {
        const [[south, west], [north, east]] = bounds;
        const widthDegrees = Math.max(east - west, (north - south) / Math.cos(plot.geo.lat * Math.PI / 180));
        if (widthDegrees / 360 * MAP_TILE_SIZE * 2 ** zoom < 32) return [];
      }
      if (plot.geo.region) {
        // Texture only the visible part of the region at pepper scale, rounded
        // outward so small pans reuse the same raster. Once the whole field
        // fits the padded view this settles on the footprint bounds.
        const step = 0.002 * 2 ** (REGION_DETAIL_ZOOM - Math.floor(zoom));
        const padLat = (view.getNorth() - view.getSouth()) * 0.3;
        const padLng = (view.getEast() - view.getWest()) * 0.3;
        const south = Math.max(bounds[0][0], Math.floor((view.getSouth() - padLat) / step) * step);
        const west = Math.max(bounds[0][1], Math.floor((view.getWest() - padLng) / step) * step);
        const north = Math.min(bounds[1][0], Math.ceil((view.getNorth() + padLat) / step) * step);
        const east = Math.min(bounds[1][1], Math.ceil((view.getEast() + padLng) / step) * step);
        if (south >= north || west >= east) return [];
        bounds = [[south, west], [north, east]];
      }
      const cell = {
        cellId: plot.geo.cellId,
        centerLat: plot.geo.lat,
        centerLng: plot.geo.lng,
        bounds,
      };
      const variety = getPepperVariety(plot.pepperVariety);
      const stage = getCropStage(plot);
      const layerId = `farm-crop-${plot.slotIndex}`;
      const regionBounds = bounds[0][0].toFixed(5) + ',' + bounds[0][1].toFixed(5) + ','
        + bounds[1][0].toFixed(5) + ',' + bounds[1][1].toFixed(5);
      const layoutKey = `${layerId}:${cell.centerLat}:${cell.centerLng}:${areaM2}:${overviewZoom ?? 'detail'}:${plot.geo.region ? `${plot.geo.region.id}@${regionBounds}` : footprint?.map(ring => ring.join(';')).join('/') ?? ''}`;
      const groundStage = stage.level === 12 ? 12 : Math.min(stage.level, 3);
      return [{
        boundary, cell, layerId, imageKey: `${layoutKey}:${groundStage}`,
        layerMinZoom: plot.geo.region ? REGION_DETAIL_ZOOM : FARM_DETAIL_ZOOM,
        crop: { cell, footprint, areaM2, variety, stage, slot: plot.slotIndex, layoutKey, overviewZoom } satisfies CropLayerPlot,
      }];
    });
    const detailKey = cropDetails.map(({ crop, imageKey }) => `${imageKey}:${crop.variety}:${crop.stage.level}`).join('|');
    if (detailKeyRef.current === detailKey) return;
    detailKeyRef.current = detailKey;
    cancelCropDraws();

    const shownCropLayers = new Set<string>();
    const drawGround: (() => void)[] = [];
    for (const detail of cropDetails) {
      if (detail.crop.overviewZoom !== undefined) continue;
      const { boundary, cell, layerId, imageKey, layerMinZoom } = detail;
      shownCropLayers.add(layerId);
      if (cropLayerKeysRef.current.get(layerId) === imageKey) continue;
      drawGround.push(() => {
        const [[sw, se, ne, nw]] = cellToPolygonCoords(cell.bounds, 0);
        const coordinates: [[number, number], [number, number], [number, number], [number, number]] = [nw, ne, se, sw];
        if (!map.getSource(layerId)) {
          map.addSource(layerId, { type: 'image', coordinates });
          map.addLayer({
            id: layerId,
            type: 'raster',
            source: layerId,
            minzoom: layerMinZoom,
            paint: { 'raster-fade-duration': 0 },
          }, map.getLayer(FIRST_ROAD_LAYER_ID) ? FIRST_ROAD_LAYER_ID : undefined);
        } else {
          map.setLayerZoomRange(layerId, layerMinZoom, 24);
        }
        map.getSource<maplibregl.ImageSource>(layerId)?.updateImage({ image: drawCropGround(detail.crop, boundary), coordinates });
        cropLayerKeysRef.current.set(layerId, imageKey);
      });
    }

    for (const layerId of cropLayerKeysRef.current.keys()) {
      if (shownCropLayers.has(layerId)) continue;
      map.removeLayer(layerId);
      map.removeSource(layerId);
      cropLayerKeysRef.current.delete(layerId);
    }

    cropModelsRef.current?.syncPlots(cropDetails.map(detail => detail.crop));
    // Let map pins paint, then update at most one ground texture per frame.
    let next = 0;
    const drawNext = () => {
      drawGround[next++]();
      cropFrameRef.current = next < drawGround.length ? requestAnimationFrame(drawNext) : 0;
    };
    if (drawGround.length) cropFrameRef.current = requestAnimationFrame(() => {
      cropFrameRef.current = requestAnimationFrame(drawNext);
    });
  };

  const updateHorizonMarkerVisibility = (map: maplibregl.Map) => {
    const h = map.getContainer().clientHeight || 700;
    const horizonCutoff = getMapHorizonY(map);
    for (const { marker: m } of markersRef.current.values()) {
      const el = m.getElement();
      const pt = map.project(m.getLngLat());
      const hidden = pt.y < horizonCutoff || pt.y > h + 40;
      const visibility = hidden ? 'hidden' : 'visible';
      if (el.style.visibility !== visibility) el.style.visibility = visibility;
    }
  };

  // 1. Mount 2.5D MapLibre Map ONCE (never re-created on drag or 1Hz ticks)
  useEffect(() => {
    const container = mapDivRef.current;
    if (!container || mapRef.current) return;
    const mapSurface = container.parentElement;

    const measureWorldViewport = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      const visibleHeight = Math.max(1, height - getMapDockInset(container));
      return {
        width,
        height,
        zoom: Math.max(-2, Math.log2(Math.min(width, visibleHeight) / MAP_TILE_SIZE)),
        oceanZoom: Math.log2(Math.max(width, height) / MAP_TILE_SIZE),
      };
    };
    let worldViewport = measureWorldViewport();

    const map = new maplibregl.Map({
      container,
      style: buildPokemonGoMapStyle(),
      center: [INITIAL_HUB.lng, INITIAL_HUB.lat],
      zoom: MAP_INITIAL_ZOOM,
      minZoom: worldViewport.zoom,
      maxZoom: MAP_MAX_ZOOM,
      renderWorldCopies: false,
      trackResize: false,
      transformConstrain: (center, requestedZoom) => {
        const zoom = walkingRef.current
          ? EXPLORER_ZOOM
          : Math.max(worldViewport.zoom, Math.min(MAP_MAX_ZOOM, requestedZoom));
        const worldSize = MAP_TILE_SIZE * 2 ** zoom;
        const edgeX = Math.min(0.5, worldViewport.width / (2 * worldSize));
        const edgeY = Math.min(0.5, worldViewport.height / (2 * worldSize));
        const lat = Math.max(-MERCATOR_MAX_LATITUDE, Math.min(MERCATOR_MAX_LATITUDE, center.lat));
        const { x, y } = maplibregl.MercatorCoordinate.fromLngLat([center.lng, lat]);
        const boundedX = Math.max(edgeX, Math.min(1 - edgeX, x));
        const boundedY = Math.max(edgeY, Math.min(1 - edgeY, y));
        return { center: new maplibregl.MercatorCoordinate(boundedX, boundedY, 0).toLngLat(), zoom };
      },
      pitch: MAP_PITCH,
      maxPitch: MAP_MAX_PITCH,
      bearing: MAP_INITIAL_BEARING,
      doubleClickZoom: false,
      attributionControl: false,
      maxTileCacheSize: 96,
      pixelRatio: Math.min(window.devicePixelRatio, window.matchMedia('(pointer: coarse)').matches ? 1.25 : 1.5),
    });

    mapRef.current = map;
    map.setVerticalFieldOfView(MAP_VERTICAL_FOV);
    const syncWorldBackdrop = () => {
      mapSurface?.toggleAttribute('data-world-ocean', map.getZoom() <= worldViewport.oceanZoom + 0.5);
    };
    map.on('zoom', syncWorldBackdrop);
    const detachGlassMotion = trackMapMotionForGlass(map);
    const syncSky = () => {
      const horizon = `${Math.ceil(getMapHorizonY(map))}px`;
      if (skyRef.current) skyRef.current.style.height = horizon;
      mapSurface?.style.setProperty('--farm-map-horizon', horizon);
    };
    syncSky();
    map.on('pitch', syncSky);
    map.on('resize', syncSky);

    const overviewClusterAt = ({ lng, lat }: { lng: number; lat: number }) => {
      if (Math.abs(lng) > 180) return;
      return overviewAreasRef.current.find(area =>
        area.properties && pointInFarmPolygon(lng, lat, area.geometry.coordinates),
      )?.properties;
    };
    const canvas = map.getCanvas();
    map.on('mousemove', e => {
      if (map.isMoving()) return;
      const overCluster = map.getZoom() < FARM_DETAIL_ZOOM && e.point.y >= getMapHorizonY(map) && overviewClusterAt(e.lngLat);
      const cursor = overCluster ? 'pointer' : '';
      if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    });
    map.on('mouseout', () => { canvas.style.cursor = ''; });

    let overviewFrame = 0;
    const scheduleOverviewAreas = () => {
      if (overviewFrame || map.isMoving() || map.getZoom() >= FARM_DETAIL_ZOOM || !styleLoadedRef.current) return;
      overviewFrame = requestAnimationFrame(() => {
        overviewFrame = 0;
        if (map.isMoving() || map.getZoom() >= FARM_DETAIL_ZOOM || !map.isSourceLoaded(FARM_OVERVIEW_SOURCE)) return;
        const features = getFarmOverviewAreas(map, overviewFootprintsRef.current);
        const key = JSON.stringify(features);
        if (key === overviewKeyRef.current) return;
        overviewKeyRef.current = key;
        overviewAreasRef.current = features;
        map.getSource<maplibregl.GeoJSONSource>(FARM_OVERVIEW_AREAS)?.setData({ type: 'FeatureCollection', features });
      });
    };
    map.on('sourcedata', event => {
      if (event.sourceId === FARM_OVERVIEW_SOURCE && event.isSourceLoaded) scheduleOverviewAreas();
    });

    const onStyleLoad = () => {
      if (mapRef.current !== map) return;
      styleLoadedRef.current = true;
      if (map.getSource('openmaptiles')) map.setSourceTileLodParams(7, 2.25, 'openmaptiles');
      registerFarmOverviewPattern(map);
      cancelCropDraws();
      cropLayerKeysRef.current.clear();
      detailKeyRef.current = '';
      const cropModels = new CropModelLayer();
      if (map.getLayer(cropModels.id)) map.removeLayer(cropModels.id);
      map.addLayer(cropModels);
      cropModelsRef.current = cropModels;

      // Register seamless watercolor meadow grass & cobalt water patterns
      if (!map.hasImage('pg-grass')) {
        map.addImage('pg-grass', createPokemonGoGrassPattern());
      }
      if (!map.hasImage('pg-water')) {
        map.addImage('pg-water', createPokemonGoWaterPattern());
      }
      if (map.getLayer('land-base')) {
        map.setPaintProperty('land-base', 'background-pattern', 'pg-grass');
      }
      if (map.getLayer('water-fill')) {
        map.setPaintProperty('water-fill', 'fill-pattern', 'pg-water');
      }

      syncFarmSources(map);
      syncFarmDetails(map);
      setLoadedStyle(previous => ({ map, revision: (previous?.revision ?? 0) + 1 }));
    };
    map.on('style.load', onStyleLoad);

    let lastMarkerVisibilityUpdate = -Infinity;
    map.on('movestart', () => {
      if (!cropFrameRef.current) return;
      cancelCropDraws();
      detailKeyRef.current = '';
    });
    map.on('move', () => {
      if (walkingRef.current || !markersRef.current.size) return;
      if (map.getZoom() < FARM_DETAIL_ZOOM && !hasRegionFootprintPlot()) {
        clearFarmMarkers();
        return;
      }
      const now = performance.now();
      if (now - lastMarkerVisibilityUpdate >= 100) {
        lastMarkerVisibilityUpdate = now;
        updateHorizonMarkerVisibility(map);
      }
    });

    map.on('moveend', () => {
      if (walkingRef.current) return;
      syncFarmMarkers(map);
      syncFarmDetails(map);
      scheduleOverviewAreas();
    });
    map.on('zoomend', () => {
      if (Math.abs(map.getZoom() - worldViewport.zoom) < 0.001 && (map.getPitch() !== 0 || map.getBearing() !== 0)) {
        map.jumpTo({ pitch: 0, bearing: 0 });
      }
    });

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      if (walkingRef.current) return;
      if (e.point.y < getMapHorizonY(map)) return;
      const { lat, lng } = e.lngLat;
      if (villageInteraction.current.villageMode) {
        const input = e.originalEvent as MouseEvent & {
          pointerType?: string; sourceCapabilities?: { firesTouchEvents?: boolean };
        };
        const touch = input.pointerType === 'touch' || input.pointerType === 'pen'
          || !!input.sourceCapabilities?.firesTouchEvents
          || window.matchMedia('(pointer: coarse)').matches;
        villageInteraction.current.onVillagePoint({ lat, lng }, touch ? 'preview' : undefined);
        return;
      }
      if (Math.abs(lat) > MERCATOR_MAX_LATITUDE || Math.abs(lng) > 180) return;
      const { plot, rival } = getFarmAtPoint(lat, lng, plotsRef.current, otherFarmsRef.current);
      if (plot) {
        onSelectPlayerPlotRef.current(plot.slotIndex, { lat, lng });
        return;
      }
      if (rival) {
        onSelectOtherFarmRef.current(rival);
        return;
      }
      const batch = batchInteraction.current;
      let chosen = batch.batchPreviews.find(block => getFarmPolygons(block.location, block.areaM2)
        .some(polygon => pointInFarmPolygon(lng, lat, polygon)));
      if (!chosen && batch.batchPreviews.length && styleLoadedRef.current) {
        const border = map.queryRenderedFeatures(e.point, { layers: ['selection-ring-casing'] })
          .find(feature => feature.properties.mode === 'preview');
        if (border) chosen = batch.batchPreviews.find(preview => previewId(preview) === border.properties.previewId);
      }
      if (chosen) {
        batch.onSelectBatchPreview(chosen);
        return;
      }
      if (styleLoadedRef.current && map.getZoom() < FARM_DETAIL_ZOOM) {
        const cluster = overviewClusterAt(e.lngLat);
        if (cluster) {
          const { clusterId, lng, lat } = cluster;
          const source = map.getSource<maplibregl.GeoJSONSource>(FARM_OVERVIEW_SOURCE);
          void source?.getClusterExpansionZoom(clusterId).then(zoom => {
            if (mapRef.current !== map || map.getZoom() >= FARM_DETAIL_ZOOM) return;
            map.easeTo({
              center: [lng, lat],
              zoom: Math.min(FARM_DETAIL_ZOOM, zoom),
              duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450,
            });
          }).catch(() => { /* The cluster may have changed with the farm filter. */ });
          return;
        }
      }
      onSelectEmptyMapCellRef.current({ lat, lng });
    });

    const ro = new ResizeObserver(() => {
      const atWorldView = Math.abs(map.getZoom() - worldViewport.zoom) < 0.001;
      const nextViewport = measureWorldViewport();
      const needsFit = nextViewport.zoom !== worldViewport.zoom;
      worldViewport = nextViewport;
      map.resize();
      if (map.getMinZoom() !== worldViewport.zoom) map.setMinZoom(worldViewport.zoom);
      if (atWorldView && needsFit) map.jumpTo({ zoom: worldViewport.zoom, pitch: 0, bearing: 0 });
      syncWorldBackdrop();
    });
    ro.observe(container);

    syncFarmMarkers(map);
    setCompassMap(map);

    return () => {
      map.off('style.load', onStyleLoad);
      styleLoadedRef.current = false;
      mapRef.current = null;
      cancelAnimationFrame(overviewFrame);
      ro.disconnect();
      mapSurface?.removeAttribute('data-world-ocean');
      mapSurface?.style.removeProperty('--farm-map-horizon');
      clearFarmMarkers();
      cancelCropDraws();
      detailKeyRef.current = '';
      selectionMarkersRef.current.forEach(marker => marker.remove());
      selectionMarkersRef.current = [];
      cropLayerKeysRef.current.clear();
      cropModelsRef.current = null;
      detachGlassMotion();
      map.remove();
    };
  }, []);

  useEffect(() => {
    if (!compassMap || !villageMode) return;
    const walk = (event: maplibregl.MapMouseEvent) => {
      if (!walkingRef.current && event.point.y >= getMapHorizonY(compassMap)) {
        villageInteraction.current.onVillagePoint(event.lngLat, 'walk');
      }
    };
    compassMap.on('contextmenu', walk);
    return () => { compassMap.off('contextmenu', walk); };
  }, [compassMap, villageMode]);

  useEffect(() => {
    if (!compassMap || !pendingParcels.length) return;
    const markers = pendingParcels.map(anchor => {
      const element = document.createElement('div');
      element.className = 'farm-parcel-pending';
      element.setAttribute('aria-hidden', 'true');
      return new maplibregl.Marker({ element }).setLngLat([anchor.lng, anchor.lat]).addTo(compassMap);
    });
    return () => markers.forEach(marker => marker.remove());
  }, [compassMap, pendingParcels]);

  // 2. Smooth 2.5D camera fly when focusTarget updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    if (focusTarget.showOwnFarm && filterModeRef.current === 'others') onFilterChange('all');
    if (focusTarget.keepCamera) return;
    const container = map.getContainer();
    const dockInset = getMapDockInset(container);
    const visibleHeight = Math.max(64, container.clientHeight - dockInset);
    if (focusTarget.arenaBounds) {
      const [west, south, east, north] = focusTarget.arenaBounds;
      map.fitBounds([[west, south], [east, north]], {
        padding: { top: Math.min(68, visibleHeight * 0.2), bottom: dockInset + 22, left: 22, right: 22 },
        pitch: 0, bearing: 0, maxZoom: MAP_MAX_ZOOM,
        duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650,
      });
      return;
    }
    if (focusTarget.village) {
      map.resize();
      const northWest = villageCoordinate(focusTarget, -1, -1);
      const southEast = villageCoordinate(focusTarget, VILLAGE_WIDTH, VILLAGE_WIDTH);
      map.fitBounds([[northWest[0], southEast[1]], [southEast[0], northWest[1]]], {
        padding: { top: Math.min(52, visibleHeight * 0.22), bottom: dockInset + Math.min(24, visibleHeight * 0.12), left: 20, right: 20 },
        pitch: 0, bearing: 0, maxZoom: 20,
        duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650,
      });
      return;
    }
    if (focusTarget.worldOverview) {
      map.easeTo({
        center: [0, 0],
        zoom: map.getMinZoom(),
        bearing: 0,
        pitch: 0,
        padding: { top: 0, right: 0, bottom: dockInset, left: 0 },
        duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500,
      });
      return;
    }
    const viewport = container.getBoundingClientRect();
    const panel = document.getElementById('parcel-controls')?.getBoundingClientRect();
    const isMobile = viewport.width < 1024;
    const panelVisible = panel && panel.width > 0 && panel.height > 0;
    const panelRight = panelVisible ? panel.right - viewport.left : 0;
    const sheetHeight = panelVisible ? viewport.bottom - panel.top : 0;
    const hudBottom = document.querySelector('.farm-hud')?.getBoundingClientRect().bottom ?? viewport.top;
    const visibleTop = Math.max(36, hudBottom - viewport.top + 12);
    const sheetPadding = sheetHeight + 70;
    const sideOffset = isMobile ? 0 : Math.round(panelRight / 2);
    const verticalOffset = isMobile && panelVisible ? Math.round((visibleTop - sheetPadding) / 2) : 0;
    if (focusTarget.region) {
      const [[south, west], [north, east]] = getFarmRegionBounds(focusTarget.region);
      const top = Math.min(viewport.height * 0.3, visibleTop);
      const bottom = isMobile && panelVisible ? Math.min(sheetPadding, viewport.height - top - 64) : dockInset + 32;
      const left = !isMobile && panelVisible ? panelRight + 24 : 32;
      map.fitBounds([[west, south], [east, north]], {
        padding: { top, bottom, left, right: 32 },
        maxZoom: 17,
        bearing: 0,
        pitch: focusTarget.showOwnFarm ? 36 : 0,
        linear: true,
        duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650,
      });
      return;
    }
    const scaledZoom = focusTarget.areaM2
      ? Math.max(FARM_DETAIL_ZOOM, Math.min(18.2, 17.4 - 0.5 * Math.log2(focusTarget.areaM2 / 1000)))
      : undefined;
    map.easeTo({
      center: [focusTarget.lng, focusTarget.lat],
      offset: [sideOffset, verticalOffset],
      padding: { top: 0, right: 0, bottom: dockInset, left: 0 },
      zoom: focusTarget.zoom ?? scaledZoom ?? (focusTarget.showOwnFarm ? 17 : 16.3),
      pitch: focusTarget.pitch ?? (focusTarget.showOwnFarm ? (isMobile ? 44 : FARM_INSPECTION_PITCH) : focusTarget.areaM2 ? 49 : MAP_PITCH),
      duration: 750,
    });
  }, [focusTarget, onFilterChange]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) syncFarmSources(map);
  }, [farmLocationsKey, otherFarmsKey, filterMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) syncFarmMarkers(map);
  }, [farmLocationsKey, farmLabelsKey, otherFarmsKey, filterMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) syncFarmDetails(map);
  }, [plotsMapKey, filterMode, villageMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoadedRef.current) return;
    for (const layer of ['claimed-region-fill', 'claimed-region-other-fill', 'claimed-region-border', FARM_OVERVIEW_FILL]) {
      if (map.getLayer(layer)) map.setLayoutProperty(layer, 'visibility', villageMode ? 'none' : 'visible');
    }
  }, [styleRevision, villageMode]);

  // Update the selection outline and its map annotation.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoadedRef.current) return;

    selectionMarkersRef.current.forEach(marker => marker.remove());
    selectionMarkersRef.current = [];

    const selSrc = map.getSource('selection-ring') as maplibregl.GeoJSONSource | undefined;
    if (!selSrc) return;
    if (villageMode) {
      selSrc.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    if (batchPreviews.length) {
      selSrc.setData({
        type: 'FeatureCollection',
        features: batchPreviews.map((preview): GeoJsonPolygonFeature => ({
          type: 'Feature',
          properties: { mode: 'preview', previewId: previewId(preview), fillColor: '#13a6bf', borderColor: '#075779' },
          geometry: getFarmGeometry(preview.location, preview.areaM2),
        })),
      });
      selectionMarkersRef.current = batchPreviews.map((preview, index) => {
        const { location, areaM2 } = preview;
        const marker = document.createElement('div');
        marker.className = 'farm-parcel-marker';
        const label = document.createElement('button');
        label.type = 'button';
        label.className = 'farm-parcel-label';
        label.textContent = `${location.region ? preview.selection.regionLabel : `#${index + 1}`} · ${areaM2.toLocaleString('en-US')} m²`;
        label.setAttribute('aria-label', `${label.textContent} parseli seçimden çıkar`);
        label.addEventListener('click', event => {
          event.stopPropagation();
          batchInteraction.current.onRemoveBatchPreview(preview);
        });
        marker.append(label);
        return new maplibregl.Marker({
          element: marker, anchor: 'bottom', offset: [0, -5],
        })
          .setLngLat([location.lng, location.lat])
          .addTo(map);
      });
      return;
    }

    if (selectedOtherFarm && filterMode !== 'mine') {
      selSrc.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { mode: 'other', borderColor: '#f0bb6c' },
            geometry: getFarmGeometry(selectedOtherFarm,
              selectedOtherFarm.areaM2 ?? LAND_TIERS[selectedOtherFarm.tierId].areaM2),
          },
        ],
      });
      return;
    }

    const activePlot = plotsRef.current[selectedSlot];
    if (!selectedOtherFarm && activePlot?.geo && filterMode !== 'others') {
      const ownedFeature: GeoJsonPolygonFeature = {
        type: 'Feature',
        properties: { mode: 'owned', borderColor: '#167255' },
        geometry: getFarmGeometry(activePlot.geo, getPlotAreaM2(activePlot)),
      };
      selSrc.setData({
        type: 'FeatureCollection',
        features: [ownedFeature],
      });
      return;
    }

    selSrc.setData({ type: 'FeatureCollection', features: [] });
  }, [
    styleRevision,
    farmLocationsKey,
    selectedSlot,
    selectedOtherFarm?.id,
    batchPreviews,
    filterMode,
    villageMode,
  ]);

  const handleJumpToHub = (hub: WorldHub) => {
    setGeoMessage(null);
    mapRef.current?.easeTo({
      center: [hub.lng, hub.lat],
      zoom: hub.zoom + 0.3,
      pitch: hub.zoom < 15 ? 0 : MAP_PITCH,
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 800,
    });
  };

  const openRegionSearch = (trigger: HTMLElement) => {
    searchTrigger.current = trigger;
    setIsRegionSearchOpen(true);
  };

  const closeRegionSearch = () => {
    setIsRegionSearchOpen(false);
    window.requestAnimationFrame(() => searchTrigger.current?.focus({ preventScroll: true }));
  };

  const handleResetMap = () => {
    setGeoMessage(null);
    mapRef.current?.easeTo({
      center: [INITIAL_HUB.lng, INITIAL_HUB.lat],
      zoom: MAP_INITIAL_ZOOM,
      pitch: MAP_PITCH,
      bearing: MAP_INITIAL_BEARING,
      duration: 400,
    });
  };

  const handleLocateMe = async () => {
    if (!navigator.geolocation) {
      setGeoMessage('Tarayıcı konum servisi desteklenmiyor.');
      return;
    }
    setGeoMessage(null);
    try {
      const { coords: { latitude, longitude } } = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 6000 });
      });
      const map = mapRef.current;
      if (!map) return;
      map.easeTo({ center: [longitude, latitude], zoom: MAP_INITIAL_ZOOM, pitch: MAP_PITCH, duration: 800 });
    } catch {
      setGeoMessage('Konum alınamadı. Haritadan bir bölge seçebilirsiniz.');
    }
  };

  const navigation = compassMap && (
    <MapCompass map={compassMap} defaultPitch={MAP_PITCH} geoMessage={geoMessage}
      docked={!!compassTarget} nightMode={nightMode} onToggleLighting={() => setNightMode(value => !value)}
      villageMode={villageMode} onReset={villageMode ? onLocateVillage : handleResetMap} onLocate={handleLocateMe}
      isSearchOpen={isRegionSearchOpen} onOpenSearch={openRegionSearch} onCloseSearch={closeRegionSearch}
      onChoosePlace={handleJumpToHub} onChooseRegion={onChooseFarmRegion} />
  );

  return (
    <div
      data-testid="osm-map-container"
      data-lighting={nightMode ? 'night' : 'day'}
      data-village={villageMode}
      className="farm-world-map relative h-full w-full overflow-hidden"
    >
      <picture>
        <source
          srcSet={nightMode ? mapSkyNightMotionUrl : mapSkyMotionUrl}
          type="image/avif"
          media="(prefers-reduced-motion: no-preference)"
        />
        <img
          ref={skyRef}
          src={nightMode ? mapSkyNightUrl : mapSkyUrl}
          alt=""
          draggable={false}
          className="farm-map-sky pointer-events-none absolute inset-x-0 top-0 h-0 w-full object-cover object-bottom"
        />
      </picture>
      <div
        ref={mapDivRef}
        aria-label="OpenStreetMap üzerinde tarla dünyası"
        className="h-full w-full"
      />
      {compassMap && styleRevision > 0 && walkingAllowed && (walking
        ? <PlayerWalk map={compassMap} pepperRun={pepperRun} arenas={streetSites} village={village?.site} close={() => setWalking(false)} />
        : <button type="button" className="walk-launch" onClick={() => setWalking(true)}
          aria-label="Karakterle yürü"><Footprints size={20} />Keşfet</button>)}
      {compassTarget ? createPortal(navigation, compassTarget) : navigation}
      {compassMap && walking && <StreetScene map={compassMap} />}
      {compassMap && client && snapshot && (!villageMode || walking) && (
        <WorldArenas map={compassMap} client={client} snapshot={snapshot} filter={filterMode} walking={walking} onSites={setStreetSites} />
      )}
      {compassMap && styleRevision > 0 && village && !walking && (
        <FarmVillageLayer map={compassMap} scene={village} revision={styleRevision} isMapReady={isVillageMapReady} />
      )}

      {/* Bottom Legend */}
      <div className="farm-map-legend pointer-events-none absolute z-[400] flex flex-wrap items-center gap-2.5 rounded-lg border border-white/25 bg-[#0e1f26]/85 px-3 py-1.5 text-[11px] text-[#eef7f2] shadow-lg backdrop-blur-md">
        <SkyIcon className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
        <span role="status">{villageMode ? 'Köy alanı · 8 m kareler' : pendingParcels.length
          ? 'Zincirden sınır okunuyor…' : 'Ülke veya il sınırını seçmek için haritaya dokunun.'}</span>
        <a className="pointer-events-auto underline" href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a>
      </div>
    </div>
  );
}

export const WorldMapView = memo(WorldMapViewInner, (prev, next) => {
  return (
    getPlotsMapKey(prev.plots) === getPlotsMapKey(next.plots) &&
    prev.otherFarms === next.otherFarms &&
    prev.selectedSlot === next.selectedSlot &&
    prev.filterMode === next.filterMode &&
    prev.selectedOtherFarm?.id === next.selectedOtherFarm?.id &&
    prev.batchPreviews === next.batchPreviews &&
    prev.pendingParcels === next.pendingParcels &&
    prev.client === next.client && prev.snapshot === next.snapshot &&
    prev.walkingAllowed === next.walkingAllowed &&
    prev.villageMode === next.villageMode &&
    prev.village === next.village &&
    prev.onLocateVillage === next.onLocateVillage &&
    prev.focusTarget?.nonce === next.focusTarget?.nonce &&
    prev.onViewportChange === next.onViewportChange &&
    prev.compassTarget === next.compassTarget
  );
});
