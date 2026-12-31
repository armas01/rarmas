// Everything that needs Supabase. Loaded on demand.
import { createClient, isAuthApiError, type SupabaseClient } from '@supabase/supabase-js';
import cfg from '../../data/privado.json';
import { OWNER_KEY, write } from '../card-shared';
import { AUTH_KEY, RETURN_KEY, type Verdict } from './session';

const TIMEOUT = 8000;
let client: SupabaseClient | undefined;

export function getClient(): SupabaseClient {
  return (client ??= createClient(cfg.url, cfg.key, { auth: { flowType: 'pkce' } }));
}

const within = <T>(ms: number, work: Promise<T>, late: T) =>
  Promise.race([work, new Promise<T>((done) => setTimeout(done, ms, late))]).catch(() => late);

async function ask(sb: SupabaseClient): Promise<Verdict> {
  const { data: stored, error: refresh } = await sb.auth.getSession();
  if (!stored.session) {
    // No live session: either the server refused it, or it could not be reached to renew it.
    return refresh && !(isAuthApiError(refresh) && refresh.status !== 429) ? 'offline' : 'denied';
  }
  const { data, error, status } = await sb.rpc('soy_dueno');
  if (status === 401 || status === 403) return 'denied';
  if (!error && data === true) return 'owner';
  if (!error && data === false) return 'denied';
  return 'offline';
}

/** Removes this device's session and owner memory. Never fails, with or without a connection. */
async function forget(sb: SupabaseClient): Promise<void> {
  await within(3000, sb.auth.signOut({ scope: 'local' }), undefined);
  write(window, AUTH_KEY, '');
  write(window, OWNER_KEY, '');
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
