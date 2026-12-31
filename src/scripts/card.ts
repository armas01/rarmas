// Visitor-side card behaviour. Owner tools (share sheet, QR, stats) live in card-owner.ts and
// are only downloaded on the owner's devices.
import { track } from './track';
import { onVerdict } from './owner/session';
import { OLD_KEYS, OWNER_KEY, cleanEvent, read, write } from './card-shared';
import { initFlip, setFlipped } from '../components/card/flip';

export { cleanEvent, cardLink, shareMessage } from './card-shared';

/**
 * Whether this device opens the owner tools. Only signing in sets the flag (never the URL), so they
 * work with no signal; they reveal nothing private. Leftovers of the old ?me and ?admin=<key> links
 * are thrown away.
 */
export function resolveOwner(win: Window): boolean {
  OLD_KEYS.forEach((key) => write(win, key, ''));
  const url = new URL(win.location.href);
  const p = url.searchParams;
  if (p.has('admin') || p.has('me')) {
    p.delete('admin');
    p.delete('me');
    win.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  return read(win, OWNER_KEY) === '1';
}

function ownerTools(doc: Document, win: Window, root: HTMLElement | null, flagged: boolean): void {
  let shown = false;
  let visitor = false; // "See it as a visitor", for this page view only
  let tools: Promise<(() => void) | undefined> | undefined;

  const show = (on: boolean) => {
    shown = on;
    root?.toggleAttribute('data-owner-mode', on);
    doc.querySelectorAll<HTMLElement>('[data-owner]').forEach((el) => (el.hidden = !on));
  };
  const open = () => {
    if (shown || visitor) return;
    show(true);
    // The owner bar links to the stats, which were hidden when the browser looked for them.
    if (win.location.hash === '#stats') doc.getElementById('stats')?.scrollIntoView();
    tools ??= import('./card-owner').then(
      (m) => m.initOwner(doc, win, root),
      () => {
        // Better no tools than dead buttons. The next chance to open them tries again.
        tools = undefined;
        show(false);
        return undefined;
      },
    );
  };
  const close = () => {
    show(false);
    setFlipped(doc, false);
    void tools?.then((reset) => reset?.());
  };
  const asVisitor = (on: boolean) => {
    visitor = on;
    doc.documentElement.toggleAttribute('data-card-visitor', on);
  };

  doc.querySelector('[data-owner-exit]')?.addEventListener('click', () => {
    asVisitor(true);
    close();
  });
  // Coming back with the Back button restores the page as it was left.
  win.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    asVisitor(false);
    if (read(win, OWNER_KEY) === '1') open();
  });

  show(false);
  if (flagged) open();
  onVerdict((v) => {
    if (v === 'owner') open();
    else if (v === 'denied') close();
  });
}

/** How long Save contact shows its checkmark. */
const SAVED_MS = 4000;

/**
 * Answers a press of Save contact. The download is the link's own doing, and whether the phone kept
 * the contact cannot be known.
 */
function answerSave(doc: Document, win: Window, button: HTMLElement): void {
  const status = doc.querySelector<HTMLElement>('[data-save-status]');
  let timer = 0;
  button.addEventListener('click', () => {
    win.clearTimeout(timer);
    button.setAttribute('data-saved', '');
    if (status) status.textContent = button.querySelector('.done')?.textContent?.trim() ?? '';
    doc.querySelector('[data-say-hi]')?.setAttribute('data-show', '');
    timer = win.setTimeout(() => {
      button.removeAttribute('data-saved');
      if (status) status.textContent = '';
    }, SAVED_MS);
  });
}

/**
 * What loads before the service worker takes over bypasses it (on the first visit, or while a new
 * version replaces an old one), so hand it those addresses to cache for offline use.
 */
function keepForOffline(win: Window & typeof globalThis): void {
  const sw = win.navigator.serviceWorker;
  sw.addEventListener(
    'controllerchange',
    () => {
      new win.PerformanceObserver((list) =>
        sw.controller?.postMessage({ keep: list.getEntries().map((e) => e.name) }),
      ).observe({ type: 'resource', buffered: true });
    },
    { once: true },
  );
}

export function initCard(doc: Document, win: Window & typeof globalThis): void {
  const root = doc.querySelector<HTMLElement>('[data-card]');
  const flagged = resolveOwner(win);

  // Greeting for visitors: rarmas.cl/card/?met=BCG → "Great meeting you at BCG"
  const params = new URLSearchParams(win.location.search);
  const met = cleanEvent(params.get('met'));
  const greet = doc.querySelector<HTMLElement>('[data-greeting]');
  if (greet && met) {
    greet.textContent = (root?.dataset.greetingTemplate ?? '{event}').replace('{event}', met);
    greet.hidden = false;
  }
  // The same place joins the three stars on the card.
  const sky = doc.querySelector<HTMLElement>('[data-sky]');
  const name = sky?.querySelector<HTMLElement>('[data-met-name]');
  if (sky && name && met) {
    name.textContent = met;
    sky.setAttribute('data-met', '');
  }
  initFlip(doc, win);

  // Anonymous stats: a view, and whether they saved the contact
  const source = params.get('src') === 'qr' ? 'qr' : met ? 'link' : 'direct';
  track('view', { page: 'card', event: met, source }, win);
  const save = doc.querySelector<HTMLElement>('a[href$=".vcf"]');
  if (save) {
    save.addEventListener('click', () => track('save', { page: 'card', event: met, source }, win));
    answerSave(doc, win, save);
  }
  if (params.has('src')) {
    params.delete('src');
    const q = params.toString();
    win.history.replaceState(null, '', win.location.pathname + (q ? `?${q}` : '') + win.location.hash);
  }

  ownerTools(doc, win, root, flagged);

  // Offline: cache the card so it opens instantly even with bad signal at events
  if ('serviceWorker' in win.navigator) {
    keepForOffline(win);
    if (win.location.protocol === 'https:') {
      const scope = win.location.pathname.startsWith('/es/') ? '/es/card/' : '/card/';
      win.navigator.serviceWorker.register(`${scope}sw.js`, { scope }).catch(() => {});
    }
  }
}
