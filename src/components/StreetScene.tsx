import { useEffect } from 'react';
import type { ExpressionSpecification, Map as WorldMap } from 'maplibre-gl';
import { arenaGeometry } from '../game/arenaGeometry';
import type { VillageArena } from '../game/village';

export function StreetArenas({ map, arenas }: { map: WorldMap; arenas?: VillageArena[] }) {
  useEffect(() => {
    if (!arenas?.length) return;
    const id = 'walk-arenas';
    const data = arenaGeometry(arenas);
    const footprints = data.features.filter(f => f.properties?.foundation).map(f => f.geometry.coordinates);
    if (map.getLayer('walk-buildings')) {
      map.setFilter('walk-buildings', ['>', ['distance', { type: 'MultiPolygon', coordinates: footprints }], .5]);
    }
    map.addSource(id, { type: 'geojson', data, maxzoom: 18, tolerance: 0 });
    map.addLayer({
      id, type: 'fill-extrusion', source: id, minzoom: 14,
      paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-vertical-gradient': true },
    });
    return () => {
      if (!map.getStyle()) return;
      if (map.getLayer('walk-buildings')) map.setFilter('walk-buildings', null);
      if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(id)) map.removeSource(id);
    };
  }, [map, arenas]);
  return null;
}

export function StreetScene({ map, runnerView = false, forest = false }: { map: WorldMap; runnerView?: boolean; forest?: boolean }) {
  useEffect(() => {
    if (!map.getSource('openmaptiles')) return;
    const buildings = 'walk-buildings';
    const road = 'walk-lanes';
    const crops = map.getStyle().layers.filter(layer => layer.id.startsWith('farm-crop-')).map(layer => layer.id);
    const hidden = [...crops, 'building-fill', 'claimed-farms-fill', 'claimed-farms-halo', 'claimed-farms-border', 'claimed-region-fill', 'claimed-region-other-fill', 'claimed-region-border', 'selection-ring-fill',
      'selection-ring-casing', 'selection-ring-line'].filter(id => map.getLayer(id));
    const visibility = hidden.map(id => map.getLayoutProperty(id, 'visibility') ?? 'visible');
    hidden.forEach(id => map.setLayoutProperty(id, 'visibility', 'none'));
    const layers: string[] = [];
    for (const [id, width, color] of [['curb', 44, '#ffe49a'], ['surface', 39, '#357e84']] as const) {
      const layer = road + id;
      layers.push(layer);
      map.addLayer({ id: layer, type: 'line', source: 'openmaptiles', 'source-layer': 'transportation',
        filter: ['match',['get','class'],['path','minor','secondary','primary','track','pedestrian','tertiary','service'],true,false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': color, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 13, width/32, 18, width, 21, width*8] },
      });
    }
    map.addLayer({ id: road, type: 'line', source: 'openmaptiles', 'source-layer': 'transportation',
      filter: ['match',['get','class'],['minor','tertiary','secondary','primary'],true,false],
      paint: { 'line-color': '#f8edb2', 'line-opacity': .82, 'line-width': ['interpolate', ['exponential',2],['zoom'], 14,.15,18,1.7,21,13.6],
        'line-dasharray': [4,5] },
    });
    const heightLimit = runnerView ? 22 : 40;
    const roof: ExpressionSpecification = ['min', heightLimit, ['max', 2, ['to-number', ['get', 'render_height'], 6]]];
    const terrain = forest ? ['land-base','landcover-park','landuse-park','park-fill'] : [];
    const previous = terrain.filter(id => map.getLayer(id)).map(id => {
      const property = id === 'land-base' ? 'background-color' : 'fill-color';
      const color = map.getPaintProperty(id, property);
      map.setPaintProperty(id, property, id === 'land-base' ? '#569642' : '#307f49');
      return { id, property, color } as const;
    });
    if (!forest) map.addLayer({ id: buildings, type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14,
      ...(runnerView ? { filter: ['!=', ['to-string', ['get', 'hide_3d']], 'true'] as const } : {}),
      paint: {
        'fill-extrusion-color': ['interpolate', ['linear'], ['to-number', ['get', 'render_height'], 6],
          0, '#f7e6b4', 7, '#a0e5d7', 13, '#8dcad4', 24, '#8aaed4'],
        'fill-extrusion-height': ['min', heightLimit, ['max', 2, ['to-number', ['get', 'render_height'], 6]]],
        'fill-extrusion-base': runnerView
          ? ['max', 0, ['min', ['-', roof, .5], ['to-number', ['get', 'render_min_height'], 0]]]
          : ['to-number', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': runnerView ? 1 : .96, 'fill-extrusion-vertical-gradient': true,
      },
    });
    return () => {
      if (!map.getStyle()) return;
      for (const { id, property, color } of previous) {
        if (map.getLayer(id)) map.setPaintProperty(id, property, color);
      }
      hidden.forEach((id, i) => { if (map.getLayer(id)) map.setLayoutProperty(id,'visibility',visibility[i]); });
      for (const id of [...layers, road, buildings]) if (map.getLayer(id)) map.removeLayer(id);
    };
  }, [map, runnerView, forest]);
  return null;
}
