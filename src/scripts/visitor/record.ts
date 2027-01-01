import { cleanEvent } from '../card-shared';
import { call } from './api';
import { keepToken, readToken } from './token';

/** How long a section has to hold the middle of the screen to count as read. */
const READ_MS = 2000;
const SEND_MS = 4000;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .slice(0, 30);

/** What a click on a link means, or null when it is not worth keeping. Never the address itself. */
export function clickName(link: Element): string | null {
  const href = link.getAttribute('href') ?? '';
  const project = link.closest('[data-project]')?.getAttribute('data-project');
  if (project) return `click:project-${slug(project)}`.slice(0, 36);
  if (/\.pdf$/.test(href)) return 'click:cv';
  if (/\.vcf$/.test(href)) return 'click:save-contact';
  if (href.startsWith('mailto:')) return 'click:email';
  // Places of this site: from the menu, or from a button in the page.
  const place = /^(?:\/(?:es\/)?)?#([a-z-]{1,20})$/.exec(href)?.[1];
  if (place) return `click:${link.closest('header') ? 'nav' : 'cta'}-${place}`;
  const site = /^https:\/\/(?:www\.)?(linkedin|instagram|github)\.com\//.exec(href)?.[1];
  return site ? `click:${site}` : null;
}

/** The site they came from: its name only, and nothing when it is this one. */
export function originOf(referrer: string, own: string): string | null {
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, '');
    return host && host !== own && /^[a-z0-9.-]{1,60}$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

const UTM = ['source', 'medium', 'campaign', 'content', 'term'];

/** How they arrived: the first page, without its query, and the campaign written in the link. */
export function entryOf(location: Location): { entrada: string; utm: Record<string, string> | null } {
  const q = new URLSearchParams(location.search);
  const utm = Object.fromEntries(
    UTM.map((k) => [k, (q.get(`utm_${k}`) ?? '').replace(/[^\w .+-]/g, '').slice(0, 60)]).filter(
      ([, v]) => v,
    ),
  );
  return { entrada: location.pathname.slice(0, 60), utm: Object.keys(utm).length ? utm : null };
}

/** The marks of 25, 50, 75 and 90 % that a page scrolled to `y` has passed. */
export function depths(y: number, scrollable: number): number[] {
  return scrollable > 0 ? [25, 50, 75, 90].filter((d) => Math.round((y / scrollable) * 100) >= d) : [];
}

let started = false;

/**
 * Records this page for a visitor who accepted: the visit, the sections read and the links used.
 * Returns a way to make sure the visit itself was saved, trying again if it was not.
 */
export function record(doc: Document, win: Window & typeof globalThis = window): () => Promise<boolean> {
  const token = readToken(doc);
  if (!token || started) return async () => false;
  started = true;
  keepToken(doc, token);

  const page = doc.querySelector('[data-card]') ? 'card' : 'pro';
  const about = {
    origen: originOf(doc.referrer, win.location.hostname),
    evento: cleanEvent(new URLSearchParams(win.location.search).get('met')) || null,
    idioma: /^[A-Za-z-]{2,5}/.exec(win.navigator.language)?.[0] ?? null,
    aparato: win.matchMedia('(pointer: coarse)').matches ? 'phone' : 'computer',
    ...entryOf(win.location),
  };
  const waiting: string[] = [];
  const done = new Set<string>();
  let timer = 0;

  const send = (leaving = false) => {
    win.clearTimeout(timer);
    timer = 0;
    // Deleted meanwhile: nothing more is recorded.
    if (!waiting.length || readToken(doc) !== token) return;
    const pasos = waiting.splice(0, 20);
    void call(win, 'visita_anotar', { token, pasos, ...about }, leaving);
  };
  const note = (what: string) => {
    if (done.has(what)) return;
    done.add(what);
    waiting.push(what);
    timer ||= win.setTimeout(send, SEND_MS);
  };
  const arrive = () => call(win, 'visita_anotar', { token, pasos: [`view:${page}`], ...about });
  let arrived = arrive();

  const timers = new Map<Element, number>();
  const io = new win.IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        win.clearTimeout(timers.get(target));
        if (isIntersecting)
          timers.set(
            target,
            win.setTimeout(() => note(`read:${slug(target.id)}`), READ_MS),
          );
      }
    },
    { rootMargin: '-50% 0px -50% 0px' },
  );
  doc.querySelectorAll('main section[id]').forEach((s) => s.id !== 'top' && io.observe(s));

  doc.addEventListener('click', (e) => {
    const link = (e.target as Element).closest?.('a[href]');
    const what = link && clickName(link);
    if (what) note(what);
  });
  // The Card is one screen, and the page's own scripts can scroll it before anyone does.
  if (page === 'pro')
    win.addEventListener(
      'scroll',
      () =>
        depths(win.scrollY, doc.documentElement.scrollHeight - win.innerHeight).forEach((d) =>
          note(`scroll:${d}`),
        ),
      { passive: true },
    );
  // Only time with the page in view counts.
  let seconds = 0;
  const clock = win.setInterval(() => {
    if (doc.visibilityState !== 'visible') return;
    seconds += 5;
    if (seconds === 60 || seconds === 180) note(`time:${seconds}`);
    if (seconds >= 180) win.clearInterval(clock);
  }, 5000);
  doc.addEventListener('visibilitychange', () => doc.visibilityState === 'hidden' && send(true));
  return async () => {
    if (!(await arrived)) arrived = arrive();
    return arrived;
  };
}
