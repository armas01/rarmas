import Lenis from 'lenis';
import type { gsap as Gsap } from 'gsap';
import type { ScrollTrigger as ST } from 'gsap/ScrollTrigger';
import { setScroller } from './scroll';

export function startLenis(gsap: typeof Gsap, ScrollTrigger: typeof ST): { lenis: Lenis; stop(): void } {
  // Slightly softer glide than the default, with wheel input scaled down a touch so long
  // flicks feel controlled rather than floaty.
  const lenis = new Lenis({ lerp: 0.085, smoothWheel: true, wheelMultiplier: 0.9, autoRaf: false });
  lenis.on('scroll', ScrollTrigger.update);
  const tick = (t: number) => lenis.raf(t * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);
  setScroller(lenis);
  return {
    lenis,
    stop() {
      gsap.ticker.remove(tick);
      lenis.destroy();
      setScroller(null);
    },
  };
}
