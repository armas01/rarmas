import { stage } from './_kit';

const css = `
.dm-fan button.group{position:relative;width:220px;height:88px;padding:0;border:0;background:none;border-radius:var(--radius-2)}
.dm-fan .face{position:absolute;top:10px;left:88px;width:44px;height:44px;display:grid;place-items:center;border-radius:50%;border:2px solid var(--surface);font-size:.8125rem;font-weight:800;color:#0a0a0b;transform:translateX(var(--shut));transition:transform .6s var(--ease-out)}
.dm-fan .face small{position:absolute;top:50px;font-size:.6875rem;font-weight:600;color:var(--muted);opacity:0;transition:opacity .4s}
.dm-fan .open .face{transform:translateX(var(--open))}
.dm-fan .open small{opacity:1}
`;
const people = [
  ['AM', 'Ana', '#8fb4ff'],
  ['BR', 'Beto', '#c4b0ff'],
  ['CS', 'Caro', '#8fe3c8'],
  ['DP', 'Diego', '#ffc99a'],
];

export function mount(el: HTMLElement): () => void {
  const faces = people
    .map(
      ([initials, name, colour], i) =>
        `<span class="face" style="background:${colour};--shut:${(i - 1.5) * 18}px;--open:${(i - 1.5) * 56}px;z-index:${4 - i}">${initials}<small>${name}</small></span>`,
    )
    .join('');
  const s = stage(
    el,
    'fan',
    css,
    `<button type="button" class="group" data-run aria-expanded="false">${faces}</button>`,
  );
  const button = s.$<HTMLButtonElement>('button');
  button.setAttribute(
    'aria-label',
    s.t('Team: Ana, Beto, Caro and Diego', 'Equipo: Ana, Beto, Caro y Diego'),
  );
  const set = (open: boolean) => {
    button.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
  };
  // Focus and hover open it. A press only closes it again from the keyboard, or on a second tap.
  let wasOpen = false;
  let pointer = '';
  s.on(button, 'pointerdown', (e) => {
    pointer = e.pointerType;
    wasOpen = button.classList.contains('open');
  });
  s.on(button, 'click', (e) => {
    if (e.detail === 0) set(!button.classList.contains('open'));
    else set(pointer === 'mouse' || !wasOpen);
  });
  s.on(button, 'focus', () => set(true));
  s.on(button, 'blur', () => set(false));
  s.on(button, 'pointerenter', (e) => e.pointerType === 'mouse' && set(true));
  s.on(button, 'pointerleave', (e) => e.pointerType === 'mouse' && set(false));
  return s.cleanup;
}
