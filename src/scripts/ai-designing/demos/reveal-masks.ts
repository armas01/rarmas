import { stage } from './_kit';

const css = `
.dm-reveal .lines{width:100%;text-align:center;font-size:1.375rem;font-weight:800;letter-spacing:-.02em;line-height:1.25}
.dm-reveal .mask{display:block;overflow:hidden;padding-bottom:2px}
.dm-reveal .mask i{display:block;font-style:normal}
.dm-reveal .mask:last-child i{color:var(--accent-a)}
`;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'reveal',
    css,
    `<div class="lines"><span class="mask"><i></i></span><span class="mask"><i></i></span></div>
     <button type="button" data-run></button>`,
  );
  const lines = s.$$('.mask i');
  const button = s.$('button');
  const text = [s.t('Read this first,', 'Primero esto,'), s.t('then this.', 'después esto.')];
  button.textContent = s.t('Replay', 'Repetir');
  const play = () =>
    lines.forEach((line, i) => {
      line.textContent = text[i];
      s.anim(line, [{ transform: 'translateY(110%)' }, { transform: 'none' }], 700, {
        delay: i * 140,
        fill: 'backwards',
      });
    });
  lines.forEach((line, i) => (line.textContent = text[i]));
  s.on(button, 'click', play);
  return s.cleanup;
}
