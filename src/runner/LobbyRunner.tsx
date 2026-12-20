import { useEffect, useRef, useState } from 'react';
import type { Character } from './api';

export function LobbyRunner({ character, fallback }: { character: Character; fallback: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const element = canvas.current;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    if (!element || reducedMotion.matches) return;
    let closed = false;
    let frame = 0;
    let visible = true;
    let dispose: (() => void) | undefined;

    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    observer.observe(element);
    const contextLost = (event: Event) => {
      event.preventDefault();
      cancelAnimationFrame(frame);
      setReady(false);
    };
    element.addEventListener('webglcontextlost', contextLost);
    void import('./sumoModel').then(({ createRunner }) => {
      if (closed) return;
      const model = createRunner(element, character);
      dispose = () => model.dispose(true);
      const start = performance.now();
      let previous = start;
      const draw = (now: number) => {
        const seconds = (now - start) / 1000;
        if (visible && !document.hidden && now - previous >= 32) {
          model.draw(Math.min(.08, (now - previous) / 1000), Math.PI - .23 + Math.sin(seconds * 1.45) * .12, 0, {
            phase: 0, air: 0, slide: 0, impact: 0, lateral: 0,
            compression: Math.sin(seconds * 2.2) * .16, turnRate: 0,
          });
          previous = now;
        }
        frame = requestAnimationFrame(draw);
      };
      model.draw(1, Math.PI - .23, 0, {
        phase: 0, air: 0, slide: 0, impact: 0, lateral: 0, compression: 0, turnRate: 0,
      });
      setReady(true);
      frame = requestAnimationFrame(draw);
    }).catch(() => {
      // The in-game portrait covers devices whose WebView cannot render WebGL.
    });
    return () => {
      closed = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      element.removeEventListener('webglcontextlost', contextLost);
      dispose?.();
    };
  }, [character]);

  return <div className="lobby-runner-art" data-live={ready} aria-hidden="true">
    <img src={fallback} alt="" draggable={false} />
    <canvas ref={canvas} />
  </div>;
}
