import { describe, expect, it } from 'vitest';
import { constellations, project, type Constellation } from '../../src/data/stars';

const at = (key: keyof typeof constellations, name: string) => {
  const c: Constellation = constellations[key];
  return project(c.stars[name], c.centre, c.up);
};

describe('project', () => {
  it('puts the centre at the origin', () => {
    const p = project({ ra: 5.6, dec: -1 }, { ra: 5.6, dec: -1 }, 'north');
    expect(Math.hypot(p.x, p.y)).toBeCloseTo(0, 10);
  });

  it('puts east left with north up, and right with south up', () => {
    const centre = { ra: 6, dec: 0 };
    const east = { ra: 6.2, dec: 0 };
    expect(project(east, centre, 'north').x).toBeLessThan(0);
    expect(project(east, centre, 'south').x).toBeGreaterThan(0);
  });

  it('shows Orion upside down, as from Santiago', () => {
    expect(at('orion', 'Rigel').y).toBeLessThan(at('orion', 'Betelgeuse').y);
    expect(at('orion', 'Betelgeuse').x).toBeGreaterThan(at('orion', 'Bellatrix').x);
  });

  it('shows the Southern Cross upright', () => {
    expect(at('crux', 'Gacrux').y).toBeLessThan(at('crux', 'Acrux').y);
  });

  it('keeps the belt nearly straight', () => {
    const [a, b, c] = ['Mintaka', 'Alnilam', 'Alnitak'].map((n) => at('orion', n));
    const span = Math.hypot(c.x - a.x, c.y - a.y);
    const off = Math.abs((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / span;
    // The real belt is slightly bent: about 3% of its span at Alnilam
    expect(off / span).toBeLessThan(0.035);
  });
});

describe('constellation lines', () => {
  it('only join stars that exist', () => {
    for (const c of Object.values<Constellation>(constellations))
      for (const chain of c.lines) for (const name of chain) expect(c.stars[name]).toBeDefined();
  });

  it('draws Scorpius from the claws down the tail to the sting', () => {
    const [head, body] = constellations.scorpius.lines;
    expect(head).toEqual(['Graffias', 'Dschubba', 'Fang']);
    expect(body.slice(0, 3)).toEqual(['Dschubba', 'Alniyat', 'Antares']);
    expect(body.at(-1)).toBe('Shaula');
  });
});
