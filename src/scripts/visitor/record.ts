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
  doc.addEventListener('visibilitychange', () => doc.visibilityState === 'hidden' && send(true));
  return async () => {
    if (!(await arrived)) arrived = arrive();
    return arrived;
  };
}
