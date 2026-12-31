/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { modules } from '../../src/motion/modules/index';
import { drawLine } from '../../src/motion/modules/draw-line';

function makeCtx() {
  const created: any[] = [];
  const tweens: any[] = [];
  const tween = () => {
    const t = {
      kill: vi.fn(),
      timeScale: vi.fn(),
      play: vi.fn(),
      pause: vi.fn(),
      scrollTrigger: { kill: vi.fn() },
    };
    tweens.push(t);
    return t;
  };
  const ctx: any = {
    gsap: {
      to: vi.fn(tween),
      from: vi.fn(tween),
      fromTo: vi.fn(tween),
      set: vi.fn(),
      quickTo: vi.fn(() => vi.fn()),
      killTweensOf: vi.fn(),
      getProperty: vi.fn(() => 0),
      delayedCall: vi.fn(),
      ticker: { add: vi.fn(), remove: vi.fn() },
      timeline: vi.fn(() => {
        const tl: any = { kill: vi.fn(), scrollTrigger: { kill: vi.fn() } };
        tl.to = vi.fn(() => tl);
        tl.fromTo = vi.fn(() => tl);
        TIMELINES.push(tl);
        return tl;
      }),
    },
    ScrollTrigger: {
      create: vi.fn((cfg) => {
        const st = { cfg, kill: vi.fn() };
        created.push(st);
        return st;
      }),
    },
    SplitText: { create: vi.fn() },
    finePointer: true,
    options: {},
  };
  return { ctx, created, tweens };
}
const TIMELINES: any[] = [];
beforeEach(() => {
  document.body.innerHTML = '';
  TIMELINES.length = 0;
});

describe('modules B', () => {
  it('stack-cards animates every card but the last and cleans up', () => {
    document.body.innerHTML =
      '<div id="el"><div data-card></div><div data-card></div><div data-card></div></div>';
    const { ctx, tweens } = makeCtx();
    const cleanup = modules['stack-cards'](document.getElementById('el')!, ctx) as () => void;
    expect(ctx.gsap.timeline).toHaveBeenCalledTimes(2);
    cleanup();
    TIMELINES.forEach((t) => expect(t.kill).toHaveBeenCalled());
    expect(tweens).toHaveLength(0);
  });
  it('draw-line activates entries on enter and deactivates on leave back', () => {
    document.body.innerHTML =
      '<div id="el"><span data-line-fill></span><div data-entry></div><div data-entry></div></div>';
    const { ctx, created } = makeCtx();
    const cleanup = drawLine(document.getElementById('el')!, ctx) as () => void;
    const entry = document.querySelector('[data-entry]')!;
    const st = created.find((s) => s.cfg.trigger === entry);
    st.cfg.onEnter();
    expect(entry.hasAttribute('data-active')).toBe(true);
    st.cfg.onLeaveBack();
    expect(entry.hasAttribute('data-active')).toBe(false);
    cleanup();
    created.forEach((s) => expect(s.kill).toHaveBeenCalled());
  });
});
