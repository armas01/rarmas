import { stage } from './_kit';

const css = `
.dm-check svg{width:56px;height:56px;fill:none;stroke:#4ade80;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.dm-check .ghost{stroke:var(--line)}
.dm-check .draw{stroke-dasharray:1;stroke-dashoffset:1}
.dm-check .done .draw{stroke-dashoffset:0}
.dm-check .state{font-weight:700;min-height:1.3em}
`;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'check',
    css,
    `<svg viewBox="0 0 56 56" aria-hidden="true">
       <circle class="ghost" cx="28" cy="28" r="25"/>
       <circle class="draw" cx="28" cy="28" r="25" pathLength="1" transform="rotate(-90 28 28)"/>
       <path class="draw" d="M17 29l8 8 15-17" pathLength="1"/>
     </svg>
     <div class="state" role="status"></div>
     <button type="button" data-run></button>`,
  );
  const svg = s.$<SVGSVGElement>('svg');
  const state = s.$('.state');
  const button = s.$('button');
  button.textContent = s.t('Pay', 'Pagar');
  s.on(button, 'click', () => {
    svg.classList.add('done');
    state.textContent = s.t('Paid', 'Pagado');
    s.$$<SVGElement>('.draw').forEach((part, i) =>
      s.anim(part, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 450, {
        delay: i * 300,
        fill: 'backwards',
      }),
    );
  });
  return s.cleanup;
}
