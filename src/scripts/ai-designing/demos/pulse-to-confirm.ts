import { stage } from './_kit';

const css = `
.dm-pulse .wrap{position:relative}
.dm-pulse .ring{position:absolute;inset:0;border:2px solid #4ade80;border-radius:var(--radius-pill);opacity:0;pointer-events:none}
.dm-pulse button{min-width:136px}
.dm-pulse code{color:var(--muted)}
`;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'pulse',
    css,
    `<code>rarmas.cl/ai-designing</code>
     <div class="wrap"><span class="ring" aria-hidden="true"></span><button type="button" data-run></button></div>`,
  );
  const button = s.$('button');
  const ring = s.$('.ring');
  const idle = s.t('Copy link', 'Copiar enlace');
  button.textContent = idle;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A demonstration: it does not touch the visitor's clipboard.
  s.on(button, 'click', () => {
    s.clear(timer);
    button.textContent = s.t('✓ Copied', '✓ Copiado');
    s.anim(button, [{ transform: 'scale(0.94)' }, { transform: 'none' }], 300);
    s.anim(
      ring,
      [
        { transform: 'none', opacity: 0.9 },
        { transform: 'scale(1.3, 1.8)', opacity: 0 },
      ],
      700,
    );
    timer = s.later(() => (button.textContent = idle), 1800);
  });
  return s.cleanup;
}
