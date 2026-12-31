import { stage } from './_kit';

const css = `
.dm-drag .track{position:relative;width:216px;height:60px;display:grid;grid-template-columns:repeat(3,1fr);gap:var(--space-2)}
.dm-drag .slot{border:1px dashed var(--line);border-radius:var(--radius-1)}
.dm-drag .dm-chip.dm-chip{position:absolute;top:4px;left:4px;width:61px;height:52px;padding:0;border-radius:10px;background:var(--accent-gradient);border:0;cursor:grab;touch-action:none;transition:transform .5s var(--ease-out),box-shadow .5s var(--ease-out)}
.dm-drag .dm-chip.lifted{cursor:grabbing;box-shadow:0 14px 24px -6px rgb(0 0 0/.7),0 0 0 1px rgb(255 255 255/.25)}
.dm-drag .dm-chip.dragging{transition:box-shadow .3s}
.dm-drag p{color:var(--muted);font-size:.75rem;text-align:center}
`;
const STEP = 74.7;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'drag',
    css,
    `<div class="track"><span class="slot"></span><span class="slot"></span><span class="slot"></span>
     <button type="button" class="dm-chip" data-run aria-pressed="false">A</button></div>
     <p aria-live="polite"></p>`,
  );
  const chip = s.$<HTMLButtonElement>('.dm-chip');
  const note = s.$('p');
  const hint = s.t('Drag it, or press Enter and use arrows', 'Arrástralo, o Enter y flechas');
  chip.setAttribute('aria-label', s.t('Card A', 'Ficha A'));
  note.textContent = hint;
  let slot = 0;
  let lifted = false;
  let from: number | null = null;
  let moved = false;

  const place = (x = slot * STEP) => {
    chip.style.transform = `translateX(${x}px)${lifted ? ' scale(1.1) rotate(-2deg)' : ''}`;
  };
  const lift = (next: boolean) => {
    lifted = next;
    chip.classList.toggle('lifted', next);
    chip.setAttribute('aria-pressed', String(next));
    note.textContent = next
      ? s.t('Picked up. Arrows move it.', 'Tomada. Muévela con las flechas.')
      : s.t(`Dropped in place ${slot + 1}`, `Soltada en la posición ${slot + 1}`);
    place();
  };
  s.on(chip, 'click', (e) => {
    // A keyboard click has no detail; pointer presses are handled below.
    if (e.detail === 0) lift(!lifted);
  });
  s.on(chip, 'keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step && lifted) {
      e.preventDefault();
      slot = Math.max(0, Math.min(2, slot + step));
      place();
      note.textContent = s.t(`Moved to place ${slot + 1}`, `Movida a la posición ${slot + 1}`);
    } else if (e.key === 'Escape' && lifted) lift(false);
  });
  s.on(chip, 'pointerdown', (e) => {
    from = e.clientX - slot * STEP;
    moved = false;
    chip.setPointerCapture(e.pointerId);
    chip.classList.add('dragging');
    lift(true);
  });
  s.on(chip, 'pointermove', (e) => {
    // A shaky tap is not a drag.
    if (from === null || (!moved && Math.abs(e.clientX - from - slot * STEP) < 4)) return;
    moved = true;
    place(Math.max(-6, Math.min(2 * STEP + 6, e.clientX - from)));
  });
  const drop = (e: PointerEvent) => {
    if (from === null) return;
    const x = Math.max(0, Math.min(2 * STEP, e.clientX - from));
    from = null;
    // A plain tap sends it to the next place, so it still shows the lift.
    slot = moved ? Math.round(x / STEP) : (slot + 1) % 3;
    chip.classList.remove('dragging');
    lift(false);
  };
  s.on(chip, 'pointerup', drop);
  // The system took the pointer: nothing was dropped, so it goes back where it was.
  s.on(chip, 'pointercancel', () => {
    from = null;
    chip.classList.remove('dragging');
    lift(false);
  });
  place();
  return s.cleanup;
}
