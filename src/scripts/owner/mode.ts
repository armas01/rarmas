// Owner mode: the account button and the bar. Loaded on demand.
import css from '../../styles/owner.css?inline';
import { getClient, signIn, signOut, verifyOwner } from './client';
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

/** Renames the account buttons and returns a way to undo it. */
function signedInLabel(doc: Document): () => void {
  const undo: (() => void)[] = [];
  doc.querySelectorAll('[data-account]').forEach((button) => {
    const name = button.getAttribute('aria-label') ?? '';
    const span = button.querySelector('span');
    const text = span?.textContent ?? '';
    button.setAttribute('aria-label', 'Sign out');
    if (span) span.textContent = 'Sign out';
    undo.push(() => {
      button.setAttribute('aria-label', name);
      if (span) span.textContent = text;
    });
  });
  return () => undo.forEach((u) => u());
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
    void leave(win);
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
  announce(verdict, sb);
  return verdict;
}
