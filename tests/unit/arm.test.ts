import { describe, it, expect } from 'vitest';
import { solveArm } from '../../src/motion/visuals/arm';

const L1 = 92;
const L2 = 84;
const forward = ({ shoulder, elbow }: { shoulder: number; elbow: number }) => ({
  x: L1 * Math.cos(shoulder) + L2 * Math.cos(shoulder + elbow),
  y: L1 * Math.sin(shoulder) + L2 * Math.sin(shoulder + elbow),
});

// 20 targets inside the ring between |l1 - l2| and l1 + l2, all around the base.
const targets = Array.from({ length: 20 }, (_, i) => {
  const angle = (i / 20) * Math.PI * 2 + 0.1;
  const radius = 20 + ((i * 37) % 150);
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
});

describe('solveArm', () => {
  it('lands within 0.01 of every reachable target', () => {
    for (const t of targets) {
      const pose = solveArm(t, L1, L2);
      expect(pose.reached).toBe(true);
      const tip = forward(pose);
      expect(Math.hypot(tip.x - t.x, tip.y - t.y)).toBeLessThan(0.01);
    }
  });

  it('keeps the elbow above the line from the base to the target', () => {
    for (const t of targets.filter((p) => Math.abs(p.x) > 1)) {
      const { shoulder } = solveArm(t, L1, L2);
      const elbow = { x: L1 * Math.cos(shoulder), y: L1 * Math.sin(shoulder) };
      const lineY = (t.y / t.x) * elbow.x;
      expect(elbow.y).toBeGreaterThanOrEqual(lineY - 1e-6);
    }
  });

  it('stretches fully toward a target that is too far', () => {
    const pose = solveArm({ x: 300, y: 400 }, L1, L2);
    expect(pose.reached).toBe(false);
    expect(pose.elbow).toBeCloseTo(0, 6);
    expect(pose.shoulder).toBeCloseTo(Math.atan2(4, 3), 6);
  });

  it('folds to the nearest point for a target that is too close', () => {
    const pose = solveArm({ x: 2, y: 1 }, L1, L2);
    expect(pose.reached).toBe(false);
    const tip = forward(pose);
    expect(Math.hypot(tip.x, tip.y)).toBeCloseTo(L1 - L2, 6);
  });

  it('returns finite numbers for a target at the base', () => {
    for (const l2 of [L2, L1]) {
      const pose = solveArm({ x: 0, y: 0 }, L1, l2);
      expect(Number.isFinite(pose.shoulder)).toBe(true);
      expect(Number.isFinite(pose.elbow)).toBe(true);
    }
  });
});
