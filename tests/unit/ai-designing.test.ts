import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { items, filterItems, progress, ui, GROUPS } from '../../src/content/ai-designing';
import { projectId, freeId, projectUrlOk, createSaver } from '../../src/scripts/ai-designing/checklist';

const demos = items.filter((i) => i.demo);

describe('AI Designing entries', () => {
  it('has 102 entries in group order', () => {
    expect(items).toHaveLength(102);
    expect(GROUPS.map((g) => items.filter((i) => i.group === g).length)).toEqual([36, 6, 14, 6, 40]);
    expect(items.map((i) => GROUPS.indexOf(i.group))).toEqual(
      items.map((i) => GROUPS.indexOf(i.group)).sort((a, b) => a - b),
    );
  });
  it('has unique, database-safe ids', () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    for (const i of items) expect(i.id).toMatch(/^[a-z0-9-]{1,60}$/);
  });
  it('is written in both languages, bodies of at most 240 characters', () => {
    for (const i of items)
      for (const l of ['en', 'es'] as const) {
        expect(i.title[l].trim(), i.id).not.toBe('');
        expect(i.body[l].trim(), i.id).not.toBe('');
        expect(i.body[l].length, `${i.id} ${l}`).toBeLessThanOrEqual(240);
      }
  });
  it('has page strings in both languages with the same keys', () => {
    expect(Object.keys(ui.es).sort()).toEqual(Object.keys(ui.en).sort());
  });
  it('has exactly 16 demos, all principles, each with a file', () => {
    expect(demos).toHaveLength(16);
    for (const i of demos) {
      expect(i.group).toBe('principles');
      expect(existsSync(resolve(`src/scripts/ai-designing/demos/${i.demo}.ts`)), i.demo).toBe(true);
    }
  });
  it('mounts and unmounts every demo with a real control', async () => {
    for (const i of demos) {
      const { mount } = await import(`../../src/scripts/ai-designing/demos/${i.demo}.ts`);
      const el = document.createElement('div');
      document.body.append(el);
      const cleanup = mount(el);
      expect(el.querySelector('[data-run]'), i.demo).not.toBeNull();
      cleanup();
      expect(el.innerHTML, i.demo).toBe('');
      el.remove();
    }
  });
});

describe('filterItems', () => {
  it('ignores accents and case', () => {
    expect(filterItems(items, 'ilusion', null, 'es').map((i) => i.id)).toContain('labor-illusion');
    expect(filterItems(items, 'ILUSIÓN', null, 'es').map((i) => i.id)).toContain('labor-illusion');
  });
  it('treats typographic and straight apostrophes the same', () => {
    const typed = filterItems(items, "fitts's", null, 'en').map((i) => i.id);
    expect(typed).toContain('fitts-law');
    expect(filterItems(items, 'fitts’s', null, 'en').map((i) => i.id)).toEqual(typed);
  });
  it('filters by group and requires every word', () => {
    expect(filterItems(items, '', 'hacks', 'en')).toHaveLength(14);
    expect(filterItems(items, '  ', null, 'en')).toHaveLength(102);
    expect(filterItems(items, 'labor illusion', null, 'en').map((i) => i.id)).toEqual(['labor-illusion']);
    expect(filterItems(items, 'labor illusion', 'must', 'en')).toEqual([]);
    expect(filterItems(items, 'zzzzqq', null, 'en')).toEqual([]);
  });
});

describe('progress', () => {
  const list = items.slice(0, 4);
  it('counts done and leaves not-applicable out of the total', () => {
    const checks = { [list[0].id]: 'done', [list[1].id]: 'na', [list[2].id]: 'todo' } as const;
    expect(progress(list, checks)).toEqual({ done: 1, total: 3 });
  });
  it('treats unmarked entries as to do', () => {
    expect(progress(list, {})).toEqual({ done: 0, total: 4 });
  });
});

describe('project fields', () => {
  it('makes a database-safe id from the name', () => {
    expect(projectId('Mi Página Ñandú 2!')).toBe('mi-pagina-nandu-2');
    expect(projectId('  --  ')).toBe('');
    expect(projectId('a'.repeat(39) + ' b')).toBe('a'.repeat(39));
  });
  it('spells out letters that have no accent to strip', () => {
    expect(projectId('Straße Øl Æon Łódź')).toBe('strasse-ol-aeon-lodz');
  });
  it('numbers an id that is taken, within 40 characters', () => {
    expect(freeId('c', [])).toBe('c');
    expect(freeId('c', ['c', 'c-2'])).toBe('c-3');
    const long = 'a'.repeat(40);
    expect(freeId(long, [long])).toBe(`${'a'.repeat(38)}-2`);
  });
  it('accepts only https links or paths on this site', () => {
    for (const ok of ['https://rarmas.cl', '/', '/ai-designing/']) expect(projectUrlOk(ok), ok).toBe(true);
    for (const bad of ['http://x.cl', 'javascript:alert(1)', '//evil.cl', '/a b', 'https://a b', '/A'])
      expect(projectUrlOk(bad), bad).toBe(false);
  });
});

describe('createSaver', () => {
  const tick = () => new Promise((r) => setTimeout(r));
  it('sends one write at a time and finishes on the latest value', async () => {
    const sent: string[] = [];
    let answer!: (ok: boolean) => void;
    const saver = createSaver('a', (v) => {
      sent.push(v);
      return new Promise<boolean>((r) => (answer = r));
    });
    const results: string[] = [];
    saver.set('b', (r) => results.push(r));
    saver.set('c', (r) => results.push(r));
    saver.set('d', (r) => results.push(r));
    expect(sent).toEqual(['b']);
    answer(false);
    await tick();
    expect(saver.value).toBe('d');
    expect(sent).toEqual(['b', 'd']);
    answer(true);
    await tick();
    expect(results).toEqual(['saved']);
    expect(saver.busy).toBe(false);
  });
  it('goes back to the last confirmed value when the latest write fails', async () => {
    const saver = createSaver('a', () => Promise.resolve(false));
    const results: string[] = [];
    saver.set('b', (r) => results.push(r));
    await tick();
    expect(saver.value).toBe('a');
    expect(results).toEqual(['failed']);
  });
  it('moves its version on when written and again when the write ends', async () => {
    const saver = createSaver('a', () => Promise.resolve(true));
    const before = saver.version;
    saver.set('b', () => {});
    const during = saver.version;
    await tick();
    expect(during).toBeGreaterThan(before);
    expect(saver.version).toBeGreaterThan(during);
  });
  it('treats a thrown request as a failure', async () => {
    const saver = createSaver('a', () => Promise.reject(new Error('offline')));
    saver.set('b', () => {});
    await tick();
    expect(saver.value).toBe('a');
    expect(saver.busy).toBe(false);
  });
});
