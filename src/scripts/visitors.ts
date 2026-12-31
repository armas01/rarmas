// The private dashboard: who accepted the cookie, what they read and where they came from.
import type { SupabaseClient } from '@supabase/supabase-js';
import { hasStoredSession, onOwner, onVerdict } from './owner/session';
import { isDemo } from './visitor/boot';

export interface Count {
  name: string;
  n: number;
}
export interface Person {
  id: string;
  name: string | null;
  visits: number;
  first: string;
  seen: string;
  origin: string | null;
  event: string | null;
  lang: string | null;
  device: string | null;
  did: string[];
}
export interface Panel {
  views: number;
  visitors: number;
  returning: number;
  named: number;
  byDay: { day: string; views: number }[];
  origins: Count[];
  steps: Count[];
  people: Person[];
}

const NAMES: Record<string, string> = {
  agents: 'Agentic AI',
  linkedin: 'LinkedIn',
  cv: 'CV',
  github: 'GitHub',
  'save-contact': 'Save contact',
  direct: 'Direct or unknown',
};

/** "click:project-ai-designing" → "Ai designing" */
export function label(what: string): string {
  const name = what.replace(/^\w+:/, '').replace(/^project-/, '');
  return (
    NAMES[name] ?? (name.includes('.') ? name : name[0].toUpperCase() + name.slice(1).replace(/-/g, ' '))
  );
}

/** Every day of the period up to today, with zeros where nothing happened. */
export function fillDays(byDay: Panel['byDay'], days: number, today: string): Panel['byDay'] {
  const views = new Map(byDay.map((d) => [d.day, d.views]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.parse(today) - (days - 1 - i) * 86400_000).toISOString().slice(0, 10);
    return { day, views: views.get(day) ?? 0 };
  });
}

const santiago = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(d);
const short = (day: string) =>
  new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

type Child = Node | string;
function h(tag: string, cls = '', ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.append(...children);
  return el;
}

function tile(n: number, text: string, note: string): HTMLElement {
  return h('div', 'tile', h('b', '', String(n)), h('span', '', text), h('small', '', note));
}

function daily(p: Panel, days: number): HTMLElement {
  const all = fillDays(p.byDay, days, santiago(new Date()));
  const max = Math.max(1, ...all.map((d) => d.views));
  const bars = h('div', 'days');
  for (const d of all) {
    const bar = h('span', 'day', h('i'), h('em', '', `${short(d.day)}: ${plural(d.views, 'visit')}`));
    bar.style.setProperty('--h', String(d.views / max));
    bars.append(bar);
  }
  bars.setAttribute('aria-hidden', 'true');
  const rows = all.filter((d) => d.views);
  const table = h('table', '', h('tr', '', h('th', '', 'Day'), h('th', '', 'Visits')));
  for (const d of rows) table.append(h('tr', '', h('td', '', short(d.day)), h('td', '', String(d.views))));
  return h(
    'section',
    'box wide',
    h('h2', '', 'Visits per day'),
    h('p', 'sub', `Everyone, counted anonymously. Busiest day: ${max}.`),
    bars,
    h('div', 'ends', h('span', '', short(all[0].day)), h('span', '', 'Today')),
    h('details', '', h('summary', '', 'See the numbers'), table),
  );
}

function ranking(title: string, sub: string, counts: Count[]): HTMLElement {
  const box = h('section', 'box', h('h2', '', title), h('p', 'sub', sub));
  if (!counts.length) box.append(h('p', 'none', 'Nothing yet.'));
  const list = h('ul', 'rank');
  const max = Math.max(1, ...counts.map((c) => c.n));
  for (const c of counts.slice(0, 8)) {
    const row = h('li', '', h('span', '', label(c.name)), h('b', '', String(c.n)), h('i'));
    row.style.setProperty('--w', String(c.n / max));
    list.append(row);
  }
  box.append(list);
  return box;
}

function person(p: Person, forget: (id: string) => Promise<boolean>): HTMLElement {
  const name = p.name ?? `Visitor ${p.id.slice(0, 4)}`;
  const facts = [
    plural(p.visits, 'visit'),
    `last ${when(p.seen)}`,
    p.event && `met at ${p.event}`,
    p.origin && `from ${label(p.origin)}`,
    p.device,
    p.lang,
  ].filter((x): x is string => Boolean(x));
  const did = (kind: string) => p.did.filter((d) => d.startsWith(kind)).map(label);
  const card = h('li', 'person', h('h3', p.name ? '' : 'nameless', name), h('p', 'sub', facts.join(' · ')));
  const read = did('read:');
  const used = did('click:');
  if (read.length) card.append(h('p', '', h('b', '', 'Read '), read.join(', ')));
  if (used.length) card.append(h('p', '', h('b', '', 'Opened '), used.join(', ')));
  const button = h('button', 'forget', 'Delete') as HTMLButtonElement;
  button.type = 'button';
  button.setAttribute('aria-label', `Delete ${name}`);
  // Deleting cannot be undone, so it takes a second press.
  button.addEventListener('click', async () => {
    if (!button.dataset.sure) {
      button.dataset.sure = '1';
      button.textContent = 'Delete for good?';
      button.setAttribute('aria-label', `Delete ${name} for good?`);
      return;
    }
    button.disabled = true;
    if (await forget(p.id)) return card.remove();
    button.disabled = false;
    button.textContent = "Couldn't delete. Try again";
  });
  card.append(button);
  return card;
}

export function panelView(p: Panel, days: number, forget: (id: string) => Promise<boolean>): HTMLElement[] {
  const steps = (kind: string) => p.steps.filter((s) => s.name.startsWith(kind));
  const cardStats = h('a', 'more', 'Card stats, event by event →') as HTMLAnchorElement;
  cardStats.href = '/card/#stats';
  const people = h('ul', 'people', ...p.people.map((x) => person(x, forget)));
  return [
    h(
      'div',
      'tiles',
      tile(p.views, 'Visits', 'everyone, anonymous'),
      tile(p.visitors, 'Accepted the cookie', 'people you can recognise'),
      tile(p.returning, 'Came back', 'of those who accepted'),
      tile(p.named, 'Left their name', 'of those who accepted'),
    ),
    h(
      'div',
      'boxes',
      daily(p, days),
      ranking('Where they came from', 'People who accepted', p.origins),
      ranking('What they read', 'People who stayed on each section', steps('read:')),
      ranking('What they opened', 'People who used each link', steps('click:')),
    ),
    h(
      'section',
      'who',
      h('h2', '', 'People'),
      p.people.length ? people : h('p', 'none', 'Nobody has accepted the cookie in this period yet.'),
    ),
    cardStats,
  ];
}

export function initVisitors(doc: Document, win: Window): void {
  const panel = doc.querySelector<HTMLElement>('[data-panel]')!;
  const note = doc.querySelector<HTMLElement>('[data-note]')!;
  const enter = doc.querySelector<HTMLElement>('[data-enter]')!;
  const ranges = doc.querySelector<HTMLElement>('[data-ranges]')!;
  let days = 30;
  let latest = 0; // only the newest request may write
  let get: ((days: number) => Promise<Panel>) | undefined;
  let forget: (id: string) => Promise<boolean> = async () => true;

  const load = async () => {
    if (!get) return;
    const mine = ++latest;
    panel.setAttribute('aria-busy', 'true');
    try {
      const data = await get(days);
      if (mine !== latest) return;
      panel.replaceChildren(...panelView(data, days, forget));
      note.textContent = '';
    } catch {
      if (mine !== latest) return;
      note.textContent = win.navigator.onLine
        ? "Couldn't load your visitors right now."
        : "You're offline. This needs a connection.";
    }
    panel.removeAttribute('aria-busy');
  };
  const open = () => {
    enter.hidden = true;
    ranges.hidden = false;
    void load();
  };
  const shut = (text: string) => {
    latest++;
    get = undefined;
    panel.replaceChildren();
    ranges.hidden = true;
    note.textContent = text;
  };

  ranges.querySelectorAll<HTMLButtonElement>('[data-days]').forEach((b) =>
    b.addEventListener('click', () => {
      ranges.querySelectorAll('[data-days]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      days = Number(b.dataset.days);
      void load();
    }),
  );

  if (isDemo(win)) {
    get = async (d) => (await import('./visitors-sample')).sample(d);
    return open();
  }
  if (!hasStoredSession(win)) {
    shut('This page is private.');
    enter.hidden = false;
  } else note.textContent = 'Checking your session…';
  onOwner((sb: SupabaseClient) => {
    get = async (d) => {
      const { data, error } = await sb.rpc('visitas_panel', { days: d });
      if (error) throw error;
      return data as Panel;
    };
    forget = async (id) => {
      const { error } = await sb.from('sitio_visitantes').delete().eq('id', id);
      return !error;
    };
    open();
  });
  onVerdict((v) => {
    if (v === 'owner') return;
    shut(
      v === 'denied' ? 'This page is private.' : "Couldn't check your session. Try again with a connection.",
    );
    enter.hidden = v !== 'denied';
  });
}
