import { stage } from './_kit';

const css = `
.dm-delete{justify-content:flex-start;gap:0}
.dm-delete ul{list-style:none;width:100%;padding:0}
.dm-delete li{height:46px;overflow:hidden;display:flex;align-items:center;justify-content:space-between;padding-left:var(--space-3);border-bottom:1px solid var(--line)}
.dm-delete li button{border:0;background:none;color:var(--muted);font-size:1.25rem;padding:0}
.dm-delete .undo{margin:auto}
`;

export function mount(el: HTMLElement): () => void {
  const s = stage(el, 'delete', css, `<ul></ul><button type="button" class="undo" hidden></button>`);
  const list = s.$('ul');
  const undo = s.$<HTMLButtonElement>('.undo');
  const names = [
    s.t('Old draft', 'Borrador viejo'),
    s.t('Test order', 'Pedido de prueba'),
    s.t('Spam reply', 'Respuesta spam'),
  ];
  undo.textContent = s.t('Restore the list', 'Restaurar la lista');
  const removed: { row: HTMLLIElement; index: number }[] = [];

  const rows = names.map((name) => {
    const row = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = name;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '×';
    button.setAttribute('aria-label', s.t(`Delete ${name}`, `Borrar ${name}`));
    row.append(label, button);
    return row;
  });
  list.append(...rows);
  const mark = () => {
    s.$$('[data-run]').forEach((b) => b.removeAttribute('data-run'));
    (list.querySelector('li:not([inert]) button') ?? undo).setAttribute('data-run', '');
  };
  mark();

  s.on(list, 'click', (e) => {
    const row = (e.target as Element).closest('button')?.closest('li');
    if (!row || row.inert) return;
    row.inert = true;
    removed.push({ row, index: rows.indexOf(row) });
    s.anim(
      row,
      [
        { transform: 'none', opacity: 1 },
        { transform: 'translateX(100%)', opacity: 0 },
      ],
      300,
      {
        fill: 'forwards',
      },
    ).onfinish = () => {
      s.anim(row, [{ height: '46px' }, { height: '0px', borderBottomWidth: 0 }], 300, {
        fill: 'forwards',
      }).onfinish = () => {
        row.remove();
        undo.hidden = list.childElementCount > 1;
        mark();
        const nextButton = list.querySelector<HTMLButtonElement>('button') ?? undo;
        if (document.activeElement === document.body) nextButton.focus({ preventScroll: true });
      };
    };
  });
  s.on(undo, 'click', () => {
    rows.forEach((row) => {
      row.getAnimations?.().forEach((a) => a.cancel());
      row.inert = false;
    });
    list.append(...rows);
    removed.length = 0;
    undo.hidden = true;
    mark();
    rows[0].querySelector('button')!.focus({ preventScroll: true });
  });
  return s.cleanup;
}
