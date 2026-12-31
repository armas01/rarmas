// The private dashboard: who came, and what caught their attention.
import type { SupabaseClient } from '@supabase/supabase-js';
import { hasStoredSession, onOwner, onVerdict } from '../owner/session';
import { isDemo } from '../visitor/boot';
import { isLive, plural, readView, type Panel, type Person, type Step } from './model';
import { draw, skeleton, type Actions } from './view';

interface Source {
  panel(days: number): Promise<Panel>;
  steps(p: Person): Promise<Step[]>;
  done(p: Person, done: boolean): Promise<boolean>;
  forget(p: Person): Promise<boolean>;
}
const REFRESH = 30_000;
const COUNT_MS = 600;

function database(sb: SupabaseClient): Source {
  return {
    async panel(days) {
      const { data, error } = await sb.rpc('visitas_panel', { days });
      if (error) throw error;
      return data as Panel;
    },
    async steps(p) {
      const { data, error } = await sb
        .from('sitio_pasos')
        .select('que,at')
        .eq('visitante', p.id)
        .order('at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data as Step[]).reverse();
    },
    async done(p, done) {
      const atendido = done ? new Date().toISOString() : null;
      const { error } = await sb.from('sitio_visitantes').update({ atendido }).eq('id', p.id);
      return !error;
    },
    async forget(p) {
      const { error } = await sb.from('sitio_visitantes').delete().eq('id', p.id);
      return !error;
    },
  };
}

async function samples(): Promise<Source> {
  const { sample, sampleSteps } = await import('./sample');
  return {
    panel: async (days) => sample(days),
    steps: async (p) => sampleSteps(p),
    done: async () => true,
    forget: async () => true,
  };
}

/** Numbers roll from what they said before to what they say now. */
function countUp(win: Window, root: HTMLElement, before: number[]): void {
  root.querySelectorAll<HTMLElement>('[data-count]').forEach((el, i) => {
    const to = Number(el.dataset.count);
    const from = before[i] ?? 0;
    if (from === to) return;
    const start = win.performance.now();
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - start) / COUNT_MS));
      el.textContent = String(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
      if (k < 1) win.requestAnimationFrame(step);
    };
    el.textContent = String(from);
    win.requestAnimationFrame(step);
  });
}

export function initVisitors(doc: Document, win: Window): void {
  const find = <T extends HTMLElement = HTMLElement>(name: string) => doc.querySelector<T>(`[data-${name}]`)!;
  const [panel, note, enter, bar, live, fresh, updated] = [
    'panel',
    'note',
    'enter',
    'bar',
    'live',
    'fresh',
    'updated',
  ].map((n) => find(n));
  const ranges = Array.from(bar.querySelectorAll<HTMLButtonElement>('[data-days]'));
  let { days, filters } = readView(win.location.search);
  let open: string | null = null;
  let source: Source | undefined;
  let data: Panel | undefined;
  let waiting: Panel | undefined;
  let latest = 0; // only the newest request may write
  let timer = 0;

  const remember = () => {
    const url = new URL(win.location.href);
    url.searchParams.set('days', String(days));
    url.searchParams.delete('f');
    filters.forEach((f) => url.searchParams.append('f', f));
    win.history.replaceState(null, '', url);
  };

  const render = (enterMotion = false) => {
    if (!data) return;
    const now = data;
    const before = Array.from(panel.querySelectorAll<HTMLElement>('[data-count]'), (el) =>
      Number(el.dataset.count),
    );
    const key = (doc.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-key]')?.dataset.key;
    const paint = () => {
      panel.classList.toggle('arriving', enterMotion);
      panel.replaceChildren(...draw({ data: now, days, filters, open }, actions));
      if (key)
        panel.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
      countUp(win, panel, before);
      const here = now.people.filter((p) => isLive(p, now.now)).length;
      live.classList.toggle('on', here > 0);
      live.setAttribute('aria-pressed', String(filters.includes('is:live')));
      live.querySelector('span')!.textContent = here
        ? `${plural(here, 'person', 'people')} here now`
        : 'Nobody here right now';
      updated.textContent = `Updated ${new Date(now.now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
    };
    // People glide to their new places where the browser can do it.
    if (!enterMotion && 'startViewTransition' in doc && !doc.hidden) doc.startViewTransition(paint);
    else paint();
  };

  const actions: Actions = {
    toggle(f) {
      filters = filters.includes(f) ? filters.filter((x) => x !== f) : [...filters, f];
      remember();
      render();
    },
    person(id) {
      open = id;
      // From a star or the follow-ups, the person may be filtered out.
      render();
      if (id)
        win.setTimeout(
          () => doc.getElementById(`p-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
          60,
        );
    },
    steps: (p) => source!.steps(p),
    async done(p, done) {
      const ok = await source!.done(p, done).catch(() => false);
      if (ok) p.done = done;
      return ok;
    },
    async forget(p) {
      if (!(await source!.forget(p).catch(() => false))) return false;
      latest++; // an answer already on its way would bring them back
      if (data) data.people = data.people.filter((x) => x !== p);
      open = null;
      render();
      return true;
    },
  };

  const take = (next: Panel) => {
    const first = !data;
    data = next;
    waiting = undefined;
    fresh.hidden = true;
    render(first);
  };

  const load = async (quiet = false) => {
    if (!source) return;
    win.clearTimeout(timer);
    const mine = ++latest;
    if (!data) panel.replaceChildren(skeleton());
    if (!quiet) panel.setAttribute('aria-busy', 'true');
    try {
      const next = await source.panel(days);
      if (mine !== latest) return;
      note.textContent = '';
      // Someone reading or clicking in the panel is not interrupted: they choose when.
      const busy = quiet && (open !== null || panel.contains(doc.activeElement));
      const same = JSON.stringify([data?.people, data?.views]) === JSON.stringify([next.people, next.views]);
      if (busy && !same) {
        waiting = next;
        fresh.hidden = false;
      } else if (!busy && !(quiet && same && !next.people.some((p) => isLive(p, data!.now)))) take(next);
    } catch {
      if (mine !== latest) return;
      if (!data) panel.replaceChildren();
      note.textContent = win.navigator.onLine
        ? "Couldn't load your visitors. Trying again in a moment."
        : "You're offline. This updates when you're back.";
    }
    if (mine !== latest) return;
    panel.removeAttribute('aria-busy');
    timer = win.setTimeout(() => !doc.hidden && void load(true), REFRESH);
  };

  const start = (from: Source) => {
    source = from;
    enter.hidden = true;
    bar.hidden = false;
    note.textContent = '';
    void load();
  };
  const shut = (text: string) => {
    latest++;
    win.clearTimeout(timer);
    source = data = waiting = undefined;
    panel.replaceChildren();
    panel.removeAttribute('aria-busy');
    bar.hidden = true;
    note.textContent = text;
  };

  const press = () =>
    ranges.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.days) === days)));
  press();
  ranges.forEach((b) =>
    b.addEventListener('click', () => {
      days = Number(b.dataset.days);
      filters = filters.filter((f) => !f.startsWith('day:')); // that day may be outside
      open = null;
      press();
      remember();
      void load();
    }),
  );
  live.addEventListener('click', () => actions.toggle('is:live'));
  fresh.addEventListener('click', () => waiting && take(waiting));
  doc.addEventListener('visibilitychange', () => !doc.hidden && void load(true));
  win.addEventListener('online', () => void load(true));

  if (isDemo(win)) return void samples().then(start);
  if (!hasStoredSession(win)) {
    shut('This page is private.');
    enter.hidden = false;
  } else note.textContent = 'Checking your session…';
  onOwner((sb) => start(database(sb)));
  onVerdict((v) => {
    if (v === 'owner') return;
    shut(
      v === 'denied'
        ? 'This page is private.'
        : "Couldn't check your session. Reload when you have a connection.",
    );
    enter.hidden = v !== 'denied';
  });
}
