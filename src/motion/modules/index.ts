import type { MotionModule } from '../types';
import { lazyVisual } from '../lazy';
import { revealWords } from './reveal-words';
import { revealUp } from './reveal-up';

/** Modules that have a gentle, non-spatial variant and may run under prefers-reduced-motion. */
export const reducedSafe: ReadonlySet<string> = new Set(['reveal-up', 'reveal-words']);

export const modules: Record<string, MotionModule> = {
  'reveal-words': revealWords,
  'reveal-up': revealUp,
  // Mouse effects and visuals: downloaded when their section is near.
  tilt: lazyVisual(() => import('./tilt').then((m) => ({ default: m.tilt }))),
  magnetic: lazyVisual(() => import('./magnetic').then((m) => ({ default: m.magnetic }))),
  backdrop: lazyVisual(() => import('../visuals/backdrop')),
  'night-sky': lazyVisual(() => import('../visuals/night-sky')),
  deck: lazyVisual(() => import('../visuals/deck')),
  gather: lazyVisual(() => import('../visuals/gather')),
  expand: lazyVisual(() => import('../visuals/expand')),
  constellations: lazyVisual(() => import('../visuals/constellations')),
  lens: lazyVisual(() => import('../visuals/lens')),
  road: lazyVisual(() => import('../visuals/road')),
  arm: lazyVisual(() => import('../visuals/arm')),
  trail: lazyVisual(() => import('../visuals/trail')),
};
