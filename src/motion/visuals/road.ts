import type { MotionModule } from '../types';

type Point = [number, number];
type Curve = [Point, Point, Point, Point];

/** Height of a road segment in its own units. Each stop has one, stretched to the stop's height. */
export const TALL = 1000;

/**
 * The road past one stop: it crosses the middle line at the top, swings out to `peak` half way down
 * and crosses back at the bottom, so that segments on alternate sides join into one road. The `last`
 * one comes back heading straight down.
 */
export function bend(mid: number, peak: number, last = false): [Curve, Curve] {
  // Both sides of a join lie on one straight line, so the road has no corner there.
  const lean = mid + (peak - mid) * 0.6;
  return [
    [
      [mid, 0],
      [lean, 110],
      [peak, 160],
      [peak, 330],
    ],
    [
      [peak, 670],
      [peak, 840],
      [last ? mid : lean, 890],
      [mid, TALL],
    ],
  ];
}

const xy = (p: Point) => p.map((v) => +v.toFixed(1)).join(' ');
/** `k` of the way from `a` past `b`. */
const beyond = (a: Point, b: Point, k: number): Point => [b[0] + (b[0] - a[0]) * k, b[1] + (b[1] - a[1]) * k];

/**
 * The bend as path data. It runs a little past each join, so that a segment cut at its edge has no
 * notch there.
 */
export function bendPath(mid: number, peak: number, last = false): string {
  const [a, b] = bend(mid, peak, last);
  const over = 0.3;
  const end = last ? '' : ` L${xy(beyond(b[2], b[3], over))}`;
  return `M${xy(beyond(a[1], a[0], over))} L${xy(a[0])} C${a.slice(1).map(xy).join(' ')} L${xy(b[0])} C${b
    .slice(1)
    .map(xy)
    .join(' ')}${end}`;
}

const cubic = (c: Curve, axis: 0 | 1, t: number) => {
  const u = 1 - t;
  return (
    u * u * u * c[0][axis] + 3 * u * u * t * c[1][axis] + 3 * u * t * t * c[2][axis] + t * t * t * c[3][axis]
  );
};

/** Where the road is across, at `y` (0 to TALL) down the segment. */
export function bendX(mid: number, peak: number, y: number, last = false): number {
  const [a, b] = bend(mid, peak, last);
  if (y > a[3][1] && y < b[0][1]) return peak;
  const curve = y <= a[3][1] ? a : b;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2;
    if (cubic(curve, 1, t) < y) lo = t;
    else hi = t;
  }
  return cubic(curve, 0, lo);
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * How the side view of the bike sits on a stretch that moves `slope` px across for each px down.
 * It faces the way the road goes, keeping `was` where the road runs straight, and tilts gently.
 */
export function bikePose(slope: number, was: 1 | -1): { facing: 1 | -1; tilt: number } {
  const facing = Math.abs(slope) < 0.04 ? was : slope > 0 ? 1 : -1;
  return { facing, tilt: clamp((Math.atan(slope) * 180) / Math.PI / 3, -14, 14) };
}

/** Share of the screen height, from the top, where the bike rides. */
const READING = 0.58;
/** Where the road starts, in px below the top of the list. */
const START = 24;
/** Px the wheel rolls for one degree of turn. */
const ROLL = 0.3;

interface Stretch {
  li: HTMLElement;
  lit: HTMLElement[];
  top: number;
  height: number;
  /** Where the sign stands, from the top of the list. */
  anchor: number;
  mid: number;
  peak: number;
  /** Px for one unit of the segment across. */
  scale: number;
}

const road: MotionModule = (el, { gsap }) => {
  const list = el.querySelector<HTMLElement>('ol');
  const bike = el.querySelector<HTMLElement>('[data-bike]');
  const body = el.querySelector<HTMLElement>('[data-body]');
  const spokes = Array.from(el.querySelectorAll('[data-spin]'));
  const items = Array.from(el.querySelectorAll<HTMLElement>('ol > li'));
  if (!list || !bike || !body || !items.length) return;

  const reels = Array.from(el.querySelectorAll<HTMLElement>('[data-odometer] i'));
  let year = '';
  const roll = (to: string) => {
    if (to === year) return;
    year = to;
    reels.forEach((reel, i) => reel.style.setProperty('--d', to[i]));
  };

  let stretches: Stretch[] = [];
  let listTop = 0;
  const home = { x: 0, y: 0 };
  const state = { y: START };
  // Which way the side view shows, eased from one side to the other.
  const turn = { v: 1, to: 1 as 1 | -1 };
  let tilt = 0;

  const xAt = (y: number) => {
    const s = stretches.find((s) => y < s.top + s.height) ?? stretches[stretches.length - 1];
    const down = (clamp(y - s.top, 0, s.height) / s.height) * TALL;
    return bendX(s.mid, s.peak, down, s === stretches[stretches.length - 1]) * s.scale;
  };

  const draw = () => {
    body.style.transform = `rotate(${tilt.toFixed(1)}deg) scaleX(${turn.v.toFixed(2)})`;
  };

  const render = () => {
    const x = xAt(state.y);
    const pose = bikePose((xAt(state.y + 12) - xAt(state.y - 12)) / 24, turn.to);
    tilt = pose.tilt;
    if (pose.facing !== turn.to) {
      turn.to = pose.facing;
      gsap.to(turn, {
        v: pose.facing,
        duration: 0.35,
        ease: 'power2.inOut',
        overwrite: true,
        onUpdate: draw,
      });
    }
    bike.style.transform = `translate3d(${(x - home.x).toFixed(1)}px, ${(state.y - home.y).toFixed(1)}px, 0)`;
    draw();
    const rolled = (state.y / ROLL) % 360;
    for (const wheel of spokes) wheel.setAttribute('transform', `rotate(${rolled.toFixed(1)})`);
    const passed = stretches.filter((s) => state.y >= s.anchor - 2).pop() ?? stretches[0];
    roll(passed.li.dataset.year ?? '');
    for (const s of stretches) {
      s.li.toggleAttribute('data-lit', state.y >= s.anchor - 2);
      // The lit road is uncovered from the top: the window slides down, its contents stay put.
      const hidden = (1 - clamp((state.y - s.top) / s.height, 0, 1)) * 100;
      const [frame, inside] = s.lit;
      // Its ends run past the stop, so it is put away until the bike gets there.
      frame.style.visibility = hidden < 100 ? '' : 'hidden';
      frame.style.transform = `translateY(${(-hidden).toFixed(2)}%)`;
      inside.style.transform = `translateY(${hidden.toFixed(2)}%)`;
    }
  };

  const target = () => {
    const last = stretches[stretches.length - 1];
    return clamp(window.scrollY + window.innerHeight * READING - listTop, START, last.anchor);
  };

  const ride = () => {
    const y = target();
    if (y === state.y) return;
    gsap.to(state, { y, duration: 0.45, ease: 'power2.out', overwrite: true, onUpdate: render });
  };

  const measure = () => {
    listTop = list.getBoundingClientRect().top + window.scrollY;
    stretches = items.map((li) => {
      const segment = Array.from(li.querySelectorAll<SVGSVGElement>('[data-road]')).find(
        (svg) => getComputedStyle(svg).display !== 'none',
      )!;
      const { mid, peak, units } = segment.dataset;
      const sign = li.querySelector<HTMLElement>('[data-sign]')!.getBoundingClientRect();
      return {
        li,
        lit: Array.from(li.querySelectorAll<HTMLElement>(':scope > .lit, :scope > .lit > div')),
        top: li.offsetTop,
        height: li.offsetHeight,
        anchor: li.offsetTop + sign.top - li.getBoundingClientRect().top + sign.height / 2,
        mid: Number(mid),
        peak: Number(peak),
        scale: segment.clientWidth / Number(units),
      };
    });
    const last = items[items.length - 1];
    home.x = last.offsetLeft + bike.offsetLeft;
    home.y = last.offsetTop + bike.offsetTop;
    gsap.killTweensOf(state);
    state.y = target();
    render();
  };

  // Not a ScrollTrigger: created this late, its refresh would cut short a jump to a section.
  window.addEventListener('scroll', ride, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  // Fonts and late scenes move the list without a window resize.
  const sizes = new ResizeObserver(measure);
  sizes.observe(list);
  sizes.observe(document.querySelector('main') ?? document.body);
  measure();
  el.setAttribute('data-ready', '');

  return () => {
    window.removeEventListener('scroll', ride);
    window.removeEventListener('resize', measure);
    sizes.disconnect();
    gsap.killTweensOf([state, turn]);
    el.removeAttribute('data-ready');
    for (const li of items) li.setAttribute('data-lit', '');
    for (const part of [bike, body, ...stretches.flatMap((s) => s.lit)])
      part.style.transform = part.style.visibility = '';
  };
};
export default road;
