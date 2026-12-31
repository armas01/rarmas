import { stage } from './_kit';

const css = `
.dm-focus{flex-direction:row;gap:var(--space-2)}
.dm-focus button{width:68px;height:96px;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:var(--radius-1);font-size:.75rem;transition:transform .45s var(--ease-out),opacity .45s}
.dm-focus button b{font-size:1.125rem}
.dm-focus button[aria-pressed='true']{border-color:var(--accent-a)}
.dm-focus.picking button{opacity:.4;transform:scale(.92)}
.dm-focus.picking button.on{opacity:1;transform:scale(1.08)}
`;
const plans = [
  ['Mini', '$3'],
  ['Plus', '$8'],
  ['Max', '$20'],
];

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'focus',
    css,
    plans
      .map(([name, price]) => `<button type="button" aria-pressed="false"><b>${price}</b>${name}</button>`)
      .join(''),
  );
  const buttons = s.$$<HTMLButtonElement>('button');
  buttons[1].setAttribute('data-run', '');
  const stageOn = (button: Element | null) => {
    const chosen = button ?? buttons.find((b) => b.getAttribute('aria-pressed') === 'true') ?? null;
    s.root.classList.toggle('picking', !!chosen);
    buttons.forEach((b) => b.classList.toggle('on', b === chosen));
  };
  buttons.forEach((button) => {
    s.on(button, 'pointerenter', () => stageOn(button));
    s.on(button, 'focus', () => stageOn(button));
    s.on(button, 'blur', () => stageOn(null));
    s.on(button, 'click', () => {
      const pressed = button.getAttribute('aria-pressed') !== 'true';
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button && pressed)));
      stageOn(pressed ? button : null);
    });
  });
  s.on(s.root, 'pointerleave', () => stageOn(null));
  return s.cleanup;
}
