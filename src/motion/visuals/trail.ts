import type { MotionModule } from '../types';

export type Segment = 'ski' | 'tennis' | 'hike';

/** One continuous line across the panorama (viewBox 1200 x 360): each path starts where the last ends. */
export const LINE: Record<Segment, string> = {
  ski: 'M 44 82 C 110 90 150 112 110 134 S 70 174 146 184 S 250 190 218 222 S 160 268 258 270 S 330 282 366 296',
  tennis: 'M 366 296 Q 420 254 478 286 C 520 74 660 74 706 282 Q 730 222 752 278 Q 764 260 776 296',
  hike: 'M 776 296 C 850 314 990 290 1060 268 C 1090 256 990 244 960 228 C 936 214 1030 200 1084 184 C 1110 172 1030 158 1008 146 C 992 136 1044 124 1056 112 C 1066 100 1046 86 1040 66',
};
/** Where the ball's flight starts and ends, left to right. */
const COURT = { from: 366, to: 776 };

const SECONDS: Record<Segment, number> = { ski: 3.2, tennis: 2.4, hike: 4.5 };
const STEPS = 14;

const smooth = (t: number) => t * t * (3 - 2 * t);

type Pose = { at: number; transform: (path: SVGPathElement, total: number) => string };

/** Where the traveller is, and how it holds itself, at time `t` (0 to 1) of each segment. */
function pose(segment: Segment, t: number, lengthAtX: (x: number) => number): Pose {
  if (segment === 'ski') {
    // Gathers speed, then checks it at each of the four turns.
    const at = Math.min(1, Math.max(0, Math.pow(t, 1.2) + 0.022 * Math.sin(t * Math.PI * 8)));
    return {
      at,
      transform: (path, total) => {
        const a = path.getPointAtLength(Math.max(0, at * total - 4));
        const b = path.getPointAtLength(Math.min(total, at * total + 4));
        const p = path.getPointAtLength(at * total);
        const run = b.x - a.x;
        const facing = (run < 0 ? -1 : 1) * Math.min(1, Math.max(0.6, Math.abs(run) / 5));
        const slope = Math.min(18, (Math.atan2(b.y - a.y, Math.abs(run)) * 180) / Math.PI);
        return `translate(${p.x} ${p.y}) scale(${facing} 1) rotate(${slope})`;
      },
    };
  }
  if (segment === 'tennis') {
    // Constant speed across the court gives the arcs their natural hang and drop.
    const x = COURT.from + t * (COURT.to - COURT.from);
    return {
      at: lengthAtX(x),
      transform: (path, total) => {
        const p = path.getPointAtLength(lengthAtX(x) * total);
        // Squash on impact only: the ball that has come to rest is round.
        const squash = t < 1 ? Math.min(1, Math.max(0, (p.y - 268) / 16)) : 0;
        return `translate(${p.x} ${p.y}) scale(${1 + squash * 0.35} ${1 - squash * 0.3})`;
      },
    };
  }
  // One step at a time: push, plant, push.
  const step = Math.min(STEPS - 1, Math.floor(t * STEPS));
  const part = t * STEPS - step;
  const at = (step + smooth(part)) / STEPS;
  return {
    at,
    transform: (path, total) => {
      const p = path.getPointAtLength(at * total);
      const ahead = path.getPointAtLength(Math.min(total, at * total + 5));
      const facing = ahead.x < p.x - 0.5 ? -1 : 1;
      return `translate(${p.x} ${p.y - Math.sin(part * Math.PI) * 2.4}) scale(${facing} 1)`;
    },
  };
}

const trail: MotionModule = (el) => {
  const group = el.querySelector<HTMLElement>('[role="group"]');
  const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('button[data-pick]'));
  if (!group || !buttons.length) return;
  // Project cards of a line, in the same section, answer the choice.
  const section = el.closest<HTMLElement>('section');
  const panel = el.querySelector<HTMLElement>('[data-panorama]') ?? el;
  const piece = (segment: Segment) => {
    const root = el.querySelector(`[data-seg="${segment}"]`)!;
    const draw = Array.from(root.querySelectorAll<SVGPathElement>('.draw'));
    const traveller = root.querySelector('[data-traveller]')!;
    return { draw, traveller };
  };
  const pieces = { ski: piece('ski'), tennis: piece('tennis'), hike: piece('hike') };
  const racket = el.querySelector('[data-part="racket"]');

  /** For the ball: the share of the arc's length reached at a horizontal position. */
  let table: { x: number; at: number }[] | null = null;
  const lengthAtX = (x: number) => {
    if (!table) {
      const path = pieces.tennis.draw[0];
      const total = path.getTotalLength();
      table = Array.from({ length: 161 }, (_, i) => ({
        x: path.getPointAtLength((i / 160) * total).x,
        at: i / 160,
      }));
    }
    return (table.find((row) => row.x >= x) ?? table[table.length - 1]).at;
  };

  let current: Segment = 'ski';
  let chosen: Segment | null = null;
  let time = 0;
  let running = false;
  let frame = 0;
  let previous = 0;
  let onScreen = false;
  let seen = false;

  const render = () => {
    const { draw, traveller } = pieces[current];
    const t = Math.max(0, Math.min(1, time / SECONDS[current]));
    const now = pose(current, t, lengthAtX);
    for (const path of draw) path.style.strokeDashoffset = String(100 - now.at * 100);
    traveller.setAttribute('transform', now.transform(draw[0], draw[0].getTotalLength()));
    if (current === 'tennis') {
      const swing = t < 0.25 ? Math.sin((t / 0.25) * Math.PI) * 38 : 0;
      racket?.setAttribute('transform', `rotate(${swing} 470 214)`);
    }
    if (t >= 1) running = false;
  };
  const loop = (now: number) => {
    // A frame's timestamp can be earlier than the moment the loop was started.
    time += Math.max(0, Math.min(0.05, (now - previous) / 1000));
    previous = now;
    render();
    if (running) frame = requestAnimationFrame(loop);
  };
  const sync = () => {
    cancelAnimationFrame(frame);
    if (!running || !onScreen || document.hidden) return;
    previous = performance.now();
    frame = requestAnimationFrame(loop);
  };

  const choose = (segment: Segment | null) => {
    chosen = segment;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.pick === segment));
    for (const host of [el, section]) {
      if (!host) continue;
      if (segment) host.dataset.chosen = segment;
      else delete host.dataset.chosen;
    }
  };
  const play = (segment: Segment) => {
    // The line left behind is shown whole; its traveller stays where it got to.
    for (const path of pieces[current].draw) path.style.strokeDashoffset = '0';
    racket?.removeAttribute('transform');
    current = segment;
    // Which third of the panorama a narrow screen shows.
    el.dataset.view = segment;
    time = 0;
    running = true;
    seen = true;
    render();
    sync();
  };
  const clear = () => {
    running = false;
    cancelAnimationFrame(frame);
    for (const path of pieces[current].draw) path.style.strokeDashoffset = '0';
    racket?.removeAttribute('transform');
    choose(null);
  };

  const onClick = (e: Event) => {
    const pick = (e.target as Element).closest<HTMLButtonElement>('button[data-pick]');
    if (!pick) return;
    const segment = pick.dataset.pick as Segment;
    if (segment === chosen) return clear();
    choose(segment);
    play(segment);
  };
  const io = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      onScreen = entry.isIntersecting;
      if (!seen && entry.intersectionRatio >= 0.5) play('ski');
      else sync();
    },
    { threshold: [0, 0.5] },
  );
  io.observe(panel);
  document.addEventListener('visibilitychange', sync);
  group.addEventListener('click', onClick);
  for (const b of buttons) b.hidden = false;
  el.setAttribute('data-ready', '');

  return () => {
    cancelAnimationFrame(frame);
    io.disconnect();
    document.removeEventListener('visibilitychange', sync);
    group.removeEventListener('click', onClick);
    choose(null);
    for (const b of buttons) b.hidden = true;
    el.removeAttribute('data-ready');
  };
};

export default trail;
