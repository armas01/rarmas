// Search, filter and lazy demos for the AI Designing library. No data here: the entries are in the
// server-rendered page, so this stays small. Nothing runs on import.
export type Group = 'principles' | 'safety' | 'hacks' | 'domains' | 'must';
export type Locale = 'en' | 'es';
export type CheckState = 'todo' | 'done' | 'na';
export interface Item {
  id: string;
  group: Group;
  title: Record<Locale, string>;
  body: Record<Locale, string>;
  demo?: string;
}

export const GROUPS: readonly Group[] = ['principles', 'safety', 'hacks', 'domains', 'must'];

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").toLowerCase();

/** Entries of a group (or all) containing every word of the query, ignoring case and accents. */
export function filterItems<T extends Item>(
  items: readonly T[],
  query: string,
  group: string | null,
  locale: Locale,
): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (group && item.group !== group) return false;
    const text = plain(`${item.title[locale]} ${item.body[locale]}`);
    return words.every((w) => text.includes(w));
  });
}

/** Done out of the entries that apply: "not applicable" ones are left out of the total. */
export function progress(
  items: readonly { id: string }[],
  checks: Readonly<Partial<Record<string, CheckState>>>,
): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const { id } of items) {
    if (checks[id] === 'na') continue;
    total++;
    if (checks[id] === 'done') done++;
  }
  return { done, total };
}

export interface Library {
  /** A further filter on top of search and group (the owner's "Only pending"), or null for none. */
  only(keep: ((id: string) => boolean) | null): void;
  destroy(): void;
}

export function initLibrary(root: HTMLElement, win: Window = window): Library {
  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const locale: Locale = root.dataset.locale === 'es' ? 'es' : 'en';
  const input = $<HTMLInputElement>('input[type="search"]');
  const count = $<HTMLElement>('[data-count]');
  const empty = $<HTMLElement>('[data-empty]');
  const results = $<HTMLElement>('[data-results]');
  const toolbar = $<HTMLElement>('[data-toolbar]');
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-group]'));
  const sections = Array.from(root.querySelectorAll<HTMLElement>('[data-section]'));
  const items = Array.from(root.querySelectorAll<HTMLElement>('[data-item]')).map((el) => {
    const title = el.querySelector('h3')!.textContent ?? '';
    const body = el.querySelector('p')!.textContent ?? '';
    return {
      el,
      id: el.dataset.item!,
      group: el.closest<HTMLElement>('[data-section]')!.dataset.section as Group,
      title: { en: title, es: title },
      body: { en: body, es: body },
    };
  });
  let group: string | null = null;
  let keep: ((id: string) => boolean) | null = null;

  const apply = () => {
    const matches = filterItems(items, input.value, null, locale).filter((i) => !keep || keep(i.id));
    const shown = new Set(group ? matches.filter((i) => i.group === group) : matches);
    for (const i of items) i.el.hidden = !shown.has(i);
    for (const s of sections) s.hidden = !items.some((i) => i.group === s.dataset.section && !i.el.hidden);
    for (const b of buttons) {
      const g = b.dataset.group;
      b.setAttribute('aria-pressed', String((g || null) === group));
      b.querySelector('[data-n]')!.textContent = String(
        g ? matches.filter((i) => i.group === g).length : matches.length,
      );
    }
    const all = shown.size === items.length;
    count.textContent = (all ? count.dataset.all! : count.dataset.some!)
      .replace('{n}', String(shown.size))
      .replace('{total}', String(items.length));
    empty.hidden = shown.size > 0;
  };

  // Browsers throttle, and some throw on, rapid history writes: write once typing pauses.
  let pending = 0;
  const writeUrl = () => {
    win.clearTimeout(pending);
    pending = win.setTimeout(() => {
      try {
        const url = new URL(win.location.href);
        const q = input.value.trim();
        if (q) url.searchParams.set('q', q);
        else url.searchParams.delete('q');
        if (group) url.searchParams.set('g', group);
        else url.searchParams.delete('g');
        win.history.replaceState(win.history.state, '', url);
      } catch {
        /* the address is a convenience: filtering works without it */
      }
    }, 200);
  };

  const change = () => {
    apply();
    writeUrl();
    // If the reader was further down, bring the start of the results back under the toolbar.
    if (results.getBoundingClientRect().top < toolbar.getBoundingClientRect().bottom - 1)
      results.scrollIntoView();
  };

  const onClick = (e: Event) => {
    const target = e.target as Element;
    const button = target.closest<HTMLButtonElement>('button[data-group]');
    if (button) {
      group = button.dataset.group || null;
      change();
    } else if (target.closest('[data-clear]')) {
      input.value = '';
      group = null;
      change();
      input.focus();
    }
  };

  // The toolbar is stuck once the line just above it has passed under the navbar.
  const stuck = new IntersectionObserver(
    ([entry]) => toolbar.toggleAttribute('data-stuck', entry.boundingClientRect.top < entry.rootBounds!.top),
    { rootMargin: `-${parseInt(win.getComputedStyle(toolbar).top) || 0}px 0px 0px 0px` },
  );
  stuck.observe($('[data-sentinel]'));

  const params = new URL(win.location.href).searchParams;
  input.value = params.get('q') ?? '';
  const wanted = params.get('g');
  group = GROUPS.find((g) => g === wanted) ?? null;
  apply();
  input.addEventListener('input', change);
  root.addEventListener('click', onClick);
  return {
    only(next) {
      keep = next;
      apply();
    },
    destroy() {
      win.clearTimeout(pending);
      stuck.disconnect();
      input.removeEventListener('input', change);
      root.removeEventListener('click', onClick);
    },
  };
}

type Demo = { mount(el: HTMLElement): () => void };

/** Downloads and starts each demo when its stage comes near the screen. */
export function loadDemos(root: ParentNode): () => void {
  const modules = import.meta.glob<Demo>(['./demos/*.ts', '!./demos/_*.ts']);
  const cleanups: (() => void)[] = [];
  let stopped = false;
  const io = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        io.unobserve(target);
        const el = target as HTMLElement;
        const load = modules[`./demos/${el.dataset.demo}.ts`];
        // A demo that cannot load leaves no stage behind: the text already explains the principle.
        void load?.()
          .then((mod) => {
            if (stopped) return;
            cleanups.push(mod.mount(el));
            el.dataset.ready = '';
          })
          .catch(() => (el.hidden = true));
      }
    },
    { rootMargin: '200px' },
  );
  root.querySelectorAll('[data-demo]').forEach((el) => io.observe(el));
  return () => {
    stopped = true;
    io.disconnect();
    cleanups.forEach((c) => c());
  };
}
