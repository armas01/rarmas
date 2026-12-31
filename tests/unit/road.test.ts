import { describe, it, expect } from 'vitest';
import { TALL, bend, bendPath, bendX, bikePose } from '../../src/motion/visuals/road';

describe('a stretch of road', () => {
  it('starts and ends on the middle line and reaches its peak half way down', () => {
    for (const peak of [560, 440]) {
      expect(bendX(500, peak, 0)).toBeCloseTo(500, 0);
      expect(bendX(500, peak, TALL / 2)).toBe(peak);
      expect(bendX(500, peak, TALL)).toBeCloseTo(500, 0);
    }
  });
  it('never leaves the band between the middle and its peak', () => {
    for (let y = 0; y <= TALL; y += 10) {
      expect(bendX(36, 44, y)).toBeGreaterThanOrEqual(36 - 0.01);
      expect(bendX(36, 44, y)).toBeLessThanOrEqual(44 + 0.01);
    }
  });
  it('joins the next stretch, on the other side, without a corner', () => {
    const [, out] = bend(500, 560);
    const [into] = bend(500, 440);
    // The last control of one and the first of the next, mirrored through the join.
    expect(into[1][0] - 500).toBe(500 - out[2][0]);
    expect(into[1][1]).toBe(TALL - out[2][1]);
  });
  it('comes down straight after the last stop', () => {
    const [, out] = bend(500, 560, true);
    expect(out[2][0]).toBe(out[3][0]);
  });
  it('runs a little past a join, but not past the end of the road', () => {
    const ys = (d: string) =>
      d
        .match(/-?[\d.]+/g)!
        .map(Number)
        .filter((_, i) => i % 2);
    expect(Math.min(...ys(bendPath(500, 560)))).toBeLessThan(0);
    expect(Math.max(...ys(bendPath(500, 560)))).toBeGreaterThan(TALL);
    expect(Math.max(...ys(bendPath(500, 560, true)))).toBe(TALL);
  });
});

describe('bikePose', () => {
  it('faces the way the road goes and keeps that on a straight', () => {
    expect(bikePose(0.5, -1).facing).toBe(1);
    expect(bikePose(-0.5, 1).facing).toBe(-1);
    expect(bikePose(0, -1).facing).toBe(-1);
    expect(bikePose(0, 1).facing).toBe(1);
  });
  it('tilts opposite ways into opposite bends, and only gently', () => {
    expect(bikePose(0.3, 1).tilt).toBeGreaterThan(0);
    expect(bikePose(-0.3, 1).tilt).toBeLessThan(0);
    expect(bikePose(100, 1).tilt).toBe(14);
    expect(bikePose(-100, 1).tilt).toBe(-14);
  });
});
