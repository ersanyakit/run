import { OPEN_MAP_TILES_URL } from './farmLandData';
import { FARM_DETAIL_ZOOM, FARM_OVERVIEW_AREAS, FARM_OVERVIEW_PATTERN, FARM_OVERVIEW_SOURCE, farmOverviewLayers, farmOverviewSource } from './farmMapOverview';
import type { FilterSpecification, StyleSpecification } from 'maplibre-gl';

export const FIRST_ROAD_LAYER_ID = 'road-path-casing';
const LOCAL_ROAD_MIN_ZOOM = 12;
const LOCAL_ROAD_FILTER: FilterSpecification = ['match', ['get', 'class'], ['path', 'pedestrian', 'service', 'track'], true, false];

/**
 * Generates seamless meadow texture with sunlit mint and soft lime patches.
 */
export function createPokemonGoGrassPattern(): {
  width: number;
  height: number;
  data: Uint8Array;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: size, height: size, data: new Uint8Array(size * size * 4) };
  }

  ctx.fillStyle = '#91fbb1';
  ctx.fillRect(0, 0, size, size);

  // Soft seamless dappled watercolor patches (warm chartreuse-yellow + gentle meadow-green)
  const patches = [
    { x: 42, y: 48, r: 74, color: 'rgba(211, 255, 163, 0.62)' },
    { x: 168, y: 36, r: 78, color: 'rgba(54, 242, 158, 0.58)' },
    { x: 112, y: 144, r: 86, color: 'rgba(193, 255, 170, 0.52)' },
    { x: 214, y: 176, r: 70, color: 'rgba(51, 233, 166, 0.53)' },
    { x: 36, y: 204, r: 66, color: 'rgba(196, 255, 156, 0.54)' },
    { x: 142, y: 228, r: 62, color: 'rgba(91, 244, 175, 0.44)' },
  ];

  for (const p of patches) {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const cx = p.x + ox;
        const cy = p.y + oy;
        const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, p.r);
        grad.addColorStop(0, p.color);
        grad.addColorStop(1, 'rgba(145, 251, 177, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const img = ctx.getImageData(0, 0, size, size);
  return { width: size, height: size, data: new Uint8Array(img.data.buffer) };
}

/**
 * Generates a seamless Pokemon GO ocean/river water pattern (#279ce3 bright cerulean
 * with soft sunlit turquoise ripples).
 */
export function createPokemonGoWaterPattern(): {
  width: number;
  height: number;
  data: Uint8Array;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: size, height: size, data: new Uint8Array(size * size * 4) };
  }

  // Bright Pokemon GO cerulean sea (#279ce3)
  ctx.fillStyle = '#279ce3';
  ctx.fillRect(0, 0, size, size);

  const ripples = [
    { x: 64, y: 58, r: 74, color: 'rgba(72, 188, 244, 0.36)' },
    { x: 192, y: 132, r: 80, color: 'rgba(30, 134, 212, 0.32)' },
    { x: 98, y: 202, r: 68, color: 'rgba(76, 194, 246, 0.32)' },
  ];

  for (const p of ripples) {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const cx = p.x + ox;
        const cy = p.y + oy;
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, p.r);
        grad.addColorStop(0, p.color);
        grad.addColorStop(1, 'rgba(39, 156, 227, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Tiny soft water sparkles
  ctx.fillStyle = 'rgba(215, 248, 255, 0.45)';
  const sparkles = [
    [34, 44], [122, 24], [202, 76], [78, 136], [166, 184], [234, 212], [44, 226],
  ];
  for (const [sx, sy] of sparkles) {
    ctx.beginPath();
    ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  const img = ctx.getImageData(0, 0, size, size);
  return { width: size, height: size, data: new Uint8Array(img.data.buffer) };
}

export function buildPokemonGoMapStyle(): StyleSpecification {
  return {
    version: 8,
    name: 'HABAFARM',
    sky: {
      // The canvas stays transparent above the horizon so the sky image can show through.
      'sky-color': 'transparent',
      'sky-horizon-blend': 0,
      'horizon-color': '#a1eff8',
      'fog-color': '#3ee7c4',
      'horizon-fog-blend': 0.92,
      'fog-ground-blend': 0.7,
    },
    sources: {
      openmaptiles: {
        type: 'vector',
        url: OPEN_MAP_TILES_URL,
      },
      'claimed-farms': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      [FARM_OVERVIEW_SOURCE]: farmOverviewSource,
      [FARM_OVERVIEW_AREAS]: {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'selection-ring': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
    },
    layers: [
      // 1. Sunlit mint terrain base
      {
        id: 'land-base',
        type: 'background',
        paint: {
          'background-color': '#91fbb1',
        },
      },
      // 3. Parks, woods, recreation grounds -> soft rich emerald (#48d99c)
      {
        id: 'landcover-park',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['match', ['get', 'class'], ['grass', 'wood', 'farmland'], true, false],
        paint: {
          'fill-color': [
            'match',
            ['get', 'class'],
            'wood',
            '#35cb90',
            'grass',
            '#68eea0',
            '#aafba3',
          ],
          'fill-opacity': 0.74,
        },
      },
      {
        id: 'landuse-park',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        filter: [
          'match',
          ['get', 'class'],
          ['park', 'cemetery', 'recreation_ground', 'stadium', 'pitch', 'village_green'],
          true,
          false,
        ],
        paint: {
          'fill-color': '#48d99c',
          'fill-opacity': 0.76,
        },
      },
      {
        id: 'park-fill',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'park',
        paint: {
          'fill-color': '#48d99c',
          'fill-opacity': 0.76,
        },
      },
      // 4. Borderless pastel aqua-mint building footprints (#6de8cf) contrasting softly with warm yellow-lime grass
      {
        id: 'building-fill',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 14,
        paint: {
          'fill-color': '#6de8cf',
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.2, 0.78],
        },
      },
      // 5. Waterways & Sea -> bright cerulean (#279ce3) with soft aqua shoreline
      {
        id: 'water-shore-glow',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'water',
        minzoom: 4,
        paint: {
          'line-color': '#74f0c4',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2, 16, 6],
          'line-blur': 2.5,
          'line-opacity': 0.75,
        },
      },
      {
        id: 'water-base-fill',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        paint: {
          'fill-color': '#279ce3',
        },
      },
      {
        id: 'water-fill',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        minzoom: 4,
        paint: {
          'fill-color': '#279ce3',
        },
      },
      {
        id: 'waterway-line',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        paint: {
          'line-color': '#279ce3',
          'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 12, 2, 16, 8],
        },
      },
      // Farm surfaces sit under streets and paths, including when farms are grouped.
      {
        id: 'claimed-farms-halo',
        type: 'line',
        source: 'claimed-farms',
        minzoom: FARM_DETAIL_ZOOM,
        filter: ['!', ['has', 'region']],
        paint: {
          'line-color': '#2f4130',
          'line-width': 3.2,
          'line-opacity': 0.24,
        },
      },
      {
        id: 'claimed-farms-fill',
        type: 'fill',
        source: 'claimed-farms',
        minzoom: FARM_DETAIL_ZOOM,
        filter: ['!', ['has', 'region']],
        paint: {
          'fill-color': ['get', 'fillColor'],
          'fill-opacity': 0.88,
        },
      },
      {
        id: 'claimed-farms-border',
        type: 'line',
        source: 'claimed-farms',
        minzoom: FARM_DETAIL_ZOOM,
        filter: ['!', ['has', 'region']],
        paint: {
          'line-color': ['get', 'borderColor'],
          'line-width': 1.35,
        },
      },
      ...farmOverviewLayers,
      {
        // A purchased region is a field over its whole area, rows included.
        id: 'claimed-region-fill',
        type: 'fill',
        source: 'claimed-farms',
        filter: ['==', ['get', 'ownership'], 'mine'],
        paint: { 'fill-pattern': FARM_OVERVIEW_PATTERN, 'fill-opacity': 0.85 },
      },
      {
        id: 'claimed-region-other-fill',
        type: 'fill',
        source: 'claimed-farms',
        filter: ['==', ['get', 'ownership'], 'other'],
        paint: { 'fill-color': '#8b592a', 'fill-opacity': 0.28 },
      },
      {
        id: 'claimed-region-border',
        type: 'line',
        source: 'claimed-farms',
        filter: ['has', 'region'],
        paint: { 'line-color': ['match', ['get', 'ownership'], 'other', '#ad7036', '#456535'], 'line-width': 1.7 },
      },
      // 6. Pale yellow road casings, drawn below every road center
      {
        id: FIRST_ROAD_LAYER_ID,
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: LOCAL_ROAD_MIN_ZOOM,
        filter: LOCAL_ROAD_FILTER,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#f4ffbd',
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.65, 15.6, 1],
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 1.5, 14, 2.3, 15.6, 3, 16.3, 7.4, 18, 14],
        },
      },
      {
        id: 'road-minor-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['match', ['get', 'class'], ['minor', 'tertiary'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#f3ff9d',
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 2.2, 16.3, 15, 18, 29],
        },
      },
      {
        id: 'road-major-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['match', ['get', 'class'], ['secondary', 'primary', 'trunk', 'motorway'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#f5ffa0',
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 3.6, 16.3, 22, 18, 42],
        },
      },
      // 7. Dark teal road centers
      {
        id: 'road-path-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: LOCAL_ROAD_MIN_ZOOM,
        filter: LOCAL_ROAD_FILTER,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#176052',
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.75, 15.6, 1],
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 0.8, 14, 1.2, 15.6, 1.6, 16.3, 4.6, 18, 9.5],
        },
      },
      {
        id: 'road-minor-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['match', ['get', 'class'], ['minor', 'tertiary'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#116454',
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 1.1, 16.3, 10.6, 18, 21],
        },
      },
      {
        id: 'road-major-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['match', ['get', 'class'], ['secondary', 'primary', 'trunk', 'motorway'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#00806f',
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 2.0, 16.3, 16, 18, 32],
        },
      },
      // Parcel preview and selected farm boundaries
      {
        id: 'selection-ring-fill',
        type: 'fill',
        source: 'selection-ring',
        filter: ['==', ['get', 'mode'], 'preview'],
        paint: {
          'fill-color': ['get', 'fillColor'],
          'fill-opacity': 0.28,
          'fill-antialias': false,
        },
      },
      {
        id: 'selection-ring-casing',
        type: 'line',
        source: 'selection-ring',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['match', ['get', 'mode'], 'preview', '#ebfbff', 'owned', '#def9e6', '#493522'],
          'line-width': ['match', ['get', 'mode'], 'preview', 5, 'owned', 2.7, 4],
          'line-opacity': 0.9,
        },
      },
      {
        id: 'selection-ring-line',
        type: 'line',
        source: 'selection-ring',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'borderColor'],
          'line-width': ['match', ['get', 'mode'], 'preview', 2.2, 'owned', 1.2, 1.8],
        },
      },
    ],
  };
}
