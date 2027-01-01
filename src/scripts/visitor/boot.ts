// Loaded on every page that counts, so it only decides whether the rest is needed.
import { shouldTrack } from '../track';
import { read, write } from '../card-shared';
import { readToken } from './token';

/** When the banner was last closed without choosing. */
export const CLOSED_KEY = 'visitor:closed';
/** What was chosen, and when: {"analytics":false,"date":"2026-12-31T…"} */
export const CHOICE_KEY = 'visitor:choice';
const ASK_AGAIN = 30 * 86400_000;

export const isDemo = (win: Window): boolean =>
  /^(localhost|127\.0\.0\.1)$/.test(win.location.hostname) &&
  new URLSearchParams(win.location.search).has('demo');

/** True or false once chosen; null while still to ask. */
export function readChoice(win: Window): boolean | null {
  try {
    const value = (JSON.parse(read(win, CHOICE_KEY) || 'null') as { analytics?: unknown } | null)?.analytics;
    return typeof value === 'boolean' ? value : null;
  } catch {
    return null;
  }
}
export function keepChoice(win: Window, analytics: boolean): void {
  write(win, CHOICE_KEY, JSON.stringify({ analytics, date: new Date().toISOString() }));
}

/** Nothing is asked or recorded with Do Not Track, on the owner's devices or off the real site. */
export function bootVisitor(doc: Document, win: Window & typeof globalThis): void {
  if (!isDemo(win) && !shouldTrack(win)) return;
  const ask = (review = false) => import('./ask').then((m) => m.ask(doc, win, review)).catch(() => {});
  // The choice can be changed at any time, from the foot of the page.
  doc.querySelectorAll<HTMLElement>('[data-cookie-preferences]').forEach((button) => {
    button.hidden = false;
    button.addEventListener('click', () => void ask(true));
  });
  if (readToken(doc)) {
    import('./record').then((m) => m.record(doc, win)).catch(() => {});
    return;
  }
  if (readChoice(win) === false) return;
  if (Date.now() - Number(read(win, CLOSED_KEY)) < ASK_AGAIN) return;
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
