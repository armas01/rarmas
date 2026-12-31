// Kept apart from lenis.ts so pages without smooth scroll (the Card) don't download the library.
import type Lenis from 'lenis';
import { reducedMotion } from './prefers';

let current: Lenis | null = null;

export const setScroller = (lenis: Lenis | null): void => {
  current = lenis;
};

export function scrollToTarget(target: string | HTMLElement, offset = 16): void {
  const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!el) return;
  if (current) {
    const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 0;
    current.scrollTo(el, {
      offset: -(navH + offset),
      duration: 1.2,
      easing: (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    });
    return;
  }
  el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
}
