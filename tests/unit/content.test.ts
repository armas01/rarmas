/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest';
import raw from '../../src/content/content.json';
import { ContentSchema, content, getContent } from '../../src/content/schema';

describe('content', () => {
  it('placeholder content parses', () => {
    expect(content.hero.headline.length).toBeGreaterThan(0);
    expect(content.hero.stars).toHaveLength(3);
    expect(content.strategy.steps).toHaveLength(3);
    expect(content.path.stops).toHaveLength(7);
  });
  it('rejects missing headline', () => {
    const broken = structuredClone(raw) as any;
    delete broken.hero.headline;
    expect(ContentSchema.safeParse(broken).success).toBe(false);
  });
  it('rejects a missing step of Strategy', () => {
    const broken = structuredClone(raw) as any;
    broken.strategy.steps.pop();
    expect(ContentSchema.safeParse(broken).success).toBe(false);
  });
  it('rejects a project on an unknown line', () => {
    const broken = structuredClone(raw) as any;
    broken.projects.items[0].line = 'surf';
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
  it('has two views, the CV role and the public projects', () => {
    expect(c.nav.views.map((v) => v.href)).toEqual(locale === 'es' ? ['/es/', '/es/card/'] : ['/', '/card/']);
    expect(c.nav.links.map((l) => l.href)).toEqual(['#strategy', '#agents', '#path', '#projects', '#photos']);
      '#strategy',
      '#agents',
      '#timeline',
      '#beyond',
      '#projects',
    ]);
    expect(c.card.role).toBe('Strategy & Planning Analyst');
    expect(c.projects.items.map((p) => [p.id, p.line])).toEqual([
      ['agricultura', 'hike'],
      ['saldo', 'hike'],
      ['ai-designing', 'tennis'],
      ['lucas', 'ski'],
      ['macropad', 'tennis'],
    ]);
    expect(c.projects.items[1]).toMatchObject({ href: '/saldo/', ownerHref: null });
    expect(c.projects.items[0]).toMatchObject({ href: null, ownerHref: '/agricultura/' });
  });
  it('publishes no old ranking, dollar figures or phone number', () => {
    expect(JSON.stringify(c)).not.toMatch(/931|1[.,]4 ?%|\$ ?\d|\+56/);
  });
});

describe('final wording', () => {
  const en = getContent('en');
  const es = getContent('es');
  it('opens with the approved sentence', () => {
    expect(en.hero.headline).toBe('I plan the route, then build the machine.');
    expect(es.hero.headline).toBe('Trazo la ruta y construyo la máquina.');
  });
  it('keeps the footer note', () => {
    expect(en.contact.footerNote).toBe('Built in Santiago.');
    expect(es.contact.footerNote).toBe('Hecho en Santiago.');
  });
  it('names the teaching role as the CV does', () => {
    expect(en.path.stops[1]).toMatchObject({
      title: 'Teaching Assistant, later Lead',
      body: 'Taught software, optimization, calculus and programming; led the Manufacturing Processes team from July 2024.',
    });
    expect(es.path.stops[1]).toMatchObject({
      title: 'Ayudante y luego Ayudante Coordinador',
      body: 'Enseñé software, optimización, cálculo y programación; lideré el equipo de Procesos de Manufactura desde julio de 2024.',
    });
  });
  it('leaves the bench press out', () => {
    expect(JSON.stringify([en, es])).not.toMatch(/bench|press de banca|[Ss]potter/);
  });
  it('gives both languages the same structure', () => {
    const shape = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.map(shape)
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)]))
          : typeof v;
    expect(shape(es)).toEqual(shape(en));
  });
  it('says what is counted, and that the Card keeps a copy', () => {
    expect(en.privacy.sections[0].body).toBe(
      "When you open the Professional page or the Card, or save my contact, the site records that it happened and when, which page it was, whether you came from a QR code or a link, the event name in the link if it has one, and your browser's language.",
    );
    expect(es.privacy.sections[0].body).toBe(
      'Cuando abres la página profesional o la tarjeta, o guardas mi contacto, el sitio registra que ocurrió y cuándo, en qué página, si llegaste por un código QR o un enlace, el nombre del evento si el enlace lo trae y el idioma de tu navegador.',
    );
    expect(en.privacy.sections[1].body).toContain(
      'The Card keeps a copy of itself in your browser so it opens without signal.',
    );
    expect(es.privacy.sections[1].body).toContain(
      'La tarjeta guarda una copia de sí misma en tu navegador para abrirse sin señal.',
    );
  });
});
