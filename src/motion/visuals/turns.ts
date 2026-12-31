const EACH = 5000;

/**
 * Lets the choices of a section take the stage by themselves: once round, one at a time, and back to
 * the first. Any touch, click, key or pointer over the section hands it to the visitor for good.
 */
export function takeTurns(section: HTMLElement, count: number, show: (i: number) => void): () => void {
  if (count < 2) return () => {};
  section.style.setProperty('--turn', `${EACH}ms`);
  let at = 0;
  let timer = 0;
  let onStage = false;

  const next = () => {
    at++;
    show(at % count);
    if (at >= count) stop();
    else plan();
  };
  const plan = () => {
    window.clearTimeout(timer);
    const run = onStage && !document.hidden;
    section.toggleAttribute('data-turns', run);
    if (run) timer = window.setTimeout(next, EACH);
  };
  const io = new IntersectionObserver(
    (entries) => {
      onStage = entries[entries.length - 1].isIntersecting;
      plan();
    },
    // The section holds the middle of the screen.
    { rootMargin: '-45% 0px -45% 0px' },
  );
  const off = new AbortController();
  const stop = () => {
    window.clearTimeout(timer);
    io.disconnect();
    off.abort();
    section.removeAttribute('data-turns');
  };
  for (const type of ['pointerdown', 'pointermove', 'focusin', 'keydown'])
    section.addEventListener(type, stop, { signal: off.signal, passive: true });
  document.addEventListener('visibilitychange', plan, { signal: off.signal });
  io.observe(section);
  return stop;
}
