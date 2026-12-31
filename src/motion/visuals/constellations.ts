import type { MotionModule } from '../types';
import { takeTurns } from './turns';

/** The knowledge map: the chosen question draws lines from the hub to the sources that answer it. */
const constellations: MotionModule = (el) => {
  const asks = Array.from(el.querySelectorAll<HTMLButtonElement>('[data-ask]'));
  const lines = Array.from(el.querySelectorAll('[data-line]'));
  const stars = Array.from(el.querySelectorAll('[data-source]'));
  const sky = el.querySelector('[role="group"]');
  if (!asks.length || !sky) return;

  const off = new AbortController();
  const draw = (ask: HTMLButtonElement) => {
    io.disconnect();
    for (const a of asks) a.setAttribute('aria-pressed', String(a === ask));
    const links = (ask.dataset.links ?? '').split(' ').map(Number);
    for (const set of [lines, stars]) set.forEach((s, i) => s.toggleAttribute('data-on', links.includes(i)));
  };
  // The chosen one is drawn once enough of the sky is on screen to watch it happen.
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting))
        draw(asks.find((a) => a.getAttribute('aria-pressed') === 'true') ?? asks[0]);
    },
    { threshold: 0.4 },
  );
  for (const ask of asks) ask.addEventListener('click', () => draw(ask), { signal: off.signal });
  io.observe(sky);
  const section = el.closest('section');
  const stopTurns = section && takeTurns(section, asks.length, (i) => draw(asks[i]));

  return () => {
    off.abort();
    stopTurns?.();
    io.disconnect();
    for (const s of [...lines, ...stars]) s.removeAttribute('data-on');
  };
};
export default constellations;
