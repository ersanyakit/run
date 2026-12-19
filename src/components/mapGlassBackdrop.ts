import type { Map as WorldMap } from 'maplibre-gl';

export function trackMapMotionForGlass(map: WorldMap) {
  const layout = map.getContainer().closest('main');
  let moving = false;
  let settle: number | undefined;
  const start = () => {
    window.clearTimeout(settle);
    if (moving) return;
    moving = true;
    layout?.setAttribute('data-farm-map-moving', '');
  };
  const stop = () => {
    window.clearTimeout(settle);
    // Keep the motion state across wheel bursts and compass drag updates.
    settle = window.setTimeout(() => {
      moving = false;
      layout?.removeAttribute('data-farm-map-moving');
    }, 140);
  };
  map.on('movestart', start);
  map.on('moveend', stop);
  return () => {
    window.clearTimeout(settle);
    layout?.removeAttribute('data-farm-map-moving');
    map.off('movestart', start);
    map.off('moveend', stop);
  };
}
