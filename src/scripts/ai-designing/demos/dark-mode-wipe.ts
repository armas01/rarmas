import { stage } from './_kit';

const css = `
.dm-wipe{border-radius:var(--radius-1);overflow:hidden;isolation:isolate}
.dm-wipe .face{position:absolute;inset:0;padding:var(--space-4);background:#f4f4f2;color:#0a0a0b}
.dm-wipe .face.dark{background:#0a0a0b;color:#f5f5f7}
.dm-wipe .face i{display:block;height:8px;margin-top:10px;width:78%;border-radius:4px;background:currentColor;opacity:.18}
.dm-wipe .face i+i{width:52%}
.dm-wipe .face b{font-size:1rem}
.dm-wipe button{position:absolute;right:var(--space-3);bottom:var(--space-3);z-index:1}
`;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'wipe',
    css,
    `<div class="face dark" aria-hidden="true"></div>
     <div class="face next" aria-hidden="true" hidden></div>
     <button type="button" data-run aria-pressed="true"></button>`,
  );
  const [face, next] = s.$$('.face');
  const button = s.$<HTMLButtonElement>('button');
  const content = `<b>Aa</b><i></i><i></i>`;
  face.innerHTML = next.innerHTML = content;
  button.textContent = s.t('Dark', 'Oscuro');
  let dark = true;
  let running: Animation | undefined;

  s.on(button, 'click', () => {
    // Settle an unfinished wipe by hand: its finish event would arrive after the new one starts.
    running?.cancel();
    face.classList.toggle('dark', dark);
    dark = !dark;
    button.setAttribute('aria-pressed', String(dark));
    next.classList.toggle('dark', dark);
    next.hidden = false;
    const b = button.getBoundingClientRect();
    const r = s.root.getBoundingClientRect();
    const at = `${b.left + b.width / 2 - r.left}px ${b.top + b.height / 2 - r.top}px`;
    running = s.anim(next, [{ clipPath: `circle(0 at ${at})` }, { clipPath: `circle(150% at ${at})` }], 700);
    running.onfinish = () => {
      face.classList.toggle('dark', dark);
      next.hidden = true;
    };
  });
  return s.cleanup;
}
