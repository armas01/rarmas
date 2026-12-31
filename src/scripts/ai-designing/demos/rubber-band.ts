import { stage } from './_kit';

const css = `
.dm-band .window{width:100%;height:112px;overflow:hidden;border:1px solid var(--line);border-radius:var(--radius-1);touch-action:none;cursor:grab}
.dm-band ul{list-style:none;padding:0;transition:transform .5s cubic-bezier(.3,1.5,.5,1)}
.dm-band ul.dragging{transition:none}
.dm-band li{height:37px;display:flex;align-items:center;padding:0 var(--space-3);border-bottom:1px solid var(--line)}
.dm-band p{color:var(--muted);font-size:.75rem}
`;
const ROW = 37;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'band',
    css,
    `<div class="window" tabindex="0" role="group" data-run data-key="ArrowUp"><ul></ul></div>
     <p></p>`,
  );
  const view = s.$('.window');
  const list = s.$('ul');
  const cities = ['Arica', 'La Serena', 'Valparaíso', 'Santiago', 'Concepción', 'Punta Arenas'];
  list.innerHTML = cities.map((c) => `<li>${c}</li>`).join('');
  view.setAttribute(
    'aria-label',
    s.t('List of cities; scroll past either end', 'Lista de ciudades; pasa de cualquier extremo'),
  );
  s.$('p').textContent = s.t('Drag or use the arrow keys', 'Arrastra o usa las flechas');
  const min = -(cities.length * ROW - 110);
  let at = 0;
  let from: number | null = null;
  let back: ReturnType<typeof setTimeout> | undefined;

  const move = (y: number) => (list.style.transform = `translateY(${y}px)`);
  // Past either end the list follows at a third of the distance.
  const resist = (y: number) => (y > 0 ? y * 0.35 : y < min ? min + (y - min) * 0.35 : y);
  const clamp = (y: number) => Math.max(min, Math.min(0, y));

  const nudge = (delta: number) => {
    const wanted = at + delta;
    s.clear(back);
    if (wanted === clamp(wanted)) move((at = wanted));
    else {
      move(clamp(wanted) + Math.sign(delta) * 24);
      at = clamp(wanted);
      back = s.later(() => move(at), 200);
    }
  };
  s.on(view, 'keydown', (e) => {
    const delta = { ArrowUp: ROW, ArrowDown: -ROW }[e.key];
    if (!delta) return;
    e.preventDefault();
    nudge(delta);
  });
  s.on(view, 'pointerdown', (e) => {
    from = e.clientY - at;
    view.setPointerCapture(e.pointerId);
    list.classList.add('dragging');
  });
  s.on(view, 'pointermove', (e) => {
    if (from !== null) move(resist(e.clientY - from));
  });
  const end = (e: PointerEvent) => {
    if (from === null) return;
    at = clamp(e.clientY - from);
    from = null;
    list.classList.remove('dragging');
    move(at);
  };
  s.on(view, 'pointerup', end);
  s.on(view, 'pointercancel', end);
  return s.cleanup;
}
