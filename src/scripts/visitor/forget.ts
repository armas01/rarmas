// Privacy page: what this browser's token has recorded, deleted on request.
import { call } from './api';
import { dropToken, readToken } from './token';

export function initForget(doc: Document, win: Window): void {
  const box = doc.querySelector<HTMLElement>('[data-forget]');
  const button = box?.querySelector('button');
  const status = box?.querySelector<HTMLElement>('[role="status"]');
  if (!box || !button || !status) return;
  const sync = () => {
    const known = readToken(doc) !== null;
    button.hidden = !known;
    if (!known && !status.textContent) status.textContent = box.dataset.none!;
  };
  button.addEventListener('click', async () => {
    button.disabled = true;
    const ok = await call(win, 'visita_borrar', { token: readToken(doc) });
    button.disabled = false;
    // The cookie stays until the data is gone: it is the only key to it.
    if (ok) dropToken(doc);
    status.textContent = (ok ? box.dataset.done : box.dataset.failed)!;
    sync();
  });
  sync();
}
