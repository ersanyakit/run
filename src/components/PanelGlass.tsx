import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { buildGlassDisplacement, supportsLiveGlass } from './panelGlassOptics';

type OpticalMap = { width: number; height: number; url: string };

/** Decorative backdrop only; interactive controls remain outside the SVG filter. */
export function PanelGlass() {
  const surface = useRef<HTMLDivElement>(null);
  const filterId = `farm-panel-glass-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [optics, setOptics] = useState<OpticalMap | null>(null);

  useEffect(() => {
    const element = surface.current;
    if (!element || typeof CSS === 'undefined') return;
    if (!supportsLiveGlass(navigator.userAgent, CSS.supports('backdrop-filter', `url(#${filterId})`))) return;
    const reduced = window.matchMedia('(prefers-reduced-transparency: reduce)');
    let frame = 0;
    let previous = '';
    const rebuild = () => {
      frame = 0;
      if (reduced.matches) { previous = ''; setOptics(null); return; }
      const { width: measuredWidth, height: measuredHeight } = element.getBoundingClientRect();
      const width = Math.round(measuredWidth), height = Math.round(measuredHeight);
      if (width < 2 || height < 2) return;
      const measuredRadius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius);
      const radius = Number.isFinite(measuredRadius) ? measuredRadius : 0;
      const key = `${width}:${height}:${radius}`;
      if (key === previous) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(width / 2);
        canvas.height = Math.ceil(height / 2);
        const context = canvas.getContext('2d');
        if (!context) return;
        const image = context.createImageData(canvas.width, canvas.height);
        image.data.set(buildGlassDisplacement(canvas.width, canvas.height, radius / 2, 17));
        context.putImageData(image, 0, 0);
        const url = canvas.toDataURL('image/png');
        previous = key;
        setOptics({ width, height, url });
      } catch {
        setOptics(null); // CSS frosted-glass fallback if canvas is unavailable.
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(rebuild); };
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    if (observer) observer.observe(element);
    else window.addEventListener('resize', schedule);
    reduced.addEventListener('change', schedule);
    rebuild();
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', schedule);
      reduced.removeEventListener('change', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [filterId]);

  return <>
    {optics && <svg className="farm-panel-glass-definitions" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <filter id={filterId} x="0" y="0" width={optics.width} height={optics.height}
          filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feImage href={optics.url} x="0" y="0" width={optics.width} height={optics.height} preserveAspectRatio="none" result="normalMap" />
          <feGaussianBlur in="SourceGraphic" stdDeviation="3.4" result="softBackdrop" />
          <feDisplacementMap in="softBackdrop" in2="normalMap" scale="40" xChannelSelector="R" yChannelSelector="G" result="refractedBackdrop" />
          <feColorMatrix in="refractedBackdrop" type="saturate" values="1.7" />
        </filter>
      </defs>
    </svg>}
    <div ref={surface} className="farm-panel-glass" aria-hidden="true" data-refraction={Boolean(optics)}
      style={optics ? { '--liquid-glass-filter': `url("#${filterId}")` } as CSSProperties : undefined} />
  </>;
}
