import { stage } from './_kit';

const css = `
.dm-expand .card{position:absolute;inset:0;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--space-1);padding:var(--space-4);border:0;border-radius:var(--radius-1);background:none;outline:none}
.dm-expand .card>*{position:relative}
.dm-expand .fill.fill{position:absolute;inset:0;background:linear-gradient(135deg,#1f3a75,#3f2a72);clip-path:inset(34px 40px round 12px);transition:clip-path .6s var(--ease-out)}
.dm-expand .open .fill{clip-path:inset(0 0 round 12px)}
/* The ring is its own box: on the clipped one it would be cut away. */
.dm-expand .ring.ring{position:absolute;inset:34px 40px;border-radius:12px;pointer-events:none;transition:inset .6s var(--ease-out)}
.dm-expand .open .ring{inset:0}
.dm-expand .card:focus-visible .ring{outline:var(--focus-ring);outline-offset:3px}
.dm-expand b{font-size:.9375rem}
.dm-expand small.small{position:absolute;bottom:36px;opacity:0;transition:opacity .4s;font-weight:500}
.dm-expand small+small.small{bottom:14px}
.dm-expand .open small{opacity:1}
`;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'expand',
    css,
    `<button type="button" class="card" data-run aria-expanded="false"><span class="fill" aria-hidden="true"></span><span class="ring" aria-hidden="true"></span><b></b><small class="small"></small><small class="small"></small></button>`,
  );
  const card = s.$<HTMLButtonElement>('.card');
  s.$('b').textContent = 'Cajón del Maipo';
  const [detail, back] = s.$$('small');
  detail.textContent = s.t('Saturday · 14 km · 620 m up', 'Sábado · 14 km · 620 m de subida');
  back.textContent = s.t('Press again to close', 'Presiona otra vez para cerrar');
  s.on(card, 'click', () => {
    const open = card.classList.toggle('open');
    card.setAttribute('aria-expanded', String(open));
  });
  return s.cleanup;
}
