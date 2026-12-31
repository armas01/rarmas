import { stage } from './_kit';

const css = `
.dm-expand .card.card{position:absolute;inset:0;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--space-1);padding:var(--space-4);border:0;border-radius:var(--radius-1);background:linear-gradient(135deg,#1f3a75,#3f2a72);clip-path:inset(34px 40px round 12px);transition:clip-path .6s var(--ease-out)}
.dm-expand .card.open{clip-path:inset(0 0 round 12px)}
.dm-expand b{font-size:.9375rem}
.dm-expand small{position:absolute;bottom:36px;opacity:0;transition:opacity .4s;font-weight:500}
.dm-expand small+small{bottom:14px}
.dm-expand .open small{opacity:1}
.dm-expand .card:focus-visible{outline-offset:-6px}
`;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'expand',
    css,
    `<button type="button" class="card" data-run aria-expanded="false"><b></b><small></small><small></small></button>`,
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
