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

describe('final wording', () => {
  const en = getContent('en');
  const es = getContent('es');
  it('ends About by pointing further down', () => {
    expect(en.about.body).toMatch(/Further down, beyond the CV, is what I do when nobody's asking\.$/);
    expect(es.about.body).toMatch(/Más abajo, más allá del CV, está lo que hago cuando nadie me lo pide\.$/);
  });
  it('promises no story or photos that are not there yet', () => {
    expect(JSON.stringify([en.work, es.work])).not.toMatch(/coming soon|viene pronto|progress|En desarrollo/);
    expect(en.contact.footerNote).toBe('Built in Santiago.');
    expect(es.contact.footerNote).toBe('Hecho en Santiago.');
  });
  it('names the teaching role as the CV does', () => {
    expect(en.timeline.entries[2]).toMatchObject({
      role: 'Teaching Assistant, later Lead',
      body: 'Taught software, optimization, calculus and programming; led the Manufacturing Processes team from July 2024.',
    });
    expect(es.timeline.entries[2]).toMatchObject({
      role: 'Ayudante y luego Ayudante Coordinador',
      body: 'Enseñé software, optimización, cálculo y programación; lideré el equipo de Procesos de Manufactura desde julio de 2024.',
    });
  });
  it('calls the 2024 build a capstone and an assistant in Spanish', () => {
    expect(es.work.projects[2].summary).toMatch(/^Proyecto capstone/);
    expect(es.work.projects[2].title).toMatch(/asistente de press de banca/i);
    expect(JSON.stringify(es)).not.toMatch(/Proyecto de título|[Ss]potter/);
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
