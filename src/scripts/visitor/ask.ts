import { write } from '../card-shared';
import { call } from './api';
import { CLOSED_KEY, keepChoice } from './boot';
import { record } from './record';
import { dropToken, keepToken, readToken } from './token';

const ready = new WeakMap<HTMLElement, (review: boolean) => void>();

/**
 * Shows the banner: accept, or review each kind by hand. `review` opens it at the choices, as the link at
 * the foot of the page does. Accepting creates the token; closing it creates nothing.
 */
export function ask(doc: Document, win: Window & typeof globalThis = window, review = false): void {
  const box = doc.querySelector<HTMLElement>('[data-ask-visitor]');
  if (!box) return;
  if (!ready.has(box)) ready.set(box, prepare(box, doc, win));
  ready.get(box)!(review);
}

function prepare(box: HTMLElement, doc: Document, win: Window & typeof globalThis) {
  const part = (name: string) => box.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
  const form = part('name') as HTMLFormElement;
  const choices = part('review') as HTMLFormElement;
  const analytics = choices.querySelector<HTMLInputElement>('[name="analytics"]')!;
  const input = form.querySelector('input')!;
  const button = form.querySelector<HTMLButtonElement>('button')!;
  const status = box.querySelector<HTMLElement>('[data-ask-status]')!;

  let saved: () => Promise<boolean> = async () => false;
  let timer = 0;
  let back: HTMLElement | null = null;

  const show = (name: 'ask' | 'review' | 'name' | null) => {
    for (const p of ['ask', 'review', 'name']) part(p).hidden = p !== name;
    box.toggleAttribute('data-naming', name === 'name');
    status.textContent = '';
  };
  const close = () => {
    win.clearTimeout(timer);
    if (!readToken(doc)) write(win, CLOSED_KEY, String(Date.now()));
    box.removeAttribute('data-open');
    timer = win.setTimeout(() => (box.hidden = true), 400);
    back?.focus({ preventScroll: true });
    back = null;
  };
  const say = (text: string) => {
    show(null);
    status.textContent = text;
    timer = win.setTimeout(close, 3000);
  };
  const review = () => {
    analytics.checked = readToken(doc) !== null;
    show('review');
    analytics.focus({ preventScroll: true });
  };
  const accept = () => {
    keepChoice(win, true);
    // Already accepted: the same token goes on.
    if (readToken(doc)) return say(status.dataset.saved!);
    keepToken(doc, win.crypto.randomUUID());
    saved = record(doc, win);
    show('name');
    input.focus({ preventScroll: true });
  };
  const refuse = async () => {
    const token = readToken(doc);
    // The cookie stays until the data is gone: it is the only key to it.
    if (token && !(await call(win, 'visita_borrar', { token }))) {
      status.textContent = status.dataset.failed!;
      return;
    }
    dropToken(doc);
    keepChoice(win, false);
    say(status.dataset.saved!);
  };

  box.querySelectorAll('[data-ask-accept]').forEach((b) => b.addEventListener('click', accept));
  box.querySelector('[data-ask-review]')!.addEventListener('click', review);
  choices.addEventListener('submit', (e) => {
    e.preventDefault();
    if (analytics.checked) accept();
    else void refuse();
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
    say(status.dataset.thanks!.replace('{name}', nombre));
  });
  box.querySelector('[data-ask-close]')!.addEventListener('click', close);
  box.addEventListener('keydown', (e) => e.key === 'Escape' && close());

  return (atReview: boolean) => {
    win.clearTimeout(timer);
    box.hidden = false;
    if (atReview) {
      back = doc.activeElement as HTMLElement | null;
      review();
    } else show('ask');
    void box.offsetWidth; // so it slides in
    box.setAttribute('data-open', '');
  };
}
