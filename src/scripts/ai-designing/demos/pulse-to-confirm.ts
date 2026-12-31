import { stage } from './_kit';

const css = `
.dm-pulse .wrap{position:relative}
.dm-pulse .ring{position:absolute;inset:0;border:2px solid #4ade80;border-radius:var(--radius-pill);opacity:0;pointer-events:none}
.dm-pulse button{min-width:136px}
.dm-pulse code{color:var(--muted);user-select:all}
.dm-pulse p{min-height:1.3em;font-size:.75rem;text-align:center}
`;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'pulse',
    css,
    `<code></code>
     <div class="wrap"><span class="ring" aria-hidden="true"></span><button type="button" data-run></button></div>
     <p role="status"></p>`,
  );
  const button = s.$('button');
  const ring = s.$('.ring');
  const status = s.$('p');
  const link = s.t('rarmas.cl/ai-designing', 'rarmas.cl/es/ai-designing');
  const idle = s.t('Copy link', 'Copiar enlace');
  s.$('code').textContent = link;
  button.textContent = idle;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;

  s.on(button, 'click', async () => {
    s.clear(timer);
    status.textContent = '';
    let copied = true;
    try {
      await navigator.clipboard.writeText(`https://${link}/`);
    } catch {
      copied = false;
    }
    if (gone) return;
    if (copied) {
      button.textContent = s.t('✓ Copied', '✓ Copiado');
      status.textContent = s.t('Link copied', 'Enlace copiado');
      s.anim(button, [{ transform: 'scale(0.94)' }, { transform: 'none' }], 300);
      s.anim(
        ring,
        [
          { transform: 'none', opacity: 0.9 },
          { transform: 'scale(1.3, 1.8)', opacity: 0 },
        ],
        700,
      );
    } else
      status.textContent = s.t(
        'Could not copy. Select the link.',
        'No se pudo copiar. Selecciona el enlace.',
      );
    timer = s.later(() => {
      button.textContent = idle;
      status.textContent = '';
    }, 4000);
  });
  return () => {
    gone = true;
    s.cleanup();
  };
}
