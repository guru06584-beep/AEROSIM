import { useEffect } from 'react';
import { useSimStore } from '../store/useSimStore';

/** Drives the fixed-timestep simulation from the browser render loop. */
export function useSimClock(): void {
  const tick = useSimStore((s) => s.tick);
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      tick(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [tick]);
}
