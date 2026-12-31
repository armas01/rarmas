import { revealFinal } from './registry';
import type { Cleanup, MotionModule } from './types';

/**
 * Wraps a heavy visual so its code is only downloaded when its section (or, outside one, the
 * element) is within 300 px of the viewport, or as soon as anything in that section gets focus.
 * A visual's controls only appear once its code has run, so everything in a section loads
 * together: otherwise the Tab key could jump over the controls further down.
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
    const near = el.closest('section') ?? el;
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
    near.addEventListener('focusin', start);
    return () => {
      stopped = true;
      unwatch();
      cleanup?.();
    };
  };
}
