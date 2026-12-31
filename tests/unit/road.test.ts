import { describe, it, expect } from 'vitest';
import { bikePose, bikeFrame, ROAD, sampleRoad } from '../../src/motion/visuals/road';

type FakePath = Parameters<typeof bikePose>[0];
/** happy-dom has no path geometry, so the path is described by a function of the distance. */
const fake = (length: number, at: (s: number) => [number, number]): FakePath => ({
  getTotalLength: () => length,
  getPointAtLength: (s: number) => {
    const [x, y] = at(s);
    return { x, y } as DOMPoint;
  },
});
// Heading east, then turning clockwise on screen (a right-hand curve) or anticlockwise (left).
const curve = (side: 1 | -1, r = 100) =>
  fake(r * Math.PI, (s) => [r * Math.sin(s / r), side * r * (1 - Math.cos(s / r))]);

describe('bikePose', () => {
  it('follows the path and reports its heading', () => {
    const pose = bikePose(
      fake(100, (s) => [s, 10]),
      0.5,
    );
    expect(pose).toMatchObject({ x: 50, y: 10, angle: 0, lean: 0 });
  });
  it('leans opposite ways in right and left curves', () => {
    expect(bikePose(curve(1), 0.5).lean).toBeGreaterThan(0);
    expect(bikePose(curve(-1), 0.5).lean).toBeLessThan(0);
  });
  it('keeps the lean within 35 degrees, even in a very tight turn', () => {
    const corner = (side: 1 | -1) => fake(100, (s) => (s < 50 ? [s, 0] : [50, side * (s - 50)]));
    expect(bikePose(corner(1), 0.5).lean).toBe(35);
    expect(bikePose(corner(-1), 0.5).lean).toBe(-35);
  });
  it('keeps a sensible heading at both ends and clamps t', () => {
    const path = fake(100, (s) => [100 - s, 0]);
    for (const t of [-1, 0, 1, 2]) expect(Math.abs(bikePose(path, t).angle)).toBe(180);
    expect(bikePose(path, 2).x).toBe(0);
  });
});

describe('the bike on the road', () => {
  const path = sampleRoad(ROAD);
  it('always faces where it is going and is never upside down', () => {
    const facings = new Set<number>();
    for (let t = 0; t <= 1; t += 0.002) {
      const pose = bikePose(path, t);
      const frame = bikeFrame(pose);
      const dx = Math.cos((pose.angle * Math.PI) / 180);
      if (Math.abs(dx) > 0.05) expect(frame.facing).toBe(Math.sign(dx));
      expect(Math.abs(frame.pitch)).toBeLessThanOrEqual(22);
      expect(frame.sy).toBeGreaterThan(0);
      facings.add(frame.facing);
    }
    expect(facings).toEqual(new Set([1, -1])); // the hairpins turn it round
  });
  it('levels out while it turns round, and takes the turn it is given', () => {
    const climbing = { x: 0, y: 300, angle: -89, lean: 0 };
    expect(Math.abs(bikeFrame(climbing).pitch)).toBeLessThan(1);
    expect(bikeFrame({ ...climbing, angle: -10 }).pitch).toBeCloseTo(-10);
    // half way through the eased turn it is narrow, but never flat
    expect(bikeFrame(climbing, 0).sx).toBeCloseTo(0.12);
    expect(bikeFrame(climbing, -0.5).sx).toBe(-0.5);
    expect(bikeFrame({ ...climbing, angle: -10 }).sx).toBe(1);
  });
  it('stays inside the picture all along the road', () => {
    for (let t = 0.07; t <= 0.97; t += 0.005) {
      const pose = bikePose(path, t);
      // 110 units from the contact point to either end, 1.08 larger on phones
      const half = 110 * bikeFrame(pose).scale * 1.08;
      expect(pose.x - half).toBeGreaterThan(-12);
      expect(pose.x + half).toBeLessThan(806);
    }
  });
  it('gets smaller as the road goes into the distance', () => {
    expect(bikeFrame(bikePose(path, 1)).scale).toBeLessThan(bikeFrame(bikePose(path, 0.05)).scale);
  });
});
