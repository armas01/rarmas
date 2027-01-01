import { describe, it, expect } from 'vitest';
import { gathered } from '../../src/motion/visuals/gather';

describe('gathered', () => {
  it('is loose below the screen and in place by the middle of it', () => {
    expect(gathered(1.2)).toBe(0);
    expect(gathered(0.45)).toBe(1);
    expect(gathered(-2)).toBe(1);
  });
  it('only ever moves forward as the print rises', () => {
    const steps = [1, 0.9, 0.8, 0.7, 0.6, 0.5].map(gathered);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });
});
