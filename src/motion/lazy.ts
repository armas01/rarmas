import { revealFinal } from './registry';
import type { Cleanup, MotionModule } from './types';

/**
 * Wraps a heavy visual so its code is only downloaded when the element is within 300 px of the
 * viewport. If the download or the set-up fails, the element keeps its static state.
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
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        void run();
      },
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => {
      stopped = true;
      io.disconnect();
      cleanup?.();
    };
  };
}
