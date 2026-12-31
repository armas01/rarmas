import { stage } from './_kit';

const css = `
.dm-toast{justify-content:flex-end}
.dm-toast .pile{position:absolute;inset:0 0 52px;pointer-events:none}
.dm-toast .note{position:absolute;left:8px;right:8px;bottom:6px;height:38px;display:flex;align-items:center;gap:var(--space-2);padding:0 var(--space-3);border-radius:var(--radius-1);border:1px solid var(--line);background:var(--surface-2);box-shadow:0 8px 20px -10px rgb(0 0 0/.8);font-weight:600;transform-origin:50% 0;transition:transform .5s var(--ease-out),opacity .5s}
.dm-toast .note::before{content:'';width:8px;height:8px;border-radius:50%;background:#4ade80}
`;

export function mount(el: HTMLElement): () => void {
  const s = stage(
    el,
    'toast',
    css,
    `<div class="pile" role="status"></div><button type="button" data-run></button>`,
  );
  const pile = s.$('.pile');
  const button = s.$('button');
  button.textContent = s.t('Save', 'Guardar');
  const messages = [
    s.t('Changes saved', 'Cambios guardados'),
    s.t('Link copied', 'Enlace copiado'),
    s.t('Invite sent', 'Invitación enviada'),
  ];
  let n = 0;

  const arrange = () => {
    const notes = Array.from(pile.children) as HTMLElement[];
    notes.reverse().forEach((note, depth) => {
      note.style.transform = `translateY(${-depth * 14}px) scale(${1 - depth * 0.07})`;
      note.style.opacity = depth > 2 ? '0' : String(1 - depth * 0.25);
    });
    notes.slice(3).forEach((note) => note.remove());
  };
  s.on(button, 'click', () => {
    const note = document.createElement('div');
    note.className = 'note';
    note.textContent = messages[n++ % messages.length];
    pile.append(note);
    arrange();
    s.anim(
      note,
      [
        { transform: 'translateY(30px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      500,
    );
    s.later(() => {
      note.remove();
      arrange();
    }, 3500);
  });
  return s.cleanup;
}
