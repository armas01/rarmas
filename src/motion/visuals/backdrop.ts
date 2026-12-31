import type { MotionModule } from '../types';

/** The lights of the trip, in order. A section picks one with `data-scene`. */
export const SCENES = ['night', 'violet', 'deep', 'cyan', 'ember', 'green', 'dawn'] as const;
export type Scene = (typeof SCENES)[number];

/** How much of the star field each light lets through. */
const STARS: Record<Scene, number> = {
  night: 1,
  violet: 0.55,
  deep: 1,
  cyan: 0.35,
  ember: 0.2,
  green: 0.12,
  dawn: 0,
};

/**
 * Which two sections share the light at `mid`, and how far along the change is. `tops` are where the
 * sections start. The change is centred on each boundary and `zone` long, or shorter when a section
 * is, so that every section gets its own light at some point.
 */
export function blendAt(mid: number, tops: number[], zone: number): { from: number; to: number; t: number } {
  let at = 0;
  while (at + 1 < tops.length && mid >= tops[at + 1]) at++;
  const half = (i: number) => Math.min(zone, tops[i] - tops[i - 1], (tops[i + 1] ?? Infinity) - tops[i]) / 2;
  if (at > 0) {
    const h = half(at);
    if (mid < tops[at] + h) return { from: at - 1, to: at, t: 0.5 + (mid - tops[at]) / (2 * h) };
  }
  if (at + 1 < tops.length) {
    const h = half(at + 1);
    if (mid > tops[at + 1] - h) return { from: at, to: at + 1, t: 0.5 - (tops[at + 1] - mid) / (2 * h) };
  }
  return { from: at, to: at, t: 0 };
}

/** Length of a ridge, in the units of `ridge()`. */
export const SPAN = 1.3;
const tri = (x: number) => 2 * Math.abs(x - Math.floor(x + 0.5));

/** Height (0 to 1) of a ridge at `u`, from 0 to SPAN. 0 is the far one, 2 the near one. */
export function ridge(layer: 0 | 1 | 2, u: number): number {
  if (layer === 0) return 0.58 * tri(u * 2.3 + 0.18) + 0.28 * tri(u * 6.1 + 0.4) + 0.14 * tri(u * 15.7);
  if (layer === 1) return 0.55 * tri(u * 1.7 + 0.62) + 0.3 * tri(u * 5.3 + 0.1) + 0.15 * tri(u * 11.9 + 0.3);
  return 0.5 + 0.3 * Math.sin(u * 5.1 + 0.6) + 0.14 * Math.sin(u * 11.3 + 2) + 0.05 * Math.sin(u * 23);
}

/** Share of its spare width each ridge travels over the whole page: nearer means faster. */
const TRAVEL = [0.25, 0.6, 1];

const backdrop: MotionModule = (el) => {
  const lights = SCENES.map((name) => el.querySelector<HTMLElement>(`[data-light="${name}"]`)!);
  const ridges = Array.from(el.querySelectorAll<HTMLElement>('[data-ridge]'));
  const sky = el.querySelector<HTMLCanvasElement>('canvas');
  const rider = el.querySelector<HTMLElement>('[data-rider]');
  const main = document.querySelector<HTMLElement>('main');
  const sections = Array.from(document.querySelectorAll<HTMLElement>('main [data-scene]'));
  if (!main || !sections.length || lights.some((l) => !l)) return;
  const scenes = sections.map((s) => Math.max(0, SCENES.indexOf(s.dataset.scene as Scene)));

  let tops: number[] = [];
  let width = 0;
  // The ridges are wider than the screen, so they have somewhere to travel to.
  let length = 0;
  let near = 0;
  let forward = true;
  let last = 0;

  const paint = () => {
    const y = window.scrollY;
    const { from, to, t } = blendAt(y + window.innerHeight * 0.55, tops, window.innerHeight * 0.7);
    const a = scenes[from];
    const b = scenes[to];
    // The later light lies on top, so only one of the two ever has to be see-through.
    lights.forEach((light, i) => {
      const opacity =
        a === b ? Number(i === a) : i === Math.max(a, b) ? (b > a ? t : 1 - t) : Number(i === a || i === b);
      light.style.opacity = opacity.toFixed(3);
      light.style.visibility = opacity > 0 ? 'visible' : 'hidden';
    });
    const now = SCENES[t < 0.5 ? a : b];
    if (el.dataset.at !== now) {
      el.dataset.at = now;
      // Stars only move where the sky is the subject. Elsewhere they hold still and cost nothing.
      if (sky) {
        sky.toggleAttribute('data-still', now !== 'night' && now !== 'deep');
        sky.dispatchEvent(new Event('sky:still'));
      }
    }
    if (sky) sky.style.opacity = (STARS[SCENES[a]] * (1 - t) + STARS[SCENES[b]] * t).toFixed(3);

    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const p = Math.min(1, Math.max(0, y / max));
    const spare = length - width;
    ridges.forEach((r, i) => {
      r.style.transform = `translate3d(${(-p * TRAVEL[i] * spare).toFixed(1)}px, 0, 0)`;
    });
    if (rider) {
      if (Math.abs(y - last) > 1) forward = y > last;
      last = y;
      const x = (0.05 + 0.9 * p) * width;
      const u = ((x + p * spare) / length) * SPAN;
      const run = 0.012;
      const rise = (ridge(2, u + run) - ridge(2, u - run)) * near;
      const slope = rise / (((2 * run) / SPAN) * length);
      const tilt = (-Math.atan(slope) * 180) / Math.PI;
      rider.style.transform = `translate3d(${x.toFixed(1)}px, ${(-ridge(2, u) * near).toFixed(1)}px, 0) rotate(${tilt.toFixed(1)}deg) scaleX(${forward ? 1 : -1})`;
    }
  };

  const measure = () => {
    width = el.clientWidth;
    const last = ridges[2]?.getBoundingClientRect();
    near = last?.height ?? 0;
    length = last?.width || width;
    tops = sections.map((s) => s.getBoundingClientRect().top + window.scrollY);
    paint();
  };

  // Not a ScrollTrigger: created this late, its refresh would cut short a jump to a section.
  window.addEventListener('scroll', paint, { passive: true });
  // Fonts, photos and late scenes change the height without a window resize.
  const sizes = new ResizeObserver(measure);
  sizes.observe(main);
  sizes.observe(el);
  measure();
  el.dataset.ready = '';

  return () => {
    window.removeEventListener('scroll', paint);
    sizes.disconnect();
    delete el.dataset.ready;
  };
};
export default backdrop;
