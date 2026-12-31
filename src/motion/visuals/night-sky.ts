import type { MotionModule } from '../types';

interface Star {
  x: number;
  y: number;
  r: number;
  a: number;
  color: string;
  /** 0 far, 1 middle, 2 near */
  layer: number;
}

const MAX_STARS = 220;
/** Pixels per second of drift, and of shift toward the pointer, for each depth layer. */
const DRIFT = [1.2, 2.4, 4.2];
const SHIFT = [5, 11, 20];
const COLORS = ['#f5f5f7', '#f5f5f7', '#f5f5f7', '#c6dcff', '#ffd9bd'];

/** Drifting star field of the backdrop, with a rare shooting star. */
const nightSky: MotionModule = (el, ctx) => {
  const canvas = el as HTMLCanvasElement;
  const g = canvas.getContext('2d');
  if (!g) return;

  let stars: Star[] = [];
  let width = 0;
  let height = 0;
  let ratio = 1;
  let frame = 0;
  let last = 0;
  let time = 0;
  let visible = false;
  const aim = { x: 0, y: 0 };
  const eased = { x: 0, y: 0 };
  let meteor: { x: number; y: number; vx: number; vy: number; age: number } | null = null;
  let nextMeteor = 8;

  const seed = () => {
    const count = Math.min(MAX_STARS, Math.round((width * height) / 3600));
    stars = Array.from({ length: count }, (_, i) => {
      const layer = i % 10 < 6 ? 0 : i % 10 < 9 ? 1 : 2;
      return {
        x: Math.random() * width,
        // Thicker toward the top, away from the headline
        y: Math.random() ** 1.35 * height,
        r: [0.55, 0.85, 1.3][layer] * (0.7 + Math.random() * 0.6),
        a: [0.32, 0.5, 0.72][layer] * (0.6 + Math.random() * 0.4),
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        layer,
      };
    });
    canvas.dataset.stars = String(stars.length);
  };

  const draw = () => {
    g.clearRect(0, 0, width, height);
    for (const s of stars) {
      const span = width + 40;
      const x = ((((s.x + time * DRIFT[s.layer] + eased.x * SHIFT[s.layer] + 20) % span) + span) % span) - 20;
      const y = s.y + eased.y * SHIFT[s.layer];
      // Fade out toward the bottom, where the text sits
      g.globalAlpha = s.a * Math.max(0.12, Math.min(1, 1.5 - (y / height) * 1.6));
      g.fillStyle = s.color;
      g.beginPath();
      g.arc(x, y, s.r, 0, Math.PI * 2);
      g.fill();
    }
    if (meteor) {
      const { x, y, vx, vy, age } = meteor;
      const tail = g.createLinearGradient(x, y, x - vx * 0.22, y - vy * 0.22);
      tail.addColorStop(0, 'rgb(225 232 255 / 0.85)');
      tail.addColorStop(1, 'rgb(225 232 255 / 0)');
      g.globalAlpha = Math.sin(Math.PI * Math.min(1, age / 0.9));
      g.strokeStyle = tail;
      g.lineWidth = 1.4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - vx * 0.22, y - vy * 0.22);
      g.stroke();
    }
    g.globalAlpha = 1;
  };

  const pixelRatio = () => Math.min(2, window.devicePixelRatio || 1);

  const tick = (now: number) => {
    // Zoom or another screen can change the pixel ratio and leave the size alone
    if (pixelRatio() !== ratio) resize();
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    time += dt;
    const ease = 1 - Math.exp(-dt * 3);
    eased.x += (aim.x - eased.x) * ease;
    eased.y += (aim.y - eased.y) * ease;

    nextMeteor -= dt;
    if (nextMeteor <= 0) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      meteor = {
        x: width * (0.3 + Math.random() * 0.5),
        y: height * (0.06 + Math.random() * 0.2),
        vx: dir * (420 + Math.random() * 180),
        vy: 190 + Math.random() * 90,
        age: 0,
      };
      // Never more than one in twenty seconds
      nextMeteor = 22 + Math.random() * 20;
    }
    if (meteor) {
      meteor.age += dt;
      meteor.x += meteor.vx * dt;
      meteor.y += meteor.vy * dt;
      if (meteor.age > 0.9) meteor = null;
    }
    draw();
    frame = requestAnimationFrame(tick);
  };

  const sync = () => {
    // `data-still` holds the stars where they are (see backdrop.ts).
    const run = visible && !document.hidden && !canvas.hasAttribute('data-still');
    canvas.dataset.running = String(run);
    if (run && !frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };

  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    // Phone URL bars change only the height a little: keep the same sky
    const reseed = w !== width || Math.abs(h - height) > 140;
    width = w;
    height = h;
    ratio = pixelRatio();
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (reseed) seed();
    draw();
  };

  const off = new AbortController();
  if (ctx.finePointer) {
    window.addEventListener(
      'pointermove',
      ({ clientX, clientY }) => {
        aim.x = 0.5 - clientX / window.innerWidth;
        aim.y = 0.5 - clientY / window.innerHeight;
      },
      { signal: off.signal, passive: true },
    );
  }
  document.addEventListener('visibilitychange', sync, { signal: off.signal });
  canvas.addEventListener('sky:still', sync, { signal: off.signal });
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const io = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    sync();
  });
  io.observe(canvas);

  return () => {
    off.abort();
    sizes.disconnect();
    io.disconnect();
    visible = false;
    sync();
    g.clearRect(0, 0, width, height);
  };
};
export default nightSky;
