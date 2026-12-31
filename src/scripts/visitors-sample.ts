// Invented people, to try the dashboard on a computer with ?demo.
import type { Panel } from './visitors';

export function sample(days: number): Panel {
  const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
  const byDay = Array.from({ length: days }, (_, i) => ({
    day: ago(i * 24).slice(0, 10),
    views: Math.max(0, Math.round(6 + 5 * Math.sin(i * 1.7) + (i === 4 ? 14 : 0))),
  }));
  const person = (id: string, name: string | null, visits: number, hours: number, origin: string | null) => ({
    id: `${id}-0000-4000-8000-000000000000`,
    name,
    visits,
    first: ago(hours + visits * 30),
    seen: ago(hours),
    origin,
  });
  return {
    views: byDay.reduce((n, d) => n + d.views, 0),
    visitors: 23,
    returning: 7,
    named: 9,
    byDay,
    origins: [
      { name: 'linkedin.com', n: 11 },
      { name: 'direct', n: 7 },
      { name: 'google.com', n: 4 },
      { name: 'github.com', n: 1 },
    ],
    steps: [
      { name: 'read:strategy', n: 19 },
      { name: 'read:agents', n: 16 },
      { name: 'read:path', n: 12 },
      { name: 'read:projects', n: 11 },
      { name: 'read:photos', n: 6 },
      { name: 'click:cv', n: 8 },
      { name: 'click:linkedin', n: 6 },
      { name: 'click:save-contact', n: 5 },
      { name: 'click:project-lucas', n: 3 },
    ],
    people: [
      {
        ...person('a1f2c3d4', 'Sample Ana', 3, 2, 'linkedin.com'),
        event: 'Sample Hack',
        lang: 'es-CL',
        device: 'phone',
        did: ['read:strategy', 'read:agents', 'click:cv', 'click:save-contact'],
      },
      {
        ...person('7f3ab210', null, 2, 9, 'google.com'),
        event: null,
        lang: 'en-US',
        device: 'computer',
        did: ['read:agents', 'read:projects', 'click:project-lucas'],
      },
      {
        ...person('c09d11e8', 'Sample Tom', 1, 31, null),
        event: null,
        lang: 'en-GB',
        device: 'phone',
        did: ['read:path'],
      },
    ],
  };
}
