// The small part of owner mode that every page may load: no Supabase import here.
import type { SupabaseClient } from '@supabase/supabase-js';

export const AUTH_KEY = 'sb-jkdtfvknsfnteyyvksts-auth-token';
export const RETURN_KEY = 'owner:return';

export function hasStoredSession(win: Window): boolean {
  try {
    return win.localStorage.getItem(AUTH_KEY) !== null;
  } catch {
    return false;
  }
}

/** A path on this site, or null. Browsers drop tabs and newlines and read `\` as `/`, so refuse them. */
export function safeReturnPath(raw: string | null): string | null {
  return raw && /^\/(?!\/)/.test(raw) && !/[\\\u0000-\u001f]/.test(raw) ? raw : null;
}

export type Verdict = 'owner' | 'denied' | 'offline';

let verdict: Verdict | undefined;
let client: SupabaseClient | undefined;
const owners: ((sb: SupabaseClient) => void)[] = [];
const listeners: ((v: Verdict) => void)[] = [];

/** Runs once the database has confirmed the owner, also if that already happened. */
export function onOwner(cb: (sb: SupabaseClient) => void): void {
  if (verdict === 'owner' && client) cb(client);
  else owners.push(cb);
}

export function onVerdict(cb: (v: Verdict) => void): void {
  listeners.push(cb);
  if (verdict) cb(verdict);
}

export function announce(v: Verdict, sb?: SupabaseClient): void {
  verdict = v;
  client = sb;
  listeners.forEach((cb) => cb(v));
  if (v === 'owner' && sb) owners.splice(0).forEach((cb) => cb(sb));
}
