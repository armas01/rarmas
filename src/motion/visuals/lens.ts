import type { MotionModule } from '../types';
import { takeTurns } from './turns';

export const STOPS = [1.8, 2.8, 4, 5.6, 8, 11, 16] as const;
/** Where the lens looks at each step of Strategy, as fractions of the scene. It starts on the first. */
export const FOCUS = [
  { x: 0.27, y: 0.52 },
  { x: 0.53, y: 0.55 },
  { x: 0.76, y: 0.33 },
] as const;
/** Moved by hand, the lens is on a step from this close. */
const CLOSE = 0.09;
/** Degrees between two engraved stops on the ring. */
export const STOP_ANGLE = 22;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Radius of the sharp area and blur outside it, in scene units (the scene is 800 × 600). */
export function apertureToView(f: number): { radius: number; blur: number } {
  const k = Math.log(clamp(f, 1.8, 16) / 1.8) / Math.log(16 / 1.8);
  return { radius: 112 + 68 * k, blur: 10 - 8.5 * k };
}

/**
 * Circumradius of the iris opening in ring units (rim = 100). It closes as the f-number grows,
 * slowly enough that what shows through it still gets larger with the depth of field.
 */
export const bladeOpening = (f: number): number => 98 * (1.8 / clamp(f, 1.8, 16)) ** 0.16;

const n = (v: number) => v.toFixed(1);
/** Arrow keys move the lens by this fraction of the scene. */
const STEP = 0.08;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};
/** Outer edge of the ring, index mark included, against a sharp radius of 1. */
const RING = 1.36;

/** Seven blades tiling the space between a seven-sided opening and the rim, for a given opening. */
export function irisPath(a: number): string {
  const rim = 100;
  const turn = ((98 - a) / 98) * 2 - Math.PI / 2;
  const corner = (i: number) => {
    const th = turn + (i * 2 * Math.PI) / 7;
    return [a * Math.cos(th), a * Math.sin(th)];
  };
  // Where the side that ends in corner i, carried on past it, meets the rim.
  const tip = (i: number) => {
    const [x, y] = corner(i);
    const [px, py] = corner(i - 1);
    const len = Math.hypot(x - px, y - py);
    const ux = (x - px) / len;
    const uy = (y - py) / len;
    const along = x * ux + y * uy;
    const s = -along + Math.sqrt(along * along + rim * rim - a * a);
    return [x + s * ux, y + s * uy];
  };
  let d = '';
  for (let i = 0; i < 7; i++) {
    const from = corner(i - 1);
    const to = corner(i);
    const end = tip(i);
    const start = tip(i - 1);
    d += `M${n(from[0])} ${n(from[1])}L${n(to[0])} ${n(to[1])}L${n(end[0])} ${n(end[1])}`;
    d += `A${rim} ${rim} 0 0 0 ${n(start[0])} ${n(start[1])}Z`;
  }
  return d;
}

export const bladePath = (f: number): string => irisPath(bladeOpening(f));

/** The step whose subject is under the lens, or -1. */
export const stepAt = (at: { x: number; y: number }): number =>
  FOCUS.findIndex((f) => Math.hypot(f.x - at.x, f.y - at.y) < CLOSE);

const lens: MotionModule = (el, { gsap }) => {
  const steps = Array.from(el.closest('section')?.querySelectorAll<HTMLButtonElement>('[data-step]') ?? []);
  const scene = el.querySelector<HTMLElement>('[data-scene-art]');
  const sharp = el.querySelector<HTMLElement>('[data-sharp]');
  const soft = el.querySelector<HTMLElement>('[data-blur]');
  const ring = el.querySelector<HTMLElement>('[data-ring]');
  const blades = el.querySelector('[data-blades]');
  const marks = el.querySelector<SVGGElement>('[data-marks]');
  const input = el.querySelector<HTMLInputElement>('input[type="range"]');
  const readout = el.querySelector('output');
  const control = el.querySelector<HTMLElement>('[data-control]');
  const steer = el.querySelector<HTMLElement>('[data-steer]');
  if (!scene || !sharp || !soft || !ring || !blades || !input || !control || !steer) return;

  const stop = () => STOPS[Number(input.value)];
  let rest: { x: number; y: number } = FOCUS[0];
  const state = { ...rest, radius: apertureToView(stop()).radius, open: bladeOpening(stop()) };
  let width = 0;
  let height = 0;
  // Scene radius to pixels on screen.
  let pixels = (radius: number) => radius;
  let unit = 1;
  // The aperture control's top edge, which the whole ring stays above. On narrow frames it also
  // has to stay below the top edge.
  let bottom = 0;
  let room: { top: number } | null = null;
  let drawn = '';

  const span = (v: number, min: number, max: number) => (min > max ? (min + max) / 2 : clamp(v, min, max));
  /** Centre of the lens in scene pixels for a wanted position, keeping the ring in view. */
  const place = (at: { x: number; y: number }, r: number) => {
    // The scene is larger than the frame by this much on each side.
    const edge = r * RING - scene.offsetLeft;
    return {
      x: span(at.x * width, edge, width - edge),
      y: room
        ? span(at.y * height, room.top + edge, bottom - edge)
        : Math.min(span(at.y * height, edge, height - edge), bottom - r * RING),
    };
  };

  const render = () => {
    const r = pixels(state.radius);
    const { x, y } = place(state, r);
    sharp.style.clipPath = `circle(${n(r)}px at ${n(x)}px ${n(y)}px)`;
    ring.style.transform = `translate(${n(x)}px, ${n(y)}px) translate(-50%, -50%) scale(${(r / 100).toFixed(3)})`;
    // The spring may overshoot: the iris never reaches the rim.
    const open = Math.min(98, state.open);
    const shape = open.toFixed(1);
    if (shape === drawn) return;
    drawn = shape;
    blades.setAttribute('d', irisPath(open));
  };

  // The blur is set once per change and never animated.
  const focus = () => {
    soft.style.filter = `blur(${n(apertureToView(stop()).blur * unit)}px)`;
  };

  const measure = () => {
    const compact = el.clientWidth < 520;
    el.toggleAttribute('data-compact', compact);
    width = scene.clientWidth;
    height = scene.clientHeight;
    // Phones get a lens that is larger in proportion, so it stays usable.
    unit = Math.max(width / 800, 0.6);
    pixels = (radius) => radius * unit;
    room = null;
    bottom = control.offsetTop - scene.offsetTop - 2;
    if (compact) {
      const top = -scene.offsetTop;
      room = { top };
      // Narrow frames: from about the scene's own scale at f/1.8 to all the room there is at f/16.
      unit = Math.max(width / 800, height / 600);
      const wide = apertureToView(1.8).radius;
      const narrow = apertureToView(16).radius;
      const most = (bottom - top) / (2 * RING);
      const least = Math.min(wide * unit, most * 0.85);
      pixels = (radius) => least + ((radius - wide) / (narrow - wide)) * (most - least);
    }
    Object.assign(ring.style, { left: '0px', top: '0px', width: '264px' });
    focus();
    render();
  };

  const mark = (step: number) => steps.forEach((s, i) => s.setAttribute('aria-pressed', String(i === step)));
  const target = { ...rest };
  /** `duration` is how closely the lens follows: near zero under a finger, slower when it travels alone. */
  const moveTo = (x: number, y: number, duration = 0.7) => {
    Object.assign(target, { x, y });
    const step = stepAt(target);
    if (step >= 0) {
      rest = FOCUS[step];
      mark(step);
    }
    gsap.to(state, { x, y, duration, ease: 'power3.out', overwrite: 'auto', onUpdate: render });
  };

  const point = (e: PointerEvent) => {
    const box = scene.getBoundingClientRect();
    moveTo((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height, 0.35);
  };
  // A finger has to move sideways before it takes the lens, so that scrolling past leaves it be.
  // From then on it stays under the finger, held where it was grabbed, and a flick carries it on.
  let touch: { x: number; y: number; dragging: boolean; from: { x: number; y: number } } | null = null;
  let trail: { x: number; y: number; at: number }[] = [];
  const onControl = (e: Event) => (e.target as Element).closest('[data-control]') !== null;
  const down = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || onControl(e)) return;
    touch = { x: e.clientX, y: e.clientY, dragging: false, from: { x: state.x, y: state.y } };
    trail = [];
  };
  /** Follows the finger from where the lens was grabbed, plus a throw in pixels. */
  const drag = (e: PointerEvent, throwX: number, throwY: number, duration: number) => {
    if (!touch) return;
    const at = {
      x: touch.from.x + (e.clientX - touch.x + throwX) / width,
      y: touch.from.y + (e.clientY - touch.y + throwY) / height,
    };
    moveTo(clamp(at.x, 0, 1), clamp(at.y, 0, 1), duration);
  };
  const move = (e: PointerEvent) => {
    if (onControl(e)) return;
    if (e.pointerType === 'touch') {
      if (!touch) return;
      const dx = Math.abs(e.clientX - touch.x);
      const dy = Math.abs(e.clientY - touch.y);
      touch.dragging ||= dx > 8 && dx > dy;
      if (!touch.dragging) return;
      trail = [...trail.slice(-4), { x: e.clientX, y: e.clientY, at: e.timeStamp }];
      return drag(e, 0, 0, 0.08);
    }
    point(e);
  };
  const up = (e: PointerEvent) => {
    if (onControl(e)) return;
    if (touch?.dragging) {
      const first = trail[0];
      const last = trail[trail.length - 1];
      const ms = last.at - first.at;
      // Pixels per millisecond, run down as a scroll does. Holding still before letting go throws nothing.
      const speed = (d: number) => (ms > 0 && e.timeStamp - last.at < 80 ? (d / ms) * 90 : 0);
      drag(e, speed(last.x - first.x), speed(last.y - first.y), 0.5);
    } else if (
      e.pointerType !== 'touch' ||
      (touch && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) < 8)
    )
      point(e);
    touch = null;
  };
  const cancel = () => {
    touch = null;
  };
  const key = (e: KeyboardEvent) => {
    // Alt+Left is the browser's Back, and so on: not ours.
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = ARROWS[e.key];
    if (!step && e.key !== 'Home') return;
    e.preventDefault();
    if (!step) return moveTo(rest.x, rest.y);
    // Start from where the lens can actually be, so presses against an edge don't pile up.
    const from = place(target, pixels(apertureToView(stop()).radius));
    moveTo(clamp(from.x / width + step[0], 0, 1), clamp(from.y / height + step[1], 0, 1));
  };
  const leave = (e: PointerEvent) => {
    // A finger lifting also "leaves": the lens stays where it was put.
    if (e.pointerType === 'mouse') moveTo(rest.x, rest.y);
  };
  const change = () => {
    const f = stop();
    input.setAttribute('aria-valuetext', `f/${f}`);
    if (readout) readout.textContent = `f/${f}`;
    if (marks) marks.style.transform = `rotate(${-Number(input.value) * STOP_ANGLE}deg)`;
    focus();
    gsap.to(state, {
      radius: apertureToView(f).radius,
      open: bladeOpening(f),
      duration: 0.6,
      ease: 'back.out(1.6)',
      overwrite: 'auto',
      onUpdate: render,
    });
  };

  el.addEventListener('pointerdown', down, { passive: true });
  el.addEventListener('pointermove', move, { passive: true });
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);
  steer.addEventListener('keydown', key);
  el.addEventListener('pointerleave', leave);
  input.addEventListener('input', change);
  const off = new AbortController();
  steps.forEach((s, i) =>
    s.addEventListener('click', () => moveTo(FOCUS[i].x, FOCUS[i].y), { signal: off.signal }),
  );
  mark(0);
  const section = el.closest('section');
  const stopTurns = section && takeTurns(section, steps.length, (i) => moveTo(FOCUS[i].x, FOCUS[i].y));
  // First: it shows the control, whose place the measuring needs.
  el.setAttribute('data-ready', '');
  const resize = new ResizeObserver(measure);
  resize.observe(scene);
  measure();
  change();

  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', cancel);
    steer.removeEventListener('keydown', key);
    el.removeEventListener('pointerleave', leave);
    input.removeEventListener('input', change);
    off.abort();
    stopTurns?.();
    resize.disconnect();
    gsap.killTweensOf(state);
    el.removeAttribute('data-ready');
    el.removeAttribute('data-compact');
  };
};
export default lens;
