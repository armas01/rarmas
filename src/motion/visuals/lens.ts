import type { MotionModule } from '../types';

export const STOPS = [1.8, 2.8, 4, 5.6, 8, 11, 16] as const;
/** Where the lens rests, as fractions of the scene: on the refuge, the araucaria and the hiker. */
export const REST = { x: 0.71, y: 0.53 };
/** Degrees between two engraved stops on the ring. */
export const STOP_ANGLE = 22;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Radius of the sharp area and blur outside it, in scene units (the scene is 800 × 600). */
export function apertureToView(f: number): { radius: number; blur: number } {
  const k = Math.log(clamp(f, 1.8, 16) / 1.8) / Math.log(16 / 1.8);
  return { radius: 106 + 74 * k, blur: 10 - 8.5 * k };
}

/**
 * Circumradius of the iris opening in ring units (rim = 100). It closes as the f-number grows,
 * slowly enough that what shows through it still gets larger with the depth of field.
 */
export const bladeOpening = (f: number): number => 98 * (1.8 / clamp(f, 1.8, 16)) ** 0.18;

const n = (v: number) => v.toFixed(1);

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

const lens: MotionModule = (el, { gsap }) => {
  const scene = el.querySelector<HTMLElement>('[data-scene]');
  const sharp = el.querySelector<HTMLElement>('[data-sharp]');
  const soft = el.querySelector<HTMLElement>('[data-blur]');
  const ring = el.querySelector<HTMLElement>('[data-ring]');
  const blades = el.querySelector('[data-blades]');
  const marks = el.querySelector<SVGGElement>('[data-marks]');
  const input = el.querySelector<HTMLInputElement>('input[type="range"]');
  const readout = el.querySelector('output');
  if (!scene || !sharp || !soft || !ring || !blades || !input) return;

  const stop = () => STOPS[Number(input.value)];
  const state = { ...REST, radius: apertureToView(stop()).radius, open: bladeOpening(stop()) };
  let width = 0;
  let height = 0;
  let unit = 1;

  const render = () => {
    const r = state.radius * unit;
    // Keep most of the ring inside the frame.
    const edge = r * 0.6 + 16;
    const x = clamp(state.x * width, edge, Math.max(edge, width - edge));
    const y = clamp(state.y * height, edge, Math.max(edge, height - edge));
    sharp.style.clipPath = `circle(${n(r)}px at ${n(x)}px ${n(y)}px)`;
    ring.style.transform = `translate(${n(x)}px, ${n(y)}px) translate(-50%, -50%) scale(${(r / 100).toFixed(3)})`;
    blades.setAttribute('d', irisPath(state.open));
  };

  // The blur is set once per change and never animated.
  const focus = () => {
    soft.style.filter = `blur(${n(apertureToView(stop()).blur * unit)}px)`;
  };

  const measure = () => {
    width = scene.clientWidth;
    height = scene.clientHeight;
    // Phones get a lens that is larger in proportion, so it stays usable.
    unit = Math.max(width / 800, 0.52);
    Object.assign(ring.style, { left: '0px', top: '0px', width: '264px' });
    focus();
    render();
  };

  const moveTo = (x: number, y: number) => {
    gsap.to(state, { x, y, duration: 0.7, ease: 'power3.out', overwrite: 'auto', onUpdate: render });
  };

  const follow = (e: PointerEvent) => {
    if ((e.target as Element).closest('[data-control]')) return;
    const box = scene.getBoundingClientRect();
    moveTo((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  };
  const leave = (e: PointerEvent) => {
    // A finger lifting also "leaves": the lens stays where it was put.
    if (e.pointerType === 'mouse') moveTo(REST.x, REST.y);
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

  el.addEventListener('pointermove', follow, { passive: true });
  el.addEventListener('pointerup', follow);
  el.addEventListener('pointerleave', leave);
  input.addEventListener('input', change);
  const resize = new ResizeObserver(measure);
  resize.observe(scene);
  measure();
  change();
  el.setAttribute('data-ready', '');

  return () => {
    el.removeEventListener('pointermove', follow);
    el.removeEventListener('pointerup', follow);
    el.removeEventListener('pointerleave', leave);
    input.removeEventListener('input', change);
    resize.disconnect();
    gsap.killTweensOf(state);
    el.removeAttribute('data-ready');
  };
};
export default lens;
