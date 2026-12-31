// Everything that needs Supabase. Loaded on demand.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import cfg from '../../data/privado.json';
import { OWNER_KEY, forgetDevice, write } from '../card-shared';
import { AUTH_KEY, RETURN_KEY, hasStoredSession, type Verdict } from './session';

const TIMEOUT = 8000;
let client: SupabaseClient | undefined;

// What the last token refresh really answered. auth-js can delete an expired session after a
// rate limit or a server fault and then report no error at all.
let refresh: 'refused' | 'failed' | undefined;

const watched: typeof fetch = async (input, init) => {
  if (!String(input).includes('grant_type=refresh_token')) {
    const res = await fetch(input, init);
    // A request that works while the session is still there: an earlier failure is over.
    if (res.ok && refresh === 'failed' && hasStoredSession(window)) refresh = undefined;
    return res;
  }
  refresh = 'failed';
  const res = await fetch(input, init);
  if (res.ok) {
    // A captive portal answers 200 with a page of its own.
    if (
      await res
        .clone()
        .json()
        .catch(() => null)
    )
      refresh = undefined;
  } else if (res.status < 500 && res.status !== 429 && res.status !== 409) {
    // (409: another refresh got there first.)
    const body = await res
      .clone()
      .json()
      .catch(() => null);
    if (body?.error_code || body?.code || body?.error) refresh = 'refused';
  }
  return res;
};

/** True while the last refresh failed for a reason that says nothing about who this is. */
export const refreshFailed = (): boolean => refresh === 'failed';
/** True when the server itself refused the last refresh. */
export const refreshRefused = (): boolean => refresh === 'refused';

export function getClient(): SupabaseClient {
  return (client ??= createClient(cfg.url, cfg.key, {
    auth: { flowType: 'pkce' },
    global: { fetch: watched },
  }));
}

const within = <T>(ms: number, work: Promise<T>, late: T) =>
  Promise.race([work, new Promise<T>((done) => setTimeout(done, ms, late))]).catch(() => late);

async function ask(sb: SupabaseClient): Promise<Verdict> {
  const { data: stored, error: lost } = await sb.auth.getSession();
  if (!stored.session) {
    // Denied if the server refused the refresh, or if what was stored was never a session.
    if (refresh) return refresh === 'refused' ? 'denied' : 'offline';
    return lost ? 'offline' : 'denied';
  }
  const { data, error, status } = await sb.rpc('soy_dueno');
  // Only the database's own refusal counts, not a 401 or 403 from something in between.
  if ((status === 401 || status === 403) && /^(PGRST\d+|[\dA-Z]{5})$/.test(error?.code ?? ''))
    return 'denied';
  if (!error && data === true) return hasStoredSession(window) ? 'owner' : 'offline';
  if (!error && data === false) return 'denied';
  return 'offline';
}

/** Removes this device's session and owner memory. Never fails, with or without a connection. */
async function forget(sb: SupabaseClient): Promise<void> {
  await within(3000, sb.auth.signOut({ scope: 'local' }), undefined);
  write(window, AUTH_KEY, '');
  forgetDevice(window);
}

/** The database decides who the owner is; the email stored in the browser is never read. */
export async function verifyOwner(sb: SupabaseClient): Promise<Verdict> {
  const verdict = await within<Verdict>(TIMEOUT, ask(sb), 'offline');
  if (verdict === 'owner') write(window, OWNER_KEY, '1'); // lets the Card open its tools offline
  if (verdict === 'denied') await forget(sb);
  return verdict;
}

export async function signIn(win: Window): Promise<void> {
  if (!win.navigator.onLine) throw new Error('offline');
  win.sessionStorage.setItem(RETURN_KEY, win.location.pathname + win.location.hash);
  const { error } = await getClient().auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${win.location.origin}/agricultura/`,
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) {
    win.sessionStorage.removeItem(RETURN_KEY);
    throw error;
  }
}

export async function signOut(win: Window): Promise<void> {
  await forget(getClient());
  win.sessionStorage.removeItem(RETURN_KEY);
}
