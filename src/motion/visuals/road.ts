import type { MotionModule } from '../types';

type Point = [number, number];
/** A start point followed by cubic Bézier segments (two controls and an end), in an 800 × 600 view. */
export const ROAD: { start: Point; curves: [Point, Point, Point][] } = {
  start: [-40, 548],
  curves: [
    [[150, 562], [360, 548], [530, 520]],
    [[630, 505], [715, 480], [710, 435]], // hairpin on the right
    [[705, 392], [630, 390], [550, 396]],
    [[450, 404], [345, 408], [250, 375]],
    [[175, 349], [112, 335], [115, 300]], // hairpin on the left
    [[119, 265], [175, 262], [250, 268]],
    [[330, 276], [470, 278], [560, 244]],
    [[620, 222], [640, 196], [590, 180]],
    [[545, 166], [470, 168], [455, 140]],
    [[448, 122], [462, 112], [482, 104]], // over the pass
  ],
};
/** Where the bike stands in the static picture. */
export const REST_T = 0.72;
const WHEEL_RADIUS = 36;

type PathLike = Pick<SVGPathElement, 'getTotalLength' | 'getPointAtLength'>;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;
const heading = (a: DOMPoint, b: DOMPoint) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

/** The road as points along its length, so it can be measured without a browser. */
export function sampleRoad(road: typeof ROAD): PathLike {
  const points: Point[] = [road.start];
  const lengths = [0];
  let from = road.start;
  for (const [c1, c2, to] of road.curves) {
    for (let i = 1; i <= 48; i++) {
      const t = i / 48;
      const u = 1 - t;
      const at = (axis: 0 | 1) =>
        u * u * u * from[axis] +
        3 * u * u * t * c1[axis] +
        3 * u * t * t * c2[axis] +
        t * t * t * to[axis];
      const p: Point = [at(0), at(1)];
      const last = points[points.length - 1];
      lengths.push(lengths[lengths.length - 1] + Math.hypot(p[0] - last[0], p[1] - last[1]));
      points.push(p);
    }
    from = to;
  }
  const total = lengths[lengths.length - 1];
  return {
    getTotalLength: () => total,
    getPointAtLength: (s: number) => {
      const d = clamp(s, 0, total);
      let lo = 0;
      let hi = lengths.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (lengths[mid] > d) hi = mid;
        else lo = mid;
      }
      const k = (d - lengths[lo]) / (lengths[hi] - lengths[lo] || 1);
      return {
        x: points[lo][0] + (points[hi][0] - points[lo][0]) * k,
        y: points[lo][1] + (points[hi][1] - points[lo][1]) * k,
      } as DOMPoint;
    },
  };
}

/**
 * Where the bike is at fraction t of the path: position, direction of travel in degrees, and lean
 * from how much the road turns around it (positive to the right), at most 35°.
 */
export function bikePose(
  path: PathLike,
  t: number,
): { x: number; y: number; angle: number; lean: number } {
  const length = path.getTotalLength();
  const s = clamp(t, 0, 1) * length;
  const reach = length * 0.02;
  const mid = clamp(s, reach, length - reach);
  const before = path.getPointAtLength(mid - reach);
  const here = path.getPointAtLength(mid);
  const after = path.getPointAtLength(mid + reach);
  const { x, y } = path.getPointAtLength(s);
  const turn = wrap(heading(here, after) - heading(before, here));
  return { x, y, angle: heading(before, after), lean: clamp(turn * 0.6, -35, 35) };
}

/** 0 at the pass, 1 at the bottom of the picture. */
const nearness = (y: number) => clamp((y - 100) / 460, 0, 1);

/**
 * How the side view of the bike is placed for a pose. It mirrors to face its direction of travel
 * (narrowing as it turns round, like a turn in depth), pitches only slightly so it is never upside
 * down, and leans its top toward the inside of the curve.
 */
export function bikeFrame(pose: ReturnType<typeof bikePose>) {
  const cos = Math.cos((pose.angle * Math.PI) / 180);
  const facing = cos < 0 ? -1 : 1;
  const pitch = clamp(wrap(facing > 0 ? pose.angle : pose.angle - 180), -18, 18);
  const scale = 0.6 + 0.45 * nearness(pose.y);
  const sx = facing * clamp(Math.abs(cos) * 1.8, 0.42, 1);
  const sy = Math.cos((pose.lean * Math.PI) / 180);
  const f = (v: number) => v.toFixed(2);
  return {
    facing,
    pitch,
    scale,
    sy,
    transform: `translate(${f(pose.x)} ${f(pose.y)}) rotate(${f(pitch)}) skewX(${f(-pose.lean * 0.45)}) scale(${f(scale * sx)} ${f(scale * sy)})`,
    /** The rider tucks in a little in curves. */
    rider: `rotate(${f(Math.abs(pose.lean) * 0.25)} -30 -94)`,
  };
}

/** Both edges of the road, wider near the viewer, as point lists. */
export function roadEdges(path: PathLike, steps = 260): { left: Point[]; right: Point[] } {
  const length = path.getTotalLength();
  const left: Point[] = [];
  const right: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * length;
    const p = path.getPointAtLength(s);
    const a = path.getPointAtLength(s - 3);
    const b = path.getPointAtLength(s + 3);
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const half = 7 + 24 * nearness(p.y);
    const nx = (-(b.y - a.y) / d) * half;
    const ny = ((b.x - a.x) / d) * half;
    right.push([p.x + nx, p.y + ny]);
    left.push([p.x - nx, p.y - ny]);
  }
  return { left, right };
}

const road: MotionModule = (el, { gsap }) => {
  const bike = el.querySelector('[data-bike]');
  const rider = el.querySelector('[data-rider]');
  const spokes = Array.from(el.querySelectorAll('[data-spin]'));
  const edges = Array.from(el.querySelectorAll<SVGElement>('[data-edge]'));
  const trail = el.querySelector<SVGElement>('[data-trail]');
  if (!bike || !rider || !trail) return;

  const path = sampleRoad(ROAD);
  const length = path.getTotalLength();
  const state = { t: 0.07 };
  const render = () => {
    const frame = bikeFrame(bikePose(path, state.t));
    bike.setAttribute('transform', frame.transform);
    rider.setAttribute('transform', frame.rider);
    // Degrees turned by a wheel rolling that far.
    const turned = (((state.t * length) / WHEEL_RADIUS) * 180) / Math.PI;
    for (const wheel of spokes) wheel.setAttribute('transform', `rotate(${(turned % 360).toFixed(1)})`);
    const ahead = 1 - Math.min(1, state.t + 0.2);
    for (const edge of edges) edge.style.strokeDashoffset = ahead.toFixed(4);
    trail.style.strokeDashoffset = (1 - state.t).toFixed(4);
    el.dataset.t = state.t.toFixed(3);
  };
  const tween = gsap.fromTo(
    state,
    { t: 0.07 },
    {
      t: 0.97,
      ease: 'none',
      onUpdate: render,
      scrollTrigger: { trigger: el, start: 'top 85%', end: 'bottom 30%', scrub: 0.6 },
    },
  );
  render();
  el.setAttribute('data-ready', '');

  return () => {
    tween.scrollTrigger?.kill();
    tween.kill();
    el.removeAttribute('data-ready');
  };
};
export default road;
