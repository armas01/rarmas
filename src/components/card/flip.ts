// Turning the card over. Visitors find things to ask about on the back; the owner finds the QR.

export function setFlipped(doc: Document, on: boolean): void {
  const flip = doc.querySelector<HTMLElement>('[data-flip]');
  if (!flip) return;
  flip.toggleAttribute('data-flipped', on);
  // The side out of sight is out of reach too.
  flip.querySelectorAll<HTMLElement>('[data-face]').forEach((face) => {
    const away = (face.dataset.face === 'back') !== on;
    face.setAttribute('aria-hidden', String(away));
    face.toggleAttribute('inert', away);
  });
  doc.querySelector('[data-turn]')?.setAttribute('aria-pressed', String(on));
  const toggle = doc.querySelector<HTMLElement>('[data-flip-toggle]');
  toggle?.setAttribute('aria-pressed', String(on));
  const label = toggle?.querySelector<HTMLElement>('[data-flip-label]');
  if (label) label.textContent = (on ? toggle?.dataset.labelBack : toggle?.dataset.label) ?? '';
}

export function initFlip(doc: Document, win: Window): void {
  const flip = doc.querySelector<HTMLElement>('[data-flip]');
  const turn = doc.querySelector<HTMLButtonElement>('[data-turn]');
  const over = () => setFlipped(doc, !flip?.hasAttribute('data-flipped'));
  // Hidden in the page itself, so it is never there without something to answer it.
  if (turn) turn.hidden = false;
  turn?.addEventListener('click', over);
  doc.querySelector('[data-flip-toggle]')?.addEventListener('click', over);
  flip?.addEventListener('click', () => {
    // Selecting the name to copy it is not a turn.
    if (!win.getSelection()?.toString()) over();
  });
}
