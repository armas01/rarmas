import { write } from '../card-shared';
import { call } from './api';
import { CLOSED_KEY } from './boot';
import { record } from './record';
import { keepToken, readToken } from './token';

/** Shows the banner. Accept creates the token; closing it creates nothing. */
export function ask(doc: Document, win: Window & typeof globalThis = window): void {
  const box = doc.querySelector<HTMLElement>('[data-ask-visitor]');
  if (!box) return;
  const part = (name: string) => box.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
  const form = part('name') as HTMLFormElement;
  const input = form.querySelector('input')!;
  const button = form.querySelector<HTMLButtonElement>('button')!;
  const status = box.querySelector<HTMLElement>('[data-ask-status]')!;

  let saved: () => Promise<boolean> = async () => false;

  const close = () => {
    if (!readToken(doc)) write(win, CLOSED_KEY, String(Date.now()));
    box.removeAttribute('data-open');
    win.setTimeout(() => (box.hidden = true), 400);
  };

  box.querySelector('[data-ask-accept]')!.addEventListener('click', () => {
    keepToken(doc, win.crypto.randomUUID());
    saved = record(doc, win);
    box.setAttribute('data-naming', '');
    part('ask').hidden = true;
    form.hidden = false;
    input.focus({ preventScroll: true });
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = input.value.trim();
    if (!nombre) return close();
    button.disabled = true;
    // The name is kept with the visit, so the visit has to be there first.
    const ok = (await saved()) && (await call(win, 'visita_nombre', { token: readToken(doc), nombre }));
    button.disabled = false;
    if (!ok) {
      status.textContent = status.dataset.failed!;
      return;
    }
    form.hidden = true;
    status.textContent = status.dataset.thanks!.replace('{name}', nombre);
    win.setTimeout(close, 3000);
  });
  box.querySelector('[data-ask-close]')!.addEventListener('click', close);
  box.addEventListener('keydown', (e) => e.key === 'Escape' && close());

  box.hidden = false;
  void box.offsetWidth; // so it slides in
  box.setAttribute('data-open', '');
}
