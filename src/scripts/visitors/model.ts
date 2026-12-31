// What the dashboard says, worked out from the people and counts. No page here.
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
  /** Within the period: steps such as "read:strategy", and the days they came. */
  did: string[];
  days: string[];
  /** Came on a later day than the first one. */
  back: boolean;
  /** Already followed up. */
  done: boolean;
}
export interface Panel {
  now: string;
  today: string;
  views: number;
  before: { views: number; visitors: number; returning: number; named: number };
  byDay: { day: string; views: number }[];
  people: Person[];
}
export interface Step {
  que: string;
  at: string;
}
export interface Count {
  key: string;
  n: number;
}

/** The sections in the order the page tells them. */
export const JOURNEY = ['strategy', 'agents', 'path', 'projects', 'linkedin', 'photos', 'contact'];
const LIVE_MS = 5 * 60_000;

const NAMES: Record<string, string> = {
  agents: 'Agentic AI',
  linkedin: 'LinkedIn',
  'linkedin.com': 'LinkedIn',
  'google.com': 'Google',
  'github.com': 'GitHub',
  'instagram.com': 'Instagram',
  cv: 'CV',
  github: 'GitHub',
  'save-contact': 'Save contact',
  'ai-designing': 'AI Designing',
  pro: 'Professional page',
  direct: 'Direct or unknown',
};

/** "click:project-ai-designing" → "AI Designing" */
export function label(what: string): string {
  const name = what.replace(/^[a-z]+:/, '').replace(/^project-/, '');
  if (NAMES[name]) return NAMES[name];
  return name.includes('.') || !name ? name : name[0].toUpperCase() + name.slice(1).replace(/-/g, ' ');
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const shortDay = (day: string) =>
  new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export const nameOf = (p: Person) => p.name ?? `Visitor ${p.id.slice(0, 4)}`;

export const isLive = (p: Person, now: string) => Date.parse(now) - Date.parse(p.seen) < LIVE_MS;

/** Every day of the period up to today, with zeros where nothing happened. */
export function fillDays(byDay: Panel['byDay'], days: number, today: string): Panel['byDay'] {
  const views = new Map(byDay.map((d) => [d.day, d.views]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.parse(today) - (days - 1 - i) * 86400_000).toISOString().slice(0, 10);
    return { day, views: views.get(day) ?? 0 };
  });
}

/** Filters look like "origin:linkedin.com", "read:strategy", "day:2026-12-30" or "is:back". */
export function matches(p: Person, filter: string, now: string): boolean {
  const [kind, value] = [filter.slice(0, filter.indexOf(':')), filter.slice(filter.indexOf(':') + 1)];
  if (kind === 'origin') return (p.origin ?? 'direct') === value;
  if (kind === 'day') return p.days.includes(value);
  if (filter === 'is:back') return p.back;
  if (filter === 'is:named') return p.name !== null;
  if (filter === 'is:live') return isLive(p, now);
  return p.did.includes(filter);
}

export function filterName(filter: string): string {
  const value = filter.slice(filter.indexOf(':') + 1);
  if (filter === 'is:back') return 'Came back';
  if (filter === 'is:named') return 'Left their name';
  if (filter === 'is:live') return 'Here now';
  if (filter.startsWith('origin:')) return `From ${value === 'direct' ? 'direct or unknown' : label(value)}`;
  if (filter.startsWith('day:')) return `On ${shortDay(value)}`;
  return `${filter.startsWith('read:') ? 'Read' : 'Opened'} ${label(filter)}`;
}

const isFilter = (f: string) =>
  /^(origin:[a-z0-9.-]{1,60}|(read|click|view):[a-z0-9-]{1,30}|day:\d{4}-\d\d-\d\d|is:(back|named|live))$/.test(
    f,
  );

/** Period and filters live in the address, so Back, reload and bookmarks keep the view. */
export function readView(search: string): { days: number; filters: string[] } {
  const q = new URLSearchParams(search);
  const days = Number(q.get('days'));
  return {
    days: [7, 30, 90].includes(days) ? days : 30,
    filters: q.getAll('f').filter(isFilter).slice(0, 6),
  };
}

function tally(keys: string[]): Count[] {
  const n = new Map<string, number>();
  for (const key of keys) n.set(key, (n.get(key) ?? 0) + 1);
  return Array.from(n, ([key, count]) => ({ key, n: count })).sort(
    (a, b) => b.n - a.n || a.key.localeCompare(b.key),
  );
}
export const origins = (people: Person[]) => tally(people.map((p) => `origin:${p.origin ?? 'direct'}`));
export const opened = (people: Person[]) =>
  tally(people.flatMap((p) => p.did.filter((d) => d.startsWith('click:'))));

/** How far people get down the page, in its own order. */
export const journey = (people: Person[]): Count[] =>
  JOURNEY.map((id) => ({
    key: `read:${id}`,
    n: people.filter((p) => p.did.includes(`read:${id}`)).length,
  }));

/** The change against the same stretch before, in words. */
export function change(
  now: number,
  before: number,
  days: number,
): { dir: 'up' | 'down' | 'same'; text: string } {
  const d = now - before;
  const since = `than the ${days} days before`;
  if (!d) return { dir: 'same', text: `Same as the ${days} days before` };
  return { dir: d > 0 ? 'up' : 'down', text: `${Math.abs(d)} ${d > 0 ? 'more' : 'fewer'} ${since}` };
}

/** The answer in a sentence: who came and what caught their attention. */
export function summary(p: Panel, days: number): string {
  const n = p.people.length;
  if (!n)
    return p.views
      ? `${plural(p.views, 'visit')} in the last ${days} days. Nobody has let you remember them yet.`
      : `No visits in the last ${days} days.`;
  const back = p.people.filter((x) => x.back).length;
  const parts = [
    `${plural(n, 'person', 'people')} let you remember them in the last ${days} days` +
      (back ? `, and ${back} came back.` : '.'),
  ];
  const from = origins(p.people).find((o) => o.key !== 'origin:direct');
  const read = journey(p.people).reduce((a, b) => (b.n > a.n ? b : a));
  if (from) parts.push(`${label(from.key)} brought the most.`);
  if (read.n) parts.push(`${label(read.key)} is what they read the most.`);
  return parts.join(' ');
}

const REASONS: [string, string][] = [
  ['click:save-contact', 'saved your contact'],
  ['click:cv', 'opened your CV'],
  ['click:email', 'started an email'],
  ['click:linkedin', 'went to your LinkedIn'],
];

/** People with a name who showed real interest, and why. The strongest first. */
export function followUps(people: Person[]): { person: Person; why: string }[] {
  return people
    .filter((p) => p.name && !p.done)
    .map((person) => {
      const why = REASONS.filter(([step]) => person.did.includes(step)).map(([, text]) => text);
      if (why.length && person.back) why.push('came back');
      return { person, why };
    })
    .filter((x) => x.why.length)
    .sort((a, b) => b.why.length - a.why.length)
    .map(({ person, why }) => ({ person, why: why.join(', ').replace(/, ([^,]*)$/, ' and $1') }));
}

export const LANES = 12;

/** A height for each person's star, the same on all their days, avoiding others on those days. */
export function lanes(people: Person[]): Map<string, number> {
  const taken = new Set<string>();
  const out = new Map<string, number>();
  for (const p of people) {
    const start = parseInt(p.id.slice(0, 6), 16) % LANES || 0;
    let lane = start;
    for (let i = 0; i < LANES; i++) {
      const next = (start + i * 5) % LANES;
      if (p.days.every((d) => !taken.has(`${d}/${next}`))) {
        lane = next;
        break;
      }
    }
    p.days.forEach((d) => taken.add(`${d}/${lane}`));
    out.set(p.id, lane);
  }
  return out;
}

/** Steps grouped into visits: more than 30 quiet minutes starts another. Newest visit first. */
export function visitsOf(steps: Step[]): Step[][] {
  const visits: Step[][] = [];
  let last = 0;
  for (const s of steps) {
    const at = Date.parse(s.at);
    if (!visits.length || at - last > 30 * 60_000) visits.push([]);
    visits[visits.length - 1].push(s);
    last = at;
  }
  return visits.reverse();
}

export const stepText = (que: string) =>
  que === 'click:save-contact'
    ? 'Saved your contact'
    : `${que.startsWith('read:') ? 'Read' : 'Opened'} ${que === 'view:card' ? 'your Card' : que === 'view:pro' ? 'the Professional page' : label(que)}`;
