import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ChevronUp, LocateFixed, Minus, Moon, Plus, RotateCcw, Search, Sun } from 'lucide-react';
import type { Map as WorldMap } from 'maplibre-gl';
import { DEFAULT_ADDRESS, type AddressSelection } from '../game/regionSearch';
import type { FarmPlacementPreview } from '../game/farmFootprint';
import type { WorldHub } from '../game/worldMap';
import { PanelGlass } from './PanelGlass';
import { RegionSearchPanel } from './RegionSearchPanel';
import './MapCompass.css';

const DIRECTIONS = [
  ['K', '50%', '11.25%'], ['D', '88.75%', '50%'],
  ['G', '50%', '88.75%'], ['B', '11.25%', '50%'],
];
const TICKS = [['22.6%', '22.6%'], ['77.4%', '22.6%'], ['77.4%', '77.4%'], ['22.6%', '77.4%']];
const duration = (ms: number) => window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms;
interface MapCompassProps {
  map: WorldMap;
  docked?: boolean;
  villageMode?: boolean;
  nightMode: boolean;
  onToggleLighting: () => void;
  defaultPitch: number;
  geoMessage: string | null;
  onReset: () => void;
  onLocate: () => Promise<void>;
  isSearchOpen: boolean;
  onOpenSearch: (trigger: HTMLElement) => void;
  onCloseSearch: () => void;
  onChoosePlace: (place: WorldHub) => void;
  onChooseRegion: (preview: FarmPlacementPreview, signal: AbortSignal) => Promise<string | undefined>;
}

function readControlState(map: WorldMap) {
  const pitch = map.getPitch();
  const zoom = map.getZoom();
  return {
    pitched: pitch > 0.5,
    maxPitch: pitch >= map.getMaxPitch() - 0.01,
    minPitch: pitch <= map.getMinPitch() + 0.01,
    maxZoom: zoom >= map.getMaxZoom() - 0.001,
    minZoom: zoom <= map.getMinZoom() + 0.001,
  };
}

export function MapCompass({ map, docked, villageMode, nightMode, onToggleLighting, defaultPitch, geoMessage, onReset, onLocate, isSearchOpen, onOpenSearch, onCloseSearch, onChoosePlace, onChooseRegion }: MapCompassProps) {
  const [controls, setControls] = useState(() => readControlState(map));
  const controlsRef = useRef(controls);
  const ringRef = useRef<HTMLSpanElement>(null);
  const [locating, setLocating] = useState(false);
  const [address, setAddress] = useState<AddressSelection>(DEFAULT_ADDRESS);
  const searchDialog = useRef<HTMLDialogElement>(null);
  const rotation = useRef<{ id: number; angle: number; bearing: number; travel: number } | null>(null);
  const tilt = useRef<{ id: number; y: number; pitch: number } | null>(null);
  const dragged = useRef(false);

  useEffect(() => {
    const updateBearing = () => ringRef.current?.style.setProperty('--compass-bearing', `${-map.getBearing()}deg`);
    const sync = () => {
      const next = readControlState(map);
      const previous = controlsRef.current;
      if (next.pitched === previous.pitched && next.minPitch === previous.minPitch && next.maxPitch === previous.maxPitch &&
          next.minZoom === previous.minZoom && next.maxZoom === previous.maxZoom) return;
      controlsRef.current = next;
      setControls(next);
    };
    updateBearing();
    sync();
    map.on('rotate', updateBearing);
    map.on('pitch', sync);
    map.on('zoom', sync);
    map.on('resize', sync);
    return () => {
      map.off('rotate', updateBearing);
      map.off('pitch', sync);
      map.off('zoom', sync);
      map.off('resize', sync);
    };
  }, [map]);

  useEffect(() => {
    const dialog = searchDialog.current;
    if (isSearchOpen && dialog && !dialog.open) dialog.showModal();
    if (!isSearchOpen && dialog?.open) dialog.close();
  }, [isSearchOpen]);

  const pitchLimit = (value: number) => Math.max(map.getMinPitch(), Math.min(map.getMaxPitch(), value));
  const adjustPitch = (delta: number) => map.easeTo({ pitch: pitchLimit(map.getPitch() + delta), duration: duration(200) });
  const angleAt = (event: PointerEvent<HTMLButtonElement>) => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    return Math.atan2(event.clientX - left - width / 2, top + height / 2 - event.clientY) * 180 / Math.PI;
  };
  const stopRotation = (event: PointerEvent<HTMLButtonElement>) => {
    if (rotation.current?.id === event.pointerId) rotation.current = null;
  };
  const stopTilt = (event: PointerEvent<HTMLDivElement>) => {
    if (tilt.current?.id === event.pointerId) tilt.current = null;
  };
  const { pitched: isPitched } = controls;
  const LightingIcon = nightMode ? Moon : Sun;

  return (
    <div className="farm-map-navigation" role="group" aria-label="Harita kontrolleri">
      <div className="map-compass">
        {!docked && <div className="farm-compass-glass-strip" aria-hidden="true"><PanelGlass /></div>}
        <div className="map-compass-actions">
          {!villageMode && <>
          <button type="button" className="map-compass-zoom" aria-label="Konumuma git" title="Konumuma git"
            disabled={locating} aria-busy={locating}
            onClick={async () => {
              setLocating(true);
              try { await onLocate(); }
              finally { setLocating(false); }
            }}
          ><LocateFixed size={20} aria-hidden="true" /></button>
          <button type="button" className="map-compass-zoom" aria-label="Haritada bölge bul" title="Haritada bölge bul"
            aria-haspopup="dialog" aria-expanded={isSearchOpen} aria-controls="farm-map-region-search"
            onClick={event => onOpenSearch(event.currentTarget)}
          ><Search size={20} aria-hidden="true" /></button>
          </>}
          <button type="button" className="map-compass-zoom map-compass-mode"
            aria-label={isPitched ? '2D görünüme geç' : '3D görünüme geç'} aria-pressed={isPitched}
            title={isPitched ? '2D görünüme geç' : '3D görünüme geç'}
            onClick={() => map.easeTo({ pitch: isPitched ? 0 : defaultPitch, duration: duration(300) })}
          >{isPitched ? '3D' : '2D'}</button>
          <button type="button" className="map-compass-zoom map-compass-lighting"
            aria-label="Gece modu" aria-pressed={nightMode}
            title={nightMode ? 'Gündüz moduna geç' : 'Gece moduna geç'}
            onClick={onToggleLighting}
          ><LightingIcon size={20} aria-hidden="true" /></button>
        </div>

        <div className="map-compass-face">
          {!docked && <div className="farm-compass-glass-disc" aria-hidden="true"><PanelGlass /></div>}
          <button type="button" className="map-compass-dial" aria-label="Pusula, kuzeye dön"
            aria-keyshortcuts="ArrowLeft ArrowRight" title="Sürükleyerek döndür · Tıklayarak kuzeye dön"
            onPointerDown={event => {
              if (!event.isPrimary || event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              dragged.current = false;
              rotation.current = { id: event.pointerId, angle: angleAt(event), bearing: map.getBearing(), travel: 0 };
            }}
            onPointerMove={event => {
              const drag = rotation.current;
              if (drag?.id !== event.pointerId) return;
              const angle = angleAt(event);
              const delta = ((angle - drag.angle + 540) % 360) - 180;
              drag.travel += Math.abs(delta);
              drag.angle = angle;
              drag.bearing += delta;
              if (drag.travel > 2) {
                dragged.current = true;
                map.setBearing(drag.bearing);
              }
            }}
            onPointerUp={stopRotation} onPointerCancel={stopRotation} onLostPointerCapture={stopRotation}
            onClick={event => {
              if (!dragged.current || event.detail === 0) map.easeTo({ bearing: 0, duration: duration(300) });
              dragged.current = false;
            }}
            onKeyDown={event => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              event.preventDefault();
              event.stopPropagation();
              map.easeTo({ bearing: map.getBearing() + (event.key === 'ArrowRight' ? 15 : -15), duration: duration(150) });
            }}
          >
            <span ref={ringRef} className="map-compass-ring" aria-hidden="true">
              {DIRECTIONS.map(([letter, left, top]) =>
                <span key={letter} className="map-compass-letter" data-primary={letter === 'K'} style={{ left, top }}>{letter}</span>)}
              {TICKS.map(([left, top]) =>
                <span key={left + top} className="map-compass-dot" style={{ left, top }} />)}
            </span>
          </button>
          <div className="map-pitch" role="group" aria-label="Harita eğimi"
            onPointerDown={event => {
              if (!event.isPrimary || event.button !== 0 ||
                  (event.target instanceof Element && event.target.closest('button'))) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              tilt.current = { id: event.pointerId, y: event.clientY, pitch: map.getPitch() };
            }}
            onPointerMove={event => {
              const drag = tilt.current;
              if (drag?.id === event.pointerId) map.setPitch(pitchLimit(drag.pitch + (drag.y - event.clientY) * 0.7));
            }}
            onPointerUp={stopTilt} onPointerCancel={stopTilt} onLostPointerCapture={stopTilt}
          >
            <button type="button" className="map-pitch-up" aria-label="Eğimi artır" title="Eğimi artır"
              disabled={controls.maxPitch} onClick={() => adjustPitch(10)}
            ><ChevronUp size={12} aria-hidden="true" /></button>
            <button type="button" className="map-pitch-down" aria-label="Eğimi azalt" title="Eğimi azalt"
              disabled={controls.minPitch} onClick={() => adjustPitch(-10)}
            ><ChevronUp size={12} aria-hidden="true" /></button>
          </div>
        </div>

        <div className="map-compass-actions">
          <button type="button" className="map-compass-zoom" aria-label="Yakınlaştır" title="Yakınlaştır"
            disabled={controls.maxZoom} onClick={() => map.zoomIn({ duration: duration(200) })}
          ><Plus size={20} aria-hidden="true" /></button>
          <button type="button" className="map-compass-zoom" aria-label="Uzaklaştır" title="Uzaklaştır"
            disabled={controls.minZoom} onClick={() => map.zoomOut({ duration: duration(200) })}
          ><Minus size={20} aria-hidden="true" /></button>
          <button type="button" className="map-compass-zoom map-compass-reset"
            aria-label={villageMode ? 'Köy görünümünü sıfırla' : 'Haritayı sıfırla'}
            title={villageMode ? 'Köy görünümünü sıfırla' : 'Haritayı sıfırla'} onClick={onReset}
          ><RotateCcw size={16} aria-hidden="true" /></button>
        </div>
      </div>
      <dialog ref={searchDialog} id="farm-map-region-search" className="map-navigator-dialog" aria-labelledby="farm-region-search-title"
        onCancel={event => {
          event.preventDefault();
          onCloseSearch();
        }}
        onKeyDown={event => event.stopPropagation()}
        onClick={event => { if (event.target === event.currentTarget) onCloseSearch(); }}
      >
        {isSearchOpen && (
          <RegionSearchPanel address={address} onAddressChange={setAddress} onClose={onCloseSearch}
            onChoose={place => { onChoosePlace(place); onCloseSearch(); }} onChooseRegion={onChooseRegion} />
        )}
      </dialog>
      {geoMessage && <p className="farm-compass-message" role="status">{geoMessage}</p>}
    </div>
  );
}
