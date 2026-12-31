// Owner mode: the account button and the bar. Loaded on demand.
import css from '../../styles/owner.css?inline';
import { forgetDevice } from '../card-shared';
import { getClient, refreshFailed, refreshRefused, signIn, signOut, verifyOwner } from './client';
import { AUTH_KEY, RETURN_KEY, announce, hasStoredSession, type Verdict } from './session';

const LINKS = [
  ['AI Designing', '/ai-designing/'],
  ['Card stats', '/card/#stats'],
  ['agricultura', '/agricultura/'],
] as const;

/** Removes the signed-in state from the page. Set only while the page shows it. */
let takeOff: (() => void) | undefined;

function end(win: Window): void {
  // A reload is the surest way to take every owner-only thing off the page, but needs a connection.
  if (win.navigator.onLine) win.location.reload();
  else takeOff?.();
}

async function leave(win: Window): Promise<void> {
  await signOut(win);
  end(win);
}

/** Notices a sign-out in another tab, or one that happened before Back restored this page. */
function watch(win: Window): void {
  // A token refresh rewrites the key, so only its absence counts.
  const check = () => takeOff && !hasStoredSession(win) && end(win);
  win.addEventListener('storage', (e) => (e.key === AUTH_KEY || e.key === null) && check());
  win.addEventListener('pageshow', (e) => e.persisted && check());
}

/** A click on the account button. Rejects if Google cannot be opened. */
export async function account(win: Window): Promise<void> {
  if (hasStoredSession(win)) await leave(win);
  else await signIn(win);
}

/**
 * Renames the account buttons and returns a way to undo it. While the Card is being seen as a
 * visitor they keep the visitor's name.
 */
function signedInLabel(doc: Document): () => void {
  const buttons = Array.from(doc.querySelectorAll('[data-account]'), (button) => {
    const span = button.querySelector('span');
    return {
      button,
      span,
      name: button.getAttribute('aria-label') ?? '',
      text: span?.textContent ?? '',
      lang: button.getAttribute('lang'),
    };
  });
  const rename = (signedIn: boolean) => {
    for (const { button, span, name, text, lang } of buttons) {
      button.setAttribute('aria-label', signedIn ? 'Sign out' : name);
      if (span) span.textContent = signedIn ? 'Sign out' : text;
      // "Sign out" is English also on the Spanish pages.
      if (signedIn) button.setAttribute('lang', 'en');
      else if (lang === null) button.removeAttribute('lang');
      else button.setAttribute('lang', lang);
    }
  };
  const html = doc.documentElement;
  const sync = () => rename(!html.hasAttribute('data-card-visitor'));
  const visitor = new MutationObserver(sync);
  visitor.observe(html, { attributeFilter: ['data-card-visitor'] });
  sync();
  return () => {
    visitor.disconnect();
    rename(false);
  };
}

/** After signing out offline the page stays: hand the focus the bar had to the account button. */
function focusAccount(doc: Document): void {
  const buttons = Array.from(doc.querySelectorAll<HTMLElement>('[data-account]'));
  // On phones the button is inside the closed menu: its toggle is the nearest thing.
  const shown = buttons.find((b) => b.getClientRects().length);
  (shown ?? doc.querySelector<HTMLElement>('.nav-toggle') ?? buttons[0])?.focus();
}

function mountBar(doc: Document, win: Window): void {
  if (doc.querySelector('[data-owner-bar]')) return;
  const style = doc.createElement('style');
  style.textContent = css;
  doc.head.append(style);

  const bar = doc.createElement('nav');
  bar.className = 'owner-bar';
  bar.setAttribute('data-owner-bar', '');
  bar.setAttribute('aria-label', 'Owner tools');
  bar.lang = 'en';
  for (const [text, href] of LINKS) {
    const a = doc.createElement('a');
    a.href = href;
    a.textContent = text;
    bar.append(a);
  }
  const out = doc.createElement('button');
  out.type = 'button';
  out.textContent = 'Sign out';
  out.addEventListener('click', () => {
    out.disabled = true;
    void leave(win).then(() => {
      if (!win.navigator.onLine) focusAccount(doc);
    });
  });
  bar.append(out);
  doc.body.append(bar);
}

export async function startOwnerMode(doc: Document, win: Window): Promise<Verdict> {
  const restore = signedInLabel(doc);
  takeOff = () => {
    takeOff = undefined;
    restore();
    doc.documentElement.removeAttribute('data-is-owner');
    doc.querySelector('[data-owner-bar]')?.remove();
    announce('denied');
  };
  watch(win);
  let sb: ReturnType<typeof getClient> | undefined;
  let verdict: Verdict = 'offline';
  try {
    sb = getClient();
    verdict = await verifyOwner(sb);
  } catch {
    /* storage or network trouble: keep what the device remembers */
  }
  if (verdict === 'owner') {
    doc.documentElement.setAttribute('data-is-owner', '');
    mountBar(doc, win);
  } else if (verdict === 'denied' || !hasStoredSession(win)) {
    takeOff = undefined;
    restore();
    win.sessionStorage.removeItem(RETURN_KEY);
  }
  // auth-js can end the session under an open page, without touching storage events.
  if (takeOff)
    sb?.auth.onAuthStateChange((event) => {
      // A refresh that failed for want of signal says nothing about who this is.
      if (event !== 'SIGNED_OUT' || refreshFailed()) return;
      // Also heard when another tab signs out, and that tab does its own forgetting.
      if (refreshRefused()) forgetDevice(win);
      takeOff?.();
    });
  announce(verdict, sb);
  return verdict;
}
