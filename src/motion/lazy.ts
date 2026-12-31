import { revealFinal } from './registry';
import type { Cleanup, MotionModule } from './types';

/**
 * Wraps a heavy visual so its code is only downloaded when the element is within 300 px of the
 * viewport. The chapters under #beyond all load together, as soon as that section is near or
 * anything in it gets focus: their controls only appear once the code has run, so loading one by
 * one let the Tab key jump over those further down.
 * If the download or the set-up fails, the element keeps its static state.
 */
export function lazyVisual(load: () => Promise<{ default: MotionModule }>): MotionModule {
  return (el, ctx) => {
    let cleanup: Cleanup | void;
    let stopped = false;
    const run = async () => {
      try {
        const mod = await load();
        if (!stopped) cleanup = mod.default(el, ctx);
      } catch (error) {
        if (import.meta.env.DEV) console.error(`[motion:${el.dataset.motion}]`, error);
        revealFinal(el);
      }
    };
    const near = el.closest<HTMLElement>('#beyond') ?? el;
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      unwatch();
      void run();
    };
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && start(), {
      rootMargin: '300px',
    });
    const unwatch = () => {
      io.disconnect();
      near.removeEventListener('focusin', start);
    };
    io.observe(near);
    if (near !== el) near.addEventListener('focusin', start);
    return () => {
      stopped = true;
      unwatch();
      cleanup?.();
    };
  };
}
