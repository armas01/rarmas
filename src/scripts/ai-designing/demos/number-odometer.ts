import { stage } from './_kit';

const css = `
.dm-odo .reel{display:flex;font-size:2.5rem;font-weight:800;letter-spacing:-.02em;line-height:48px;font-variant-numeric:tabular-nums}
.dm-odo .col{height:48px;overflow:hidden}
.dm-odo .col span{display:block;transition:transform .9s var(--ease-out)}
.dm-odo .col i{display:block;font-style:normal;text-align:center;width:.64em}
`;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'odo',
    css,
    `<div class="reel" aria-hidden="true"></div>
     <span class="visually-hidden" role="status"></span>
     <button type="button" data-run></button>`,
  );
  const reel = s.$('.reel');
  const status = s.$('[role="status"]');
  const button = s.$('button');
  button.textContent = s.t('Add a sale', 'Sumar una venta');
  const digits = '0123456789';
  reel.innerHTML =
    `<span>$</span>` +
    `<div class="col"><span>${[...digits].map((d) => `<i>${d}</i>`).join('')}</span></div>`.repeat(4);
  const cols = s.$$('.col span');
  let value = 1280;

  const show = () => {
    const text = String(value).padStart(4, '0');
    cols.forEach((col, i) => {
      // Lower places arrive last, like a mechanical counter.
      col.style.transitionDelay = `${i * 60}ms`;
      col.style.transform = `translateY(${-48 * Number(text[i])}px)`;
    });
  };
  show();
  s.on(button, 'click', () => {
    value = value > 8500 ? 1280 : value + 137 + Math.floor(Math.random() * 900);
    show();
    status.textContent = `$${value}`;
  });
  return s.cleanup;
}
