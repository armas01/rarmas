import { describe, it, expect } from 'vitest';
import { blendAt, ridge } from '../../src/motion/visuals/backdrop';

describe('blendAt', () => {
  const tops = [0, 1000, 2000, 2200, 4000];
  it('shows one light in the middle of a section', () => {
    expect(blendAt(500, tops, 400)).toEqual({ from: 0, to: 0, t: 0 });
    expect(blendAt(3000, tops, 400)).toEqual({ from: 3, to: 3, t: 0 });
  });
  it('is halfway on a boundary', () => {
    expect(blendAt(1000, tops, 400)).toEqual({ from: 0, to: 1, t: 0.5 });
  });
  it('holds the first and last lights beyond the ends', () => {
    expect(blendAt(-300, tops, 400)).toEqual({ from: 0, to: 0, t: 0 });
    expect(blendAt(9000, tops, 400)).toEqual({ from: 4, to: 4, t: 0 });
  });
  it('never skips a section shorter than the zone', () => {
    // 2000 to 2200: the fades on both sides shrink to meet in its middle.
    expect(blendAt(2100, tops, 400)).toMatchObject({ t: 0 });
    expect(blendAt(2100, tops, 400).to).toBe(2);
    expect(blendAt(2050, tops, 400)).toMatchObject({ from: 1, to: 2 });
    expect(blendAt(2150, tops, 400)).toMatchObject({ from: 2, to: 3 });
  });
  it('moves evenly, without jumps', () => {
    let last = 0;
    for (let y = 0; y <= 4400; y += 5) {
      const { from, to, t } = blendAt(y, tops, 400);
      const at = from + (to - from) * t;
      expect(at).toBeGreaterThanOrEqual(last);
      expect(at - last).toBeLessThan(0.11);
      last = at;
    }
  });
});

describe('ridge', () => {
  it('stays inside its band', () => {
    for (const layer of [0, 1, 2] as const)
      for (let u = 0; u <= 1.3; u += 0.01) {
        expect(ridge(layer, u)).toBeGreaterThanOrEqual(0);
        expect(ridge(layer, u)).toBeLessThanOrEqual(1);
      }
  });
});
