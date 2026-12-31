import { describe, it, expect } from 'vitest';
import { STOPS, apertureToView, bladeOpening, bladePath } from '../../src/motion/visuals/lens';

describe('aperture', () => {
  it('a wide aperture blurs more and keeps a smaller sharp area than a narrow one', () => {
    expect(apertureToView(1.8).blur).toBeGreaterThan(apertureToView(16).blur);
    expect(apertureToView(1.8).radius).toBeLessThan(apertureToView(16).radius);
  });
  it('changes monotonically through every stop', () => {
    expect([...STOPS]).toEqual([1.8, 2.8, 4, 5.6, 8, 11, 16]);
    for (let i = 1; i < STOPS.length; i++) {
      expect(apertureToView(STOPS[i]).blur).toBeLessThan(apertureToView(STOPS[i - 1]).blur);
      expect(apertureToView(STOPS[i]).radius).toBeGreaterThan(apertureToView(STOPS[i - 1]).radius);
      // the iris itself does the opposite, as in a real lens: it closes
      expect(bladeOpening(STOPS[i])).toBeLessThan(bladeOpening(STOPS[i - 1]));
    }
  });
  it('still shows more of the sharp scene through the closed iris', () => {
    const visible = (f: number) => apertureToView(f).radius * bladeOpening(f);
    for (let i = 1; i < STOPS.length; i++)
      expect(visible(STOPS[i])).toBeGreaterThan(visible(STOPS[i - 1]));
  });
  it('clamps outside f/1.8 to f/16', () => {
    expect(apertureToView(1)).toEqual(apertureToView(1.8));
    expect(apertureToView(22)).toEqual(apertureToView(16));
  });
  it('draws seven blades', () => {
    expect(bladePath(2.8).match(/M/g)).toHaveLength(7);
    expect(bladePath(2.8)).not.toContain('NaN');
  });
});
