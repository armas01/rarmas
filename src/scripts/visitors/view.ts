// Draws the dashboard from its data and the current filters.
import {
  LANES,
  campaigns,
  change,
  fillDays,
  filterName,
  followUps,
  isLive,
  journey,
  label,
  lanes,
  matches,
  nameOf,
  opened,
  origins,
  plural,
  scrolled,
  shortDay,
  stepText,
  summary,
  visitsOf,
  type Count,
  type Panel,
  type Person,
  type Step,
} from './model';

export interface View {
  data: Panel;
  days: number;
  filters: string[];
  /** The person whose visits are open. */
  open: string | null;
}
export interface Actions {
  toggle(filter: string): void;
  person(id: string | null): void;
  steps(p: Person): Promise<Step[]>;
  done(p: Person, done: boolean): Promise<boolean>;
  forget(p: Person): Promise<boolean>;
}

type Child = Node | string | false | null | undefined;
function h(tag: string, cls = '', ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.append(...children.filter((c): c is Node | string => Boolean(c)));
  return el;
}
function button(cls: string, act: () => void, ...children: Child[]): HTMLButtonElement {
  const b = h('button', cls, ...children) as HTMLButtonElement;
  b.type = 'button';
  b.addEventListener('click', act);
  return b;
}
const time = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** A filter button keeps its key, so the focus can return to it after a redraw. */
function filterButton(v: View, act: Actions, key: string, cls: string, ...children: Child[]) {
  const b = button(cls, () => act.toggle(key), ...children);
  b.dataset.key = key;
  b.setAttribute('aria-pressed', String(v.filters.includes(key)));
  return b;
}

const ARROW = { up: '↑', down: '↓', same: '=' };
function tile(n: number, name: string, note: string, delta: ReturnType<typeof change> | null) {
  const count = h('b', '', String(n));
  count.dataset.count = String(n);
  return [
    count,
    h('span', 'name', name),
    h('small', '', note),
    delta && h('small', `delta ${delta.dir}`, `${ARROW[delta.dir]} ${delta.text}`),
  ];
}

function tiles(v: View, people: Person[], act: Actions): HTMLElement {
  const { data, days, filters } = v;
  const all = !filters.length;
  const versus = (now: number, before: number) => (all ? change(now, before, days) : null);
  const back = people.filter((p) => p.back).length;
  const named = people.filter((p) => p.name).length;
  return h(
    'div',
    'tiles',
    h(
      'div',
      'tile',
      ...tile(
        data.views,
        'Visits',
        all ? 'Everyone, anonymous' : 'Everyone, not filtered',
        change(data.views, data.before.views, days),
      ),
    ),
    h(
      'div',
      'tile',
      ...tile(
        people.length,
        'People you can recognise',
        'They accepted the cookie',
        versus(people.length, data.before.visitors),
      ),
    ),
    filterButton(
      v,
      act,
      'is:back',
      'tile',
      ...tile(back, 'Came back', 'On a later day', versus(back, data.before.returning)),
    ),
    filterButton(
      v,
      act,
      'is:named',
      'tile',
      ...tile(named, 'Left their name', 'As they wrote it', versus(named, data.before.named)),
    ),
  );
}

/** Visits as hills, people as stars above the days they came. A line joins one person's days. */
function sky(v: View, shown: Person[], act: Actions): HTMLElement {
  const { data, days } = v;
  const all = fillDays(data.byDay, days, data.today);
  const max = Math.max(1, ...all.map((d) => d.views));
  const at = new Map(all.map((d, i) => [d.day, ((i + 0.5) / days) * 100]));
  const height = lanes(data.people);
  const lit = new Set(shown.map((p) => p.id));

  const plot = h('div', 'plot');
  plot.setAttribute('aria-hidden', 'true'); // the lists and the table below say the same
  const stars = h('div', 'stars');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  stars.append(svg);
  const parts = new Map<string, Element[]>();
  const light = (id: string, on: boolean) => parts.get(id)?.forEach((el) => el.classList.toggle('hot', on));

  for (const p of data.people) {
    const y = ((height.get(p.id)! + 0.5) / LANES) * 100;
    const xs = p.days.filter((d) => at.has(d)).sort();
    const mine: Element[] = [];
    if (xs.length > 1) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      line.setAttribute('d', `M${xs.map((d, i) => `${at.get(d)} ${y + (i % 2 ? -4 : 0)}`).join('L')}`);
      svg.append(line);
      mine.push(line);
    }
    xs.forEach((d, i) => {
      const star = h('span', 'star', h('i'), h('em', '', `${nameOf(p)} · ${shortDay(d)}`));
      const x = at.get(d)!;
      star.style.left = `${x}%`;
      star.style.top = `${y + (i % 2 ? -4 : 0)}%`;
      star.style.setProperty('--wait', `${Math.round(x * 6)}ms`);
      star.classList.toggle('named', Boolean(p.name));
      star.classList.toggle('live', d === data.today && isLive(p, data.now));
      star.classList.toggle('left', x > 80);
      star.classList.toggle('right', x < 20);
      star.addEventListener('pointerenter', () => light(p.id, true));
      star.addEventListener('pointerleave', () => light(p.id, false));
      star.addEventListener('click', () => act.person(p.id));
      stars.append(star);
      mine.push(star);
    });
    if (!lit.has(p.id)) mine.forEach((el) => el.classList.add('dim'));
    parts.set(p.id, mine);
  }

  const hills = h('div', 'hills');
  const rows = h('tbody');
  for (const d of all) {
    const came = data.people.filter((p) => p.days.includes(d.day)).length;
    const key = `day:${d.day}`;
    const text = `${shortDay(d.day)}: ${plural(d.views, 'visit')}, ${plural(came, 'person', 'people')} recognised`;
    const bar = h('span', 'day', h('i'), h('em', '', text));
    bar.style.setProperty('--h', String(d.views / max));
    bar.classList.toggle('on', v.filters.includes(key));
    if (came) bar.addEventListener('click', () => act.toggle(key));
    bar.classList.toggle('can', came > 0);
    hills.append(bar);
    if (d.views || came)
      rows.prepend(
        h(
          'tr',
          '',
          h('td', '', came ? filterButton(v, act, key, 'link', shortDay(d.day)) : shortDay(d.day)),
          h('td', '', String(d.views)),
          h('td', '', String(came)),
        ),
      );
  }
  plot.append(stars, hills);
  const numbers = h(
    'details',
    '',
    h('summary', '', 'See the numbers'),
    h(
      'table',
      '',
      h('thead', '', h('tr', '', h('th', '', 'Day'), h('th', '', 'Visits'), h('th', '', 'People'))),
      rows,
    ),
  );
  return h(
    'section',
    'box sky',
    h(
      'div',
      'heading',
      h('h2', '', 'Your sky'),
      h(
        'p',
        'legend',
        h('i', 'star named'),
        'left a name',
        h('i', 'star'),
        'no name',
        h('i', 'hill'),
        'all visits',
      ),
    ),
    h(
      'p',
      'sub',
      'Each star is a person, over the day they came. A line joins the days of someone who came back.',
    ),
    plot,
    h('div', 'ends', h('span', '', shortDay(all[0].day)), h('span', '', 'Today')),
    numbers,
  );
}

function bars(v: View, act: Actions, title: string, sub: string, counts: Count[], of: number): HTMLElement {
  const list = h('ul', 'rank');
  const max = Math.max(1, ...counts.map((c) => c.n));
  for (const c of counts) {
    const share = of ? ` · ${Math.round((c.n / of) * 100)}%` : '';
    const row = filterButton(
      v,
      act,
      c.key,
      'row',
      h('span', '', label(c.key)),
      h('span', 'n', h('b', '', String(c.n)), share),
      h('i'),
    );
    row.style.setProperty('--w', String(c.n / max));
    row.disabled = !c.n && !v.filters.includes(c.key);
    list.append(h('li', '', row));
  }
  return h(
    'section',
    'box',
    h('h2', '', title),
    h('p', 'sub', sub),
    counts.some((c) => c.n) ? list : h('p', 'none', 'Nothing here yet.'),
  );
}

function follow(v: View, act: Actions): HTMLElement {
  const list = h('ul', 'todo');
  for (const { person: p, why } of followUps(v.data.people).slice(0, 6)) {
    const row = h('li', '');
    const face = button(
      'who',
      () => act.person(p.id),
      h('b', '', nameOf(p)),
      h('span', '', `${why[0].toUpperCase()}${why.slice(1)}`),
    );
    const mark = button('mark', async () => {
      const undo = row.classList.contains('done');
      // Answers at once; goes back if the database refuses.
      const show = (done: boolean) => {
        row.classList.toggle('done', done);
        mark.textContent = done ? 'Undo' : 'Done';
        mark.setAttribute('aria-label', `${done ? 'Undo' : 'Done with'} ${nameOf(p)}`);
      };
      show(!undo);
      if (!(await act.done(p, !undo))) {
        show(undo);
        mark.textContent = "Didn't save. Try again";
      }
    });
    mark.textContent = 'Done';
    mark.setAttribute('aria-label', `Done with ${nameOf(p)}`);
    row.append(face, mark);
    list.append(row);
  }
  return h(
    'section',
    'box follow',
    h('h2', '', 'Worth a follow-up'),
    h('p', 'sub', 'They left a name and saved your contact, opened your CV or reached out.'),
    list.childElementCount ? list : h('p', 'none', 'Nobody is waiting for you.'),
  );
}

function timeline(steps: Step[]): HTMLElement {
  const box = h('div', 'visits');
  for (const visit of visitsOf(steps)) {
    const list = h('ol', '');
    for (const s of visit)
      list.append(
        h(
          'li',
          s.que.split(':')[0],
          h('time', '', new Date(s.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })),
          stepText(s.que),
        ),
      );
    box.append(h('h3', '', time(visit[0].at)), list);
  }
  return box;
}

function person(v: View, p: Person, act: Actions): HTMLElement {
  const name = nameOf(p);
  const open = v.open === p.id;
  const live = isLive(p, v.data.now);
  const facts = [
    p.event && `Met at ${p.event}`,
    p.origin && `From ${label(p.origin)}`,
    plural(p.visits, 'visit'),
    p.device && `On a ${p.device}`,
    p.lang,
  ].filter(Boolean);
  const card = h('li', 'person');
  card.id = `p-${p.id}`;
  card.style.setProperty('view-transition-name', `p-${p.id}`);
  const head = button(
    'head',
    () => act.person(open ? null : p.id),
    h('span', `face${p.name ? '' : ' nameless'}`, p.name ? p.name.trim()[0].toUpperCase() : '★'),
    h('span', 'who', h('b', '', name), h('small', live ? 'now' : '', live ? 'Here now' : time(p.seen))),
    h('span', 'chevron'),
  );
  head.dataset.key = `person:${p.id}`;
  head.setAttribute('aria-expanded', String(open));
  const read = p.did.filter((d) => d.startsWith('read:'));
  const path = h('p', 'path');
  path.setAttribute('role', 'img');
  path.setAttribute('aria-label', read.length ? `Read ${read.map(label).join(', ')}` : 'No section read');
  for (const { key } of journey([])) {
    const dot = h('i', read.includes(key) ? 'on' : '');
    dot.title = label(key);
    path.append(dot);
  }
  card.append(head, h('p', 'sub', facts.join(' · ')), path);
  if (!open) return card;

  const steps = h('div', 'steps', h('p', 'none', 'Loading their visits…'));
  void act.steps(p).then(
    (s) => steps.replaceChildren(s.length ? timeline(s) : h('p', 'none', 'No steps left to show.')),
    () => steps.replaceChildren(h('p', 'none', "Couldn't load their visits. Close and open to try again.")),
  );
  // Deleting cannot be undone, so it takes a second press.
  const remove = button('forget', async () => {
    if (!remove.dataset.sure) {
      remove.dataset.sure = '1';
      remove.textContent = `Delete ${name} for good?`;
      return;
    }
    remove.disabled = true;
    if (await act.forget(p)) return;
    remove.disabled = false;
    remove.textContent = "Couldn't delete. Try again";
  });
  remove.textContent = 'Delete this person';
  card.append(steps, remove);
  return card;
}

const FIRST = 24;
function peopleList(v: View, shown: Person[], act: Actions): HTMLElement {
  const list = h('ul', 'people');
  // An open person is always there, however far down.
  const first = shown.filter((p, i) => i < FIRST || p.id === v.open);
  list.append(...first.map((p) => person(v, p, act)));
  const rest = shown.filter((p) => !first.includes(p));
  const more = button('more', () => {
    list.append(...rest.map((p) => person(v, p, act)));
    more.remove();
  });
  more.textContent = `Show ${rest.length} more`;
  return h(
    'section',
    'everyone',
    h(
      'h2',
      '',
      v.filters.length ? `${shown.length} of ${plural(v.data.people.length, 'person', 'people')}` : 'People',
    ),
    shown.length
      ? list
      : h(
          'p',
          'none',
          v.filters.length
            ? 'Nobody matches these filters.'
            : 'When someone accepts the cookie, they appear here with what they read.',
        ),
    rest.length > 0 && more,
  );
}

export function draw(v: View, act: Actions): HTMLElement[] {
  const shown = v.data.people.filter((p) => v.filters.every((f) => matches(p, f, v.data.now)));
  const readers = shown.filter((p) => p.did.includes('view:pro')).length;
  const chips = h('div', 'chips');
  for (const f of v.filters) {
    const chip = button('chip', () => act.toggle(f), filterName(f), h('span', '', '×'));
    chip.setAttribute('aria-label', `Remove filter: ${filterName(f)}`);
    chips.append(chip);
  }
  const stats = h('a', 'stats', 'Card stats, event by event →') as HTMLAnchorElement;
  stats.href = '/card/#stats';
  return [
    h('p', 'answer', summary(v.data, v.days)),
    chips,
    tiles(v, shown, act),
    h('div', 'pair', sky(v, shown, act), follow(v, act)),
    h(
      'div',
      'trio',
      bars(v, act, 'How far they get', 'Of those who opened the Professional page', journey(shown), readers),
      bars(v, act, 'Where they came from', 'The site before yours', origins(shown).slice(0, 7), shown.length),
      bars(v, act, 'What they opened', 'Links and projects', opened(shown).slice(0, 7), shown.length),
      bars(
        v,
        act,
        'How much they scroll',
        'Of those who opened the Professional page',
        scrolled(shown),
        readers,
      ),
      bars(
        v,
        act,
        'What the link was for',
        'The campaign or event in it',
        campaigns(shown).slice(0, 7),
        shown.length,
      ),
    ),
    peopleList(v, shown, act),
    stats,
  ];
}

/** Grey shapes where everything will be, so nothing jumps when it arrives. */
export function skeleton(): HTMLElement {
  const box = h('div', 'skeleton');
  box.setAttribute('aria-hidden', 'true');
  box.append(
    h('div', 'tiles', ...[1, 2, 3, 4].map(() => h('div', 'tile'))),
    h('div', 'box'),
    h('div', 'trio', ...[1, 2, 3].map(() => h('div', 'box'))),
  );
  return box;
}
