// Kept apart from lenis.ts so pages without smooth scroll (the Card) don't download the library.
import type Lenis from 'lenis';
import { reducedMotion } from './prefers';

let current: Lenis | null = null;

export const setScroller = (lenis: Lenis | null): void => {
  current = lenis;
};

/** Lands where a direct link would: the target's `scroll-margin-top` clears the navbar. */
export function scrollToTarget(target: string | HTMLElement): void {
  const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!el) return;
  if (current) {
    // Lenis subtracts scroll-margin-top itself.
    current.scrollTo(el, {
      duration: 1.2,
      easing: (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    });
    return;
  }
  el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
}
