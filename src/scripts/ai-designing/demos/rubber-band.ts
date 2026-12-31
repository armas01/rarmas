import { stage } from './_kit';

const css = `
.dm-band .window{width:100%;overflow:hidden;border:1px solid var(--line);border-radius:var(--radius-1);touch-action:pan-y;cursor:grab}
.dm-band ul{list-style:none;padding:var(--space-2);display:flex;gap:var(--space-2);width:max-content;transition:transform .5s cubic-bezier(.3,1.5,.5,1)}
.dm-band ul.dragging{transition:none}
.dm-band li{width:96px;height:64px;display:grid;place-items:center;border-radius:10px;background:var(--surface-2);font-weight:600}
.dm-band p{color:var(--muted);font-size:.75rem;text-align:center}
`;
const STEP = 104;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'band',
    css,
    `<div class="window" tabindex="0" role="group" data-run data-key="ArrowLeft"><ul></ul></div>
     <p></p>`,
  );
  const view = s.$('.window');
  const list = s.$('ul');
  const cities = ['Arica', 'La Serena', 'Valparaíso', 'Santiago', 'Concepción', 'Punta Arenas'];
  list.innerHTML = cities.map((c) => `<li>${c}</li>`).join('');
  view.setAttribute(
    'aria-label',
    s.t('Row of cities; scroll past either end', 'Fila de ciudades; pasa de cualquier extremo'),
  );
  s.$('p').textContent = s.t('Drag sideways or use the arrows', 'Arrastra de lado o usa las flechas');
  let at = 0;
  let from: number | null = null;
  let back: ReturnType<typeof setTimeout> | undefined;

  const min = () => Math.min(0, view.clientWidth - list.offsetWidth);
  const move = (x: number) => (list.style.transform = `translateX(${x}px)`);
  const clamp = (x: number) => Math.max(min(), Math.min(0, x));
  // Past either end the row follows at a third of the distance.
  const resist = (x: number) => clamp(x) + (x - clamp(x)) * 0.35;

  const nudge = (delta: number) => {
    const wanted = at + delta;
    s.clear(back);
    if (wanted === clamp(wanted)) move((at = wanted));
    else {
      at = clamp(wanted);
      move(at + Math.sign(delta) * 24);
      back = s.later(() => move(at), 200);
    }
  };
  s.on(view, 'keydown', (e) => {
    const delta = { ArrowLeft: STEP, ArrowRight: -STEP }[e.key];
    if (!delta) return;
    e.preventDefault();
    nudge(delta);
  });
  s.on(view, 'pointerdown', (e) => {
    from = e.clientX - at;
    view.setPointerCapture(e.pointerId);
    list.classList.add('dragging');
  });
  s.on(view, 'pointermove', (e) => {
    if (from !== null) move(resist(e.clientX - from));
  });
  const end = (e: PointerEvent) => {
    if (from === null) return;
    // Cancelled means the page started scrolling: the row stays where it was.
    if (e.type === 'pointerup') at = clamp(e.clientX - from);
    from = null;
    list.classList.remove('dragging');
    move(at);
  };
  s.on(view, 'pointerup', end);
  s.on(view, 'pointercancel', end);
  return s.cleanup;
}
