// Invented people, to try the dashboard on a computer with ?demo. They are the same on every load.
import type { Panel, Person, Step } from './model';

const NAMES = ['Ana', 'Tom', 'Julia', 'Diego', 'Mei', 'Sofía', 'Omar', 'Elena', 'Lucas P.'];
const ORIGINS = ['linkedin.com', null, 'linkedin.com', 'google.com', 'linkedin.com', null, 'github.com'];
const READS = ['strategy', 'agents', 'path', 'projects', 'linkedin', 'photos', 'contact'];
const UTM: (Record<string, string> | null)[] = [
  { source: 'linkedin', medium: 'post', campaign: 'strategy-post' },
  null,
  null,
  { source: 'newsletter', medium: 'email' },
];
const CLICKS = ['save-contact', 'linkedin', 'project-lucas', 'email', 'project-ai-designing'];

export function sample(days: number): Panel {
  const now = Date.now();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(now);
  const day = (back: number) => new Date(Date.parse(today) - back * 86400_000).toISOString().slice(0, 10);
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;

  const people: Person[] = [];
  for (let i = 0; i < 46; i++) {
    const last = i === 0 ? 0 : Math.floor((i * i) / 24);
    const again = i % 3 === 0 ? [last + 2 + rnd(5), ...(i % 2 ? [] : [last + 9 + rnd(6)])] : [];
    const came = [last, ...again].filter((d) => d < days);
    const far = 1 + rnd(READS.length);
    const clicks = CLICKS.filter(() => rnd(4) === 0);
    const person: Person = {
      id: `${(rnd(0xffffff) + 0x1000000).toString(16).slice(-6)}a${i % 10}-0000-4000-8000-000000000000`,
      name: i % 3 === 0 && i / 3 < NAMES.length ? NAMES[i / 3] : null,
      visits: 1 + again.length,
      first: new Date(now - (Math.max(last, ...again) * 86400 + 3000) * 1000).toISOString(),
      seen: new Date(now - (i === 0 ? 40_000 : last * 86400_000 + 5_000_000 + i * 60_000)).toISOString(),
      origin: ORIGINS[i % ORIGINS.length],
      event: i % 6 === 0 ? 'Sample Hack' : null,
      entry: i % 6 ? '/' : '/card/',
      utm: UTM[i % UTM.length],
      lang: i % 4 ? 'es-CL' : 'en-US',
      device: i % 2 ? 'computer' : 'phone',
      did: [
        'view:pro',
        ...READS.slice(0, far).map((r) => `read:${r}`),
        ...clicks.map((c) => `click:${c}`),
        ...[25, 50, 75, 90].slice(0, Math.ceil(far / 2)).map((d) => `scroll:${d}`),
        ...(far > 3 ? ['time:60'] : []),
      ],
      days: came.map(day),
      back: again.length > 0,
      done: false,
    };
    if (came.length) people.push(person);
  }
  const byDay = Array.from({ length: days }, (_, i) => ({
    day: day(i),
    views:
      Math.max(0, 7 + rnd(8) - (i % 7 > 4 ? 6 : 0)) + people.filter((p) => p.days.includes(day(i))).length,
  }));
  const views = byDay.reduce((n, d) => n + d.views, 0);
  const n = people.length;
  return {
    now: new Date(now).toISOString(),
    today,
    views,
    before: { views: Math.round(views * 0.8), visitors: Math.max(0, n - 6), returning: 4, named: 9 },
    byDay,
    people,
  };
}

export function sampleSteps(p: Person): Step[] {
  return p.did.map((que, i) => ({
    que,
    at: new Date(Date.parse(p.seen) - (p.did.length - i) * 25_000).toISOString(),
  }));
}
