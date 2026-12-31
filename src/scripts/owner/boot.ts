// Loaded on every page, so it stays tiny: login code arrives only for a click or a stored session.
import { RETURN_KEY, announce, hasStoredSession } from './session';

export function bootOwner(doc: Document, win: Window): void {
  const buttons = doc.querySelectorAll<HTMLButtonElement>('[data-account]');
  const message = doc.querySelector<HTMLElement>('[data-account-msg]');
  const busy = (on: boolean) => buttons.forEach((b) => (b.disabled = on));
  let timer = 0;
  const say = (text = '') => {
    win.clearTimeout(timer);
    if (message) message.textContent = text;
    if (text) timer = win.setTimeout(say, 6000);
  };
  // A sign-in left halfway must not redirect a later one.
  const dropReturn = () => {
    try {
      win.sessionStorage.removeItem(RETURN_KEY);
    } catch {
      /* no storage, nothing to drop */
    }
  };

  buttons.forEach((button) =>
    button.addEventListener('click', async () => {
      const leaving = hasStoredSession(win);
      const ready = () => {
        busy(false);
        button.focus();
      };
      busy(true);
      say();
      try {
        await (await import('./mode')).account(win);
        // Signing out offline stays on this page.
        if (leaving && !win.navigator.onLine) ready();
      } catch {
        ready();
        if (!leaving) say(message?.dataset.text);
      }
    }),
  );
  dropReturn();
  // Coming back from Google with the Back button restores the page as it was left.
  win.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    busy(false);
    dropReturn();
  });

  if (hasStoredSession(win))
    import('./mode').then(
      (m) => m.startOwnerMode(doc, win),
      () => announce('offline'),
    );
}
