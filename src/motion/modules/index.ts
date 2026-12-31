import type { MotionModule } from '../types';
import { lazyVisual } from '../lazy';
import { revealWords } from './reveal-words';
import { revealUp } from './reveal-up';
import { scrubWords } from './scrub-words';
import { heroScale } from './hero-scale';
import { stackCards } from './stack-cards';

/** Modules that have a gentle, non-spatial variant and may run under prefers-reduced-motion. */
export const reducedSafe: ReadonlySet<string> = new Set([
  'reveal-up',
  'reveal-words',
  'counter',
  'draw-line',
]);

export const modules: Record<string, MotionModule> = {
  'reveal-words': revealWords,
  'reveal-up': revealUp,
  'scrub-words': scrubWords,
  'hero-scale': heroScale,
  tilt: lazyVisual(() => import('./tilt').then((m) => ({ default: m.tilt }))),
  // Counters, mouse effects and lower sections: downloaded when their element is near.
  counter: lazyVisual(() => import('./counter').then((m) => ({ default: m.counter }))),
  'cursor-glow': lazyVisual(() => import('./cursor-glow').then((m) => ({ default: m.cursorGlow }))),
  magnetic: lazyVisual(() => import('./magnetic').then((m) => ({ default: m.magnetic }))),
  // Keep eager: without its triggers at boot, GSAP can send a jump to #section back to the top.
  'stack-cards': stackCards,
  'draw-line': lazyVisual(() => import('./draw-line').then((m) => ({ default: m.drawLine }))),
  backdrop: lazyVisual(() => import('../visuals/backdrop')),
  'night-sky': lazyVisual(() => import('../visuals/night-sky')),
  constellations: lazyVisual(() => import('../visuals/constellations')),
  lens: lazyVisual(() => import('../visuals/lens')),
  road: lazyVisual(() => import('../visuals/road')),
  arm: lazyVisual(() => import('../visuals/arm')),
  trail: lazyVisual(() => import('../visuals/trail')),
};
