import { describe, expect, it } from 'vitest';
import { clickName, depths, entryOf, originOf } from '../../src/scripts/visitor/record';
import { dropToken, keepToken, readToken } from '../../src/scripts/visitor/token';
import {
  LANES,
  campaigns,
  change,
  fillDays,
  followUps,
  journey,
  label,
  lanes,
  matches,
  readView,
  scrolled,
  stepText,
  summary,
  visitsOf,
  type Panel,
  type Person,
} from '../../src/scripts/visitors/model';

const link = (html: string) => {
  const box = document.createElement('div');
  box.innerHTML = html;
  return box.querySelector('a')!;
};

describe('visitor token', () => {
  it('is kept in a cookie and can be dropped', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(readToken(document)).toBeNull();
    keepToken(document, id);
    expect(readToken(document)).toBe(id);
    dropToken(document);
    expect(readToken(document)).toBeNull();
  });
});

describe('what is recorded', () => {
  it('names a link by its purpose, never by its address', () => {
    expect(clickName(link('<a href="/cv/Rodo-Armas-CV.pdf">'))).toBe('click:cv');
    expect(clickName(link('<a href="/rodo-armas.vcf">'))).toBe('click:save-contact');
    expect(clickName(link('<a href="mailto:x@example.com">'))).toBe('click:email');
    expect(clickName(link('<a href="https://www.linkedin.com/feed/update/1/">'))).toBe('click:linkedin');
    expect(clickName(link('<li data-project="ai-designing"><a href="/ai-designing/"></a></li>'))).toBe(
      'click:project-ai-designing',
    );
    expect(clickName(link('<a href="#path">'))).toBe('click:cta-path');
    expect(clickName(link('<header><a href="/es/#path"></a></header>'))).toBe('click:nav-path');
    expect(clickName(link('<a href="/privacy/">'))).toBeNull();
    expect(clickName(link('<a href="https://evil.example/linkedin.com/">'))).toBeNull();
  });
  it('fits what the database accepts, whatever the project is called', () => {
    const name = clickName(link(`<li data-project="${'Ñandú largo '.repeat(6)}"><a href="/x/"></a></li>`));
    expect(name).toMatch(/^(view|read|click):[a-z0-9-]{1,30}$/);
  });
  it('keeps the first page and the campaign, and nothing else in the address', () => {
    const at = (path: string) => entryOf(new URL(path, 'https://rarmas.cl') as unknown as Location);
    expect(at('/es/?utm_source=linkedin&utm_medium=post&email=a@b.cl')).toEqual({
      entrada: '/es/',
      utm: { source: 'linkedin', medium: 'post' },
    });
    expect(at('/?utm_campaign=%3Cb%3Ehola').utm).toEqual({ campaign: 'bhola' });
    expect(at('/card/').utm).toBeNull();
  });
  it('marks how far down the page they got', () => {
    expect(depths(0, 1000)).toEqual([]);
    expect(depths(510, 1000)).toEqual([25, 50]);
    expect(depths(1000, 1000)).toEqual([25, 50, 75, 90]);
    expect(depths(10, 0)).toEqual([]);
  });
  it('keeps only the name of the site they came from', () => {
    expect(originOf('https://www.linkedin.com/in/someone?trk=1', 'rarmas.cl')).toBe('linkedin.com');
    expect(originOf('https://rarmas.cl/card/', 'rarmas.cl')).toBeNull();
    expect(originOf('', 'rarmas.cl')).toBeNull();
  });
});

describe('dashboard', () => {
  it('reads well', () => {
    expect(label('read:agents')).toBe('Agentic AI');
    expect(label('click:project-lucas')).toBe('Lucas');
    expect(label('linkedin.com')).toBe('LinkedIn');
    expect(label('news.example.com')).toBe('news.example.com');
  });
  it('tells scrolling, time and places in words', () => {
    expect(stepText('scroll:50')).toBe('Scrolled 50 % of the page');
    expect(stepText('time:180')).toBe('Stayed three minutes');
    expect(stepText('click:nav-agents')).toBe('Went to Agentic AI');
  });
  it('shows quiet days as zero', () => {
    expect(fillDays([{ day: '2027-01-01', views: 4 }], 3, '2027-01-02')).toEqual([
      { day: '2026-12-31', views: 0 },
      { day: '2027-01-01', views: 4 },
      { day: '2027-01-02', views: 0 },
    ]);
  });
});

const NOW = '2027-01-02T12:00:00Z';
const person = (id: string, over: Partial<Person> = {}): Person => ({
  id: `${id}-0000-4000-8000-000000000000`,
  name: null,
  visits: 1,
  first: NOW,
  seen: '2027-01-02T10:00:00Z',
  origin: null,
  event: null,
  lang: null,
  device: null,
  did: ['view:pro'],
  days: ['2027-01-02'],
  back: false,
  done: false,
  ...over,
});
const panel = (people: Person[], views = 9): Panel => ({
  now: NOW,
  today: '2027-01-02',
  views,
  before: { views: 0, visitors: 0, returning: 0, named: 0 },
  byDay: [],
  people,
});

describe('dashboard answers', () => {
  const ana = person('aaaaaaaa', {
    name: 'Ana',
    origin: 'linkedin.com',
    back: true,
    did: ['view:pro', 'read:strategy', 'click:cv', 'click:save-contact'],
  });
  const other = person('bbbbbbbb', { seen: '2027-01-02T11:58:00Z', did: ['view:pro', 'read:strategy'] });

  it('says who came in a sentence', () => {
    expect(summary(panel([ana, other]), 7)).toBe(
      '2 people let you remember them in the last 7 days, and 1 came back. LinkedIn brought the most. Strategy is what they read the most.',
    );
    expect(summary(panel([]), 30)).toBe(
      '9 visits in the last 30 days. Nobody has let you remember them yet.',
    );
    expect(summary(panel([], 0), 30)).toBe('No visits in the last 30 days.');
  });
  it('filters by origin, step, day and state', () => {
    const who = (f: string) => [ana, other].filter((p) => matches(p, f, NOW));
    expect(who('origin:linkedin.com')).toEqual([ana]);
    expect(who('origin:direct')).toEqual([other]);
    expect(who('click:cv')).toEqual([ana]);
    expect(who('day:2027-01-02')).toEqual([ana, other]);
    expect(who('is:back')).toEqual([ana]);
    expect(who('is:live')).toEqual([other]);
  });
  it('takes only known filters from the address', () => {
    expect(readView('?days=7&f=read:agents&f=<script>&f=is:back')).toEqual({
      days: 7,
      filters: ['read:agents', 'is:back'],
    });
    expect(readView('?days=9999')).toEqual({ days: 30, filters: [] });
  });
  it('suggests only named people who showed interest and are not done', () => {
    expect(followUps([ana, other])).toEqual([
      { person: ana, why: 'saved your contact, opened your CV and came back' },
    ]);
    expect(followUps([{ ...ana, done: true }])).toEqual([]);
  });
  it('keeps the journey in the order of the page', () => {
    expect(journey([ana, other]).map((c) => c.n)).toEqual([2, 0, 0, 0, 0, 0, 0]);
  });
  it('compares in words, not only with an arrow', () => {
    expect(change(5, 2, 7)).toEqual({ dir: 'up', text: '3 more than the 7 days before' });
    expect(change(2, 2, 7).text).toBe('Same as the 7 days before');
  });
  it('keeps stars of the same day apart', () => {
    const crowd = Array.from({ length: LANES }, (_, i) => person(`aaaaaa${i.toString(16).padStart(2, '0')}`));
    expect(new Set(lanes(crowd).values()).size).toBe(LANES);
  });
  it('splits steps into visits, the newest first', () => {
    const at = (t: string) => ({ que: 'view:pro', at: `2027-01-0${t}:00Z` });
    expect(visitsOf([at('1T10:00'), at('1T10:20'), at('2T09:00')]).map((v) => v.length)).toEqual([1, 2]);
  });
  it('counts campaigns and how much of the page was seen', () => {
    const p = (did: string[], utm: Record<string, string> | null = null, event: string | null = null) =>
      ({ did, utm, event }) as unknown as Person;
    const people = [
      p(['scroll:25', 'scroll:50'], { campaign: 'post' }),
      p(['scroll:25'], null, 'Hack'),
      p([]),
    ];
    expect(scrolled(people).map((s) => s.n)).toEqual([2, 1, 0, 0]);
    expect(campaigns(people).map((c) => c.key)).toEqual(['campaign:Hack', 'campaign:post']);
    expect(matches(people[0], 'campaign:post', '')).toBe(true);
    expect(readView('?f=campaign:post&f=campaign:<b>').filters).toEqual(['campaign:post']);
  });
});
