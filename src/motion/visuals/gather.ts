import type { MotionModule } from '../types';

/** Where each print starts from: share of the screen's width and height, and degrees. */
const FROM = [
  [-0.1, 0.1, -7],
  [0.12, -0.04, 6],
  [-0.06, 0.2, 9],
  [0.14, 0.14, -8],
  [-0.14, 0.12, 5],
  [0.1, 0.18, -9],
];

/** How far together a print is when its top is at `top` of the screen's height: 0 loose, 1 in place. */
export function gathered(top: number): number {
  const t = Math.min(1, Math.max(0, (1.05 - top) / 0.6));
  return 1 - (1 - t) ** 3;
}

/** Loose prints come together as the page moves. */
const gather: MotionModule = (el) => {
  const prints = Array.from(el.children) as HTMLElement[];
  let tops: number[] = [];
  const paint = () => {
    const { innerWidth: w, innerHeight: h, scrollY } = window;
    // Phones have no room at the sides: less of a throw.
    const reach = w < 760 ? 0.35 : 1;
    prints.forEach((p, i) => {
      const left = 1 - gathered((tops[i] - scrollY) / h);
      const [x, y, r] = FROM[i % FROM.length];
      p.style.transform = left
        ? `translate3d(${(x * w * left * reach).toFixed(1)}px, ${(y * h * left).toFixed(1)}px, 0) rotate(${(r * left).toFixed(2)}deg)`
        : '';
    });
  };
  const measure = () => {
    const top = el.getBoundingClientRect().top + window.scrollY;
    // Layout places, which the transforms do not move.
    tops = prints.map((p) => top + p.offsetTop - el.offsetTop);
    paint();
  };
  const sizes = new ResizeObserver(measure);
  sizes.observe(document.querySelector('main') ?? el);
  window.addEventListener('scroll', paint, { passive: true });
  measure();
  return () => {
    sizes.disconnect();
    window.removeEventListener('scroll', paint);
    prints.forEach((p) => (p.style.transform = ''));
  };
};
export default gather;
