import { stage } from './_kit';

const css = `
.dm-decode .word{font-size:1.75rem;font-weight:800;letter-spacing:.06em;white-space:pre;font-variant-numeric:tabular-nums}
.dm-decode .word i{display:inline-block;width:1.05ch;font-style:normal;text-align:center}
.dm-decode .word i.noise{color:var(--accent-a)}
`;
const noise = 'ABCDEFGHJKLMNPQRSTUVXYZ0123456789#%&';

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'decode',
    css,
    `<div class="word" role="img"></div>
     <button type="button" data-run></button>`,
  );
  const word = s.$('.word');
  const button = s.$('button');
  const text = s.t('DECODED', 'DESCIFRA');
  word.setAttribute('aria-label', text);
  button.textContent = s.t('Replay', 'Repetir');
  word.innerHTML = [...text].map((c) => `<i aria-hidden="true">${c}</i>`).join('');
  const letters = s.$$('.word i');
  let timer: ReturnType<typeof setTimeout> | undefined;

  const frame = (step: number) => {
    let pending = false;
    letters.forEach((letter, i) => {
      const settled = step >= 3 + i * 2;
      pending ||= !settled;
      letter.classList.toggle('noise', !settled);
      letter.textContent = settled ? text[i] : noise[Math.floor(Math.random() * noise.length)];
    });
    if (pending) timer = s.later(() => frame(step + 1), 50);
  };
  s.on(button, 'click', () => {
    s.clear(timer);
    frame(0);
  });
  return s.cleanup;
}
