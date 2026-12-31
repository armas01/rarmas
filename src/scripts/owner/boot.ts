// Loaded on every page, so it stays tiny: login code arrives only for a click or a stored session.
import { announce, hasStoredSession } from './session';

export function bootOwner(doc: Document, win: Window): void {
  const buttons = doc.querySelectorAll<HTMLButtonElement>('[data-account]');
  const message = doc.querySelector<HTMLElement>('[data-account-msg]');
  const busy = (on: boolean) => buttons.forEach((b) => (b.disabled = on));
  const say = (text = '') => message && (message.textContent = text);

  buttons.forEach((button) =>
    button.addEventListener('click', async () => {
      busy(true);
      say();
      try {
        await (await import('./mode')).account(win);
      } catch {
        busy(false);
        say(message?.dataset.text);
      }
    }),
  );
  // Coming back from Google with the Back button restores the page as it was left.
  win.addEventListener('pageshow', (e) => e.persisted && busy(false));

  if (hasStoredSession(win))
    import('./mode').then(
      (m) => m.startOwnerMode(doc, win),
      () => announce('offline'),
    );
}
