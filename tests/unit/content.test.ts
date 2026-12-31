/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest';
import raw from '../../src/content/content.json';
import { ContentSchema, content, getContent } from '../../src/content/schema';

describe('content', () => {
  it('placeholder content parses', () => {
    expect(content.hero.headline.length).toBeGreaterThan(0);
    expect(content.stats).toHaveLength(4);
    expect(content.work.projects).toHaveLength(3);
    expect(content.timeline.entries).toHaveLength(4);
  });
  it('rejects missing headline', () => {
    const broken = structuredClone(raw) as any;
    delete broken.hero.headline;
    expect(ContentSchema.safeParse(broken).success).toBe(false);
  });
  it('rejects non-numeric stat value', () => {
    const broken = structuredClone(raw) as any;
    broken.stats[0].value = 'twelve';
    expect(ContentSchema.safeParse(broken).success).toBe(false);
  });
  it('rejects unknown chapter id', () => {
    const broken = structuredClone(raw) as any;
    broken.beyond.chapters[0].id = 'sparkles';
    expect(ContentSchema.safeParse(broken).success).toBe(false);
  });
});

describe('locales', () => {
  it('Spanish content is complete and swaps paths', async () => {
    const { getContent, otherLocalePath } = await import('../../src/content/schema');
    const es = getContent('es');
    expect(es.hero.headline).not.toBe(getContent('en').hero.headline);
    expect(es.nav.views.map((v) => v.href)).toEqual(['/es/', '/es/card/']);
    expect(otherLocalePath('/', 'en')).toBe('/es/');
    expect(otherLocalePath('/life/', 'en')).toBe('/es/life/');
    expect(otherLocalePath('/es/card/', 'es')).toBe('/card/');
    expect(otherLocalePath('/es/', 'es')).toBe('/');
  });
});

describe.each(['en', 'es'] as const)('two spaces facts (%s)', (locale) => {
  const c = getContent(locale);
  it('has two views, the CV role, five chapters and the public projects', () => {
    expect(c.nav.views.map((v) => v.href)).toEqual(locale === 'es' ? ['/es/', '/es/card/'] : ['/', '/card/']);
    expect(c.nav.links.map((l) => l.href)).toEqual(['#work', '#agents', '#timeline', '#beyond', '#projects']);
    expect(c.card.role).toBe('Strategy & Planning Analyst');
    expect(c.beyond.chapters.map((x) => x.id)).toEqual([
      'astronomy',
      'photography',
      'motorcycling',
      'robotics',
      'adventure',
    ]);
    expect(c.projects.items.map((p) => p.id)).toEqual(['agricultura', 'ai-designing', 'lucas', 'macropad']);
    expect(c.projects.items[0]).toMatchObject({ href: null, ownerHref: '/agricultura/' });
  });
  it('publishes no old ranking, dollar figures or phone number', () => {
    // "$100" (the spotter's cost) is allowed; thousands, millions and billions are not.
    expect(JSON.stringify(c)).not.toMatch(/931|1[.,]4 ?%|\$ ?\d[\d.,]*\s?[KMB]|\+56/);
  });
});
