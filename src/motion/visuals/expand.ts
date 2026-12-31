import type { MotionModule } from '../types';

/** A picture grows into a large view from where it stands, and goes back there. */
const expand: MotionModule = (el) => {
  const dialog = el.parentElement?.querySelector<HTMLDialogElement>('[data-large]');
  const frame = dialog?.querySelector<HTMLElement>('[data-large-frame]');
  if (!dialog || !frame) return;
  const off = new AbortController();
  const { signal } = off;
  let from: HTMLElement | null = null;

  /** Where the small picture is, as a transform of the large one. */
  const start = () => {
    const a = from!.getBoundingClientRect();
    const b = dialog.getBoundingClientRect();
    const scale = Math.max(a.width / b.width, a.height / b.height);
    const x = a.x + a.width / 2 - (b.x + b.width / 2);
    const y = a.y + a.height / 2 - (b.y + b.height / 2);
    return { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0.4 };
  };
  const rest = { transform: 'none', opacity: 1 };
  const easing = 'cubic-bezier(0.16, 1, 0.3, 1)';

  el.addEventListener(
    'click',
    (e) => {
      const button = (e.target as Element).closest<HTMLElement>('[data-expand]');
      const slot = button?.parentElement?.querySelector('.slot');
      if (!button || !slot) return;
      from = button.parentElement;
      frame.replaceChildren(slot.cloneNode(true));
      dialog.showModal();
      dialog.animate([start(), rest], { duration: 450, easing });
    },
    { signal },
  );
  let closing: Animation | null = null;
  const close = () => {
    if (closing || !dialog.open) return;
    closing = dialog.animate([rest, { ...start(), opacity: 0 }], { duration: 260, easing: 'ease-in' });
    closing.onfinish = () => {
      closing = null;
      dialog.close();
      frame.replaceChildren();
    };
  };
  dialog.addEventListener('click', close, { signal });
  dialog.addEventListener(
    'cancel',
    (e) => {
      e.preventDefault();
      close();
    },
    { signal },
  );
  return () => off.abort();
};
export default expand;
