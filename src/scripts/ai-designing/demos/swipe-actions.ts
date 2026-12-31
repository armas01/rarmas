import { stage } from './_kit';

const css = `
.dm-swipe .row{position:relative;width:100%;height:56px;overflow:hidden;border-radius:var(--radius-1)}
.dm-swipe .acts{position:absolute;inset:0 0 0 auto;display:flex;width:112px}
.dm-swipe .acts button{flex:1;min-width:0;height:100%;padding:0;border:0;border-radius:0;font-size:.6875rem}
.dm-swipe .acts button:first-child{background:#3d5a99}
.dm-swipe .acts button:last-child{background:#9b2c3c}
.dm-swipe .front.front{position:absolute;inset:0;width:100%;height:100%;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;border-radius:var(--radius-1);text-align:left;touch-action:pan-y;transition:transform .5s var(--ease-out)}
.dm-swipe .front.dragging{transition:none}
.dm-swipe small{color:var(--muted);font-weight:500}
.dm-swipe .front span,.dm-swipe .front small{white-space:nowrap;transition:transform .5s var(--ease-out)}
/* Keeps the text in the part of the row that stays on screen. */
.dm-swipe .front[aria-expanded='true'] :is(span,small){transform:translateX(112px)}
.dm-swipe p{color:var(--muted);font-size:.75rem;text-align:center;min-height:2.6em}
`;
const WIDTH = 112;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'swipe',
    css,
    `<div class="row">
       <div class="acts" inert><button type="button"></button><button type="button"></button></div>
       <button type="button" class="front" data-run aria-expanded="false"><span></span><small></small></button>
     </div>
     <p aria-live="polite"></p>`,
  );
  const front = s.$<HTMLButtonElement>('.front');
  const acts = s.$('.acts');
  const note = s.$('p');
  const [archive, remove] = s.$$<HTMLButtonElement>('.acts button');
  s.$('.front span').textContent = s.t('Invoice from Ana', 'Factura de Ana');
  s.$('.front small').textContent = s.t('Due on Friday', 'Vence el viernes');
  archive.textContent = s.t('Archive', 'Archivar');
  remove.textContent = s.t('Delete', 'Borrar');
  note.textContent = s.t('Swipe left, or press Enter', 'Desliza a la izquierda o usa Enter');
  let open = false;
  let start: number | null = null;
  let dragged = false;

  const set = (next: boolean) => {
    open = next;
    front.style.transform = `translateX(${next ? -WIDTH : 0}px)`;
    front.setAttribute('aria-expanded', String(next));
    acts.toggleAttribute('inert', !next);
  };
  s.on(front, 'click', () => {
    if (!dragged) set(!open);
    dragged = false;
  });
  s.on(front, 'keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      set(e.key === 'ArrowLeft');
    }
  });
  s.on(front, 'pointerdown', (e) => {
    start = e.clientX + (open ? WIDTH : 0);
    dragged = false;
  });
  s.on(front, 'pointermove', (e) => {
    if (start === null) return;
    const x = Math.max(-WIDTH, Math.min(0, e.clientX - start));
    if (!dragged && Math.abs(x - (open ? -WIDTH : 0)) < 6) return;
    dragged = true;
    front.setPointerCapture(e.pointerId);
    front.classList.add('dragging');
    front.style.transform = `translateX(${x}px)`;
  });
  const end = (e: PointerEvent) => {
    if (start === null) return;
    const x = e.clientX - start;
    start = null;
    front.classList.remove('dragging');
    if (dragged) set(x < -WIDTH / 2);
  };
  s.on(front, 'pointerup', end);
  s.on(front, 'pointercancel', end);
  const done = (text: string) => () => {
    set(false);
    note.textContent = text;
    front.focus();
  };
  s.on(
    archive,
    'click',
    done(s.t('Archived (it is back for another go)', 'Archivada (vuelve para repetir)')),
  );
  s.on(remove, 'click', done(s.t('Deleted (it is back for another go)', 'Borrada (vuelve para repetir)')));
  return s.cleanup;
}
