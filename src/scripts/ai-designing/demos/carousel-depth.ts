import { stage } from './_kit';

const css = `
.dm-carousel .deck{position:relative;width:100%;height:80px;overflow:hidden}
.dm-carousel .slide{position:absolute;top:4px;left:calc(50% - 42px);width:84px;height:72px;display:grid;place-items:end start;padding:var(--space-2);border-radius:var(--radius-1);font-weight:800;color:#0a0a0b;transition:transform .6s var(--ease-out),opacity .6s}
.dm-carousel .nav{display:flex;align-items:center;gap:var(--space-4)}
`;
const colours = ['#8fb4ff', '#c4b0ff', '#8fe3c8', '#ffc99a', '#ff9fb6'];

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'carousel',
    css,
    `<div class="deck" aria-hidden="true">${colours.map((c, i) => `<div class="slide" style="background:${c}">${i + 1}</div>`).join('')}</div>
     <div class="nav"><button type="button">‹</button><span role="status"></span><button type="button" data-run>›</button></div>`,
  );
  const slides = s.$$('.slide');
  const status = s.$('[role="status"]');
  const [prev, next] = s.$$<HTMLButtonElement>('button');
  prev.setAttribute('aria-label', s.t('Previous card', 'Tarjeta anterior'));
  next.setAttribute('aria-label', s.t('Next card', 'Tarjeta siguiente'));
  let at = 0;

  const show = () => {
    const n = slides.length;
    slides.forEach((slide, i) => {
      // Shortest way round, so the deck never rewinds.
      const d = ((((i - at) % n) + n + 2) % n) - 2;
      slide.style.transform = `translateX(${d * 52}px) scale(${1 - Math.abs(d) * 0.2})`;
      slide.style.opacity = String(1 - Math.abs(d) * 0.38);
      slide.style.zIndex = String(3 - Math.abs(d));
    });
    status.textContent = `${at + 1} / ${n}`;
  };
  const go = (step: number) => {
    at = (at + step + slides.length) % slides.length;
    show();
  };
  s.on(prev, 'click', () => go(-1));
  s.on(next, 'click', () => go(1));
  s.on(s.root, 'keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    go(step);
  });
  show();
  return s.cleanup;
}
