import { stage } from './_kit';

const css = `
.dm-fade button.play{position:relative;width:72px;height:72px;padding:0;border-radius:50%}
.dm-fade svg{position:absolute;inset:20px;width:30px;height:30px;fill:currentColor;transition:opacity .35s,filter .35s,transform .35s var(--ease-out)}
.dm-fade svg.off{opacity:0;filter:blur(6px);transform:scale(.6)}
.dm-fade p{color:var(--muted);min-height:1.3em}
`;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'fade',
    css,
    `<button type="button" class="play" data-run aria-pressed="false">
       <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>
       <svg viewBox="0 0 24 24" aria-hidden="true" class="off"><path d="M6 4.5h4v15H6zm8 0h4v15h-4z"/></svg>
     </button>
     <p aria-hidden="true"></p>`,
  );
  const button = s.$<HTMLButtonElement>('button');
  const [play, pause] = s.$$<SVGElement>('svg');
  const label = s.$('p');
  button.setAttribute('aria-label', s.t('Play', 'Reproducir'));
  label.textContent = s.t('Paused', 'En pausa');
  s.on(button, 'click', () => {
    const playing = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(playing));
    play.classList.toggle('off', playing);
    pause.classList.toggle('off', !playing);
    label.textContent = playing ? s.t('Playing', 'Reproduciendo') : s.t('Paused', 'En pausa');
  });
  return s.cleanup;
}
