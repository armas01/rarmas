import type { MotionModule } from '../types';

/** One constellation at a time: hover, tap, focus or arrive to draw it. */
const constellations: MotionModule = (el) => {
  const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('[data-constellation]'));
  if (!buttons.length) return;
  let chosen = false;
  const select = (button: HTMLButtonElement) => {
    chosen = true;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === button));
  };
  const off = new AbortController();
  for (const b of buttons) {
    const pick = () => select(b);
    b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && pick(), { signal: off.signal });
    b.addEventListener('focus', pick, { signal: off.signal });
    b.addEventListener('click', pick, { signal: off.signal });
  }
  el.dataset.live = '';

  // Draw the first one once enough of the sky is on screen to watch it happen
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      const first = buttons.find((b) => b.dataset.constellation === 'crux');
      if (!chosen && first) select(first);
    },
    { threshold: 0.45 },
  );
  // Two frames: the hidden state has to be painted before transitions are switched on
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      el.dataset.ready = '';
      // Keyboard users can get here before this code does
      const focused = buttons.find((b) => b === document.activeElement);
      if (focused) select(focused);
      io.observe(el);
    });
  });

  return () => {
    cancelAnimationFrame(frame);
    off.abort();
    io.disconnect();
    delete el.dataset.live;
    delete el.dataset.ready;
  };
};
export default constellations;
