// Loaded on every page that counts, so it only decides whether the rest is needed.
import { shouldTrack } from '../track';
import { read } from '../card-shared';
import { readToken } from './token';

/** When the banner was last closed without accepting. */
export const CLOSED_KEY = 'visitor:closed';
const ASK_AGAIN = 30 * 86400_000;

export const isDemo = (win: Window): boolean =>
  /^(localhost|127\.0\.0\.1)$/.test(win.location.hostname) &&
  new URLSearchParams(win.location.search).has('demo');

/** Nothing is asked or recorded with Do Not Track, on the owner's devices or off the real site. */
export function bootVisitor(doc: Document, win: Window & typeof globalThis): void {
  if (!isDemo(win) && !shouldTrack(win)) return;
  if (readToken(doc)) {
    import('./record').then((m) => m.record(doc, win)).catch(() => {});
    return;
  }
  if (Date.now() - Number(read(win, CLOSED_KEY)) < ASK_AGAIN) return;
  const ask = () => import('./ask').then((m) => m.ask(doc, win)).catch(() => {});
  // On a phone it would cover the buttons of the opening, so there it waits for the first scroll.
  const covers = win.innerWidth < 768 && !doc.querySelector('[data-card]') && win.scrollY < 100;
  if (covers) {
    const onScroll = () => {
      if (win.scrollY < 100) return;
      win.removeEventListener('scroll', onScroll);
      void ask();
    };
    win.addEventListener('scroll', onScroll, { passive: true });
  } else win.setTimeout(ask, 1500);
}
