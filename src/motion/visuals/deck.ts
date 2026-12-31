import type { MotionModule } from '../types';

/**
 * Gives a sideways row depth: the card in the middle is whole, its neighbours sit further back.
 * Swiping, momentum and snapping are the browser's own.
 */
const deck: MotionModule = (el) => {
  const row = el.querySelector<HTMLElement>('[data-deck]');
  const cards = Array.from(row?.children ?? []) as HTMLElement[];
  if (!row || cards.length < 2) return;
  const count = el.querySelector<HTMLElement>('[data-count]');
  let middles: number[] = [];
  let frame = 0;
  let at = 0;

  const paint = () => {
    frame = 0;
    const middle = row.scrollLeft + row.clientWidth / 2;
    const step = middles[1] - middles[0] || 1;
    cards.forEach((card, i) => {
      const d = (middles[i] - middle) / step;
      const far = Math.min(2, Math.abs(d));
      card.style.transform = `translateX(${(-d * 7).toFixed(2)}%) scale(${(1 - far * 0.13).toFixed(3)})`;
      card.style.opacity = (1 - Math.min(1, far) * 0.22).toFixed(3);
      card.style.zIndex = String(10 - Math.round(far * 4));
    });
    at = middles.reduce(
      (best, m, i) => (Math.abs(m - middle) < Math.abs(middles[best] - middle) ? i : best),
      0,
    );
    if (count) count.textContent = `${at + 1} / ${cards.length}`;
  };
  const queue = () => {
    frame ||= requestAnimationFrame(paint);
  };
  const measure = () => {
    middles = cards.map((card) => card.offsetLeft - row.offsetLeft + card.offsetWidth / 2);
    paint();
  };
  const go = (to: number) => row.scrollTo({ left: middles[to] - row.clientWidth / 2, behavior: 'smooth' });

  const off = new AbortController();
  const { signal } = off;
  for (const button of el.querySelectorAll<HTMLButtonElement>('[data-step]'))
    button.addEventListener(
      'click',
      () => {
        const by = Number(button.dataset.step);
        if (cards[at + by]) return go(at + by);
        el.style.setProperty('--pull', String(by));
        el.dataset.pull = '';
      },
      { signal },
    );
  row.addEventListener('animationend', () => delete el.dataset.pull, { signal });
  row.addEventListener('scroll', queue, { signal, passive: true });
  const sizes = new ResizeObserver(measure);
  sizes.observe(row);
  measure();
  el.dataset.ready = '';

  return () => {
    off.abort();
    sizes.disconnect();
    cancelAnimationFrame(frame);
    for (const card of cards) card.style.transform = card.style.opacity = card.style.zIndex = '';
    delete el.dataset.ready;
  };
};
export default deck;
