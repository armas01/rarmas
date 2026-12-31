import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AuthApiError, AuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';
import cfg from '../../src/data/privado.json';
import { AUTH_KEY, RETURN_KEY, hasStoredSession, safeReturnPath } from '../../src/scripts/owner/session';

type Rpc = { data: unknown; error: unknown; status: number };
const rpcOk = (data: unknown): Rpc => ({ data, error: null, status: 200 });
const rpcFail = (status: number): Rpc => ({ data: null, error: { message: 'x' }, status });

function fakeSb(opts: { session?: object | null; sessionError?: unknown; rpc?: Rpc | Promise<Rpc> }) {
  const signOut = vi.fn(async () => ({ error: null }));
  const rpc = vi.fn(async () => opts.rpc ?? rpcOk(true));
  const signInWithOAuth = vi.fn(async () => ({ error: null }));
  const getSession = vi.fn(async () => ({
    data: { session: opts.session === undefined ? { access_token: 't' } : opts.session },
    error: opts.sessionError ?? null,
  }));
  const sb = { rpc, auth: { getSession, signOut, signInWithOAuth } } as unknown as SupabaseClient;
  return { sb, rpc, signOut, signInWithOAuth };
}

const signedIn = () => {
  localStorage.setItem(AUTH_KEY, '{}');
  localStorage.setItem('card:owner', '1');
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.removeAttribute('data-is-owner');
  document.body.innerHTML =
    '<button data-account aria-label="Account"></button>' +
    '<button data-account aria-label="Account"><span>Account</span></button>' +
    '<p role="status" data-account-msg data-text="Couldn\'t open Google. Try again."></p>';
});
afterEach(() => {
  vi.useRealTimers();
  vi.doUnmock('../../src/scripts/owner/client');
  vi.doUnmock('../../src/scripts/owner/mode');
  vi.resetModules();
});

describe('session', () => {
  it('uses the storage key supabase derives from the project address', () => {
    expect(AUTH_KEY).toBe(`sb-${new URL(cfg.url).hostname.split('.')[0]}-auth-token`);
  });
  it('knows whether a session is stored', () => {
    expect(hasStoredSession(window)).toBe(false);
    localStorage.setItem(AUTH_KEY, '{}');
    expect(hasStoredSession(window)).toBe(true);
  });
  it('only returns to paths on this site', () => {
    expect(safeReturnPath('/es/#projects')).toBe('/es/#projects');
    expect(safeReturnPath('/')).toBe('/');
    for (const bad of [
      '//evil.cl',
      'https://evil.cl',
      '/\\evil.cl',
      '/\t/evil.cl',
      '/\n/evil.cl',
      'evil.cl',
      'javascript:alert(1)',
      '',
      null,
    ])
      expect(safeReturnPath(bad)).toBeNull();
  });
  it('tells subscribers the verdict, before or after it is announced', async () => {
    const s = await import('../../src/scripts/owner/session');
    const sb = {} as SupabaseClient;
    const before = vi.fn();
    const owner = vi.fn();
    s.onVerdict(before);
    s.onOwner(owner);
    s.announce('owner', sb);
    expect(before).toHaveBeenCalledWith('owner');
    expect(owner).toHaveBeenCalledWith(sb);
    const after = vi.fn();
    const lateOwner = vi.fn();
    s.onVerdict(after);
    s.onOwner(lateOwner);
    expect(after).toHaveBeenCalledWith('owner');
    expect(lateOwner).toHaveBeenCalledWith(sb);
  });
  it('never calls owner subscribers for anyone else', async () => {
    const s = await import('../../src/scripts/owner/session');
    const owner = vi.fn();
    s.onOwner(owner);
    s.announce('denied', {} as SupabaseClient);
    s.announce('offline');
    expect(owner).not.toHaveBeenCalled();
  });
});

describe('verifyOwner', () => {
  const load = () => import('../../src/scripts/owner/client');

  it('is owner only when the database says so', async () => {
    const { verifyOwner } = await load();
    signedIn();
    const { sb, rpc, signOut } = fakeSb({ rpc: rpcOk(true) });
    expect(await verifyOwner(sb)).toBe('owner');
    expect(rpc).toHaveBeenCalledWith('soy_dueno');
    expect(localStorage.getItem('card:owner')).toBe('1');
    expect(signOut).not.toHaveBeenCalled();
  });

  it.each([
    ['the database answers false', { rpc: rpcOk(false) }],
    ['the token is rejected (401)', { rpc: rpcFail(401) }],
    ['the call is not permitted (403)', { rpc: rpcFail(403) }],
    ['the session was removed', { session: null }],
    [
      'the refresh was rejected',
      { session: null, sessionError: new AuthApiError('bad token', 400, 'refresh_token_not_found') },
    ],
  ])('denies, signs out and forgets the device when %s', async (_, opts) => {
    const { verifyOwner } = await load();
    signedIn();
    const { sb, signOut } = fakeSb(opts);
    expect(await verifyOwner(sb)).toBe('denied');
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(localStorage.getItem('card:owner')).toBeNull();
    expect(localStorage.getItem(AUTH_KEY)).toBeNull();
  });

  it.each([
    ['no signal at refresh', { session: null, sessionError: new AuthRetryableFetchError('offline', 0) }],
    ['a 503 at refresh', { session: null, sessionError: new AuthRetryableFetchError('down', 503) }],
    ['a rate limited refresh', { session: null, sessionError: new AuthApiError('slow', 429, 'x') }],
    ['no signal at the check', { rpc: rpcFail(0) }],
    ['a 500', { rpc: rpcFail(500) }],
    ['a missing function', { rpc: rpcFail(404) }],
    ['a nonsense answer', { rpc: rpcOk('<html>') }],
  ])('keeps the device on %s', async (_, opts) => {
    const { verifyOwner } = await load();
    signedIn();
    const { sb, signOut } = fakeSb(opts);
    expect(await verifyOwner(sb)).toBe('offline');
    expect(signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem('card:owner')).toBe('1');
    expect(localStorage.getItem(AUTH_KEY)).toBe('{}');
  });

  it('does not check ownership without a live session', async () => {
    const { verifyOwner } = await load();
    const { sb, rpc } = fakeSb({ session: null, sessionError: new AuthRetryableFetchError('x', 0) });
    await verifyOwner(sb);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('gives up after a timeout and keeps the device', async () => {
    const { verifyOwner } = await load();
    vi.useFakeTimers();
    signedIn();
    const { sb, signOut } = fakeSb({ rpc: new Promise<Rpc>(() => {}) });
    const result = verifyOwner(sb);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toBe('offline');
    expect(signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem('card:owner')).toBe('1');
  });
});

describe('startOwnerMode', () => {
  const start = async (verdict: 'owner' | 'denied' | 'offline') => {
    vi.doMock('../../src/scripts/owner/client', () => ({
      getClient: () => ({}),
      verifyOwner: async () => verdict,
      signIn: vi.fn(),
      signOut: vi.fn(),
    }));
    const { startOwnerMode } = await import('../../src/scripts/owner/mode');
    const { onVerdict } = await import('../../src/scripts/owner/session');
    const seen = vi.fn();
    onVerdict(seen);
    expect(await startOwnerMode(document, window)).toBe(verdict);
    expect(seen).toHaveBeenCalledWith(verdict);
  };
  const labels = () => [...document.querySelectorAll('[data-account]')].map((b) => b.getAttribute('aria-label'));

  it('marks the page and shows the bar for the owner', async () => {
    await start('owner');
    expect(document.documentElement.hasAttribute('data-is-owner')).toBe(true);
    expect(document.documentElement.hasAttribute('data-owner')).toBe(false);
    const links = [...document.querySelectorAll('[data-owner-bar] a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['AI Designing', '/ai-designing/'],
      ['Card stats', '/card/#stats'],
      ['agricultura', '/agricultura/'],
    ]);
    expect(document.querySelector('[data-owner-bar] button')?.textContent).toBe('Sign out');
    expect(labels()).toEqual(['Sign out', 'Sign out']);
    expect(document.querySelector('[data-account] span')?.textContent).toBe('Sign out');
  });
  it('shows nothing and restores the button when denied', async () => {
    sessionStorage.setItem(RETURN_KEY, '/es/');
    await start('denied');
    expect(document.documentElement.hasAttribute('data-is-owner')).toBe(false);
    expect(document.querySelector('[data-owner-bar]')).toBeNull();
    expect(labels()).toEqual(['Account', 'Account']);
    expect(sessionStorage.getItem(RETURN_KEY)).toBeNull();
  });
  it('stays signed in but shows nothing when offline', async () => {
    localStorage.setItem('card:owner', '1');
    await start('offline');
    expect(document.querySelector('[data-owner-bar]')).toBeNull();
    expect(localStorage.getItem('card:owner')).toBe('1');
    expect(labels()).toEqual(['Sign out', 'Sign out']);
  });
});

describe('sign in and out', () => {
  const win = (hash = '#projects') =>
    ({
      location: { origin: 'https://rarmas.cl', pathname: '/es/', hash },
      navigator: { onLine: true },
      sessionStorage,
      localStorage,
      addEventListener: () => {},
    }) as unknown as Window;
  const load = async (sb: SupabaseClient) => {
    vi.doMock('@supabase/supabase-js', async (orig) => ({ ...(await orig<object>()), createClient: () => sb }));
    return import('../../src/scripts/owner/client');
  };
  afterEach(() => vi.doUnmock('@supabase/supabase-js'));

  it('remembers where it started and comes back through the door', async () => {
    const { sb, signInWithOAuth } = fakeSb({});
    const { signIn } = await load(sb);
    await signIn(win());
    expect(sessionStorage.getItem(RETURN_KEY)).toBe('/es/#projects');
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: 'https://rarmas.cl/agricultura/', queryParams: { prompt: 'select_account' } },
    });
  });
  it('fails without a connection instead of leaving a return path behind', async () => {
    const { sb, signInWithOAuth } = fakeSb({});
    const { signIn } = await load(sb);
    const w = win();
    Object.assign(w.navigator, { onLine: false });
    await expect(signIn(w)).rejects.toThrow();
    expect(signInWithOAuth).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(RETURN_KEY)).toBeNull();
  });
  it('sign out clears the session, the device flag and the return path, even if the server fails', async () => {
    const { sb, signOut } = fakeSb({});
    signOut.mockRejectedValue(new Error('offline'));
    const { signOut: out } = await load(sb);
    signedIn();
    sessionStorage.setItem(RETURN_KEY, '/es/');
    await out(window);
    expect(localStorage.getItem(AUTH_KEY)).toBeNull();
    expect(localStorage.getItem('card:owner')).toBeNull();
    expect(sessionStorage.getItem(RETURN_KEY)).toBeNull();
  });
});

describe('bootOwner', () => {
  const load = async () => {
    const mode = { account: vi.fn(async () => {}), startOwnerMode: vi.fn(async () => 'owner') };
    const factory = vi.fn(() => mode);
    vi.doMock('../../src/scripts/owner/mode', factory);
    const { bootOwner } = await import('../../src/scripts/owner/boot');
    return { bootOwner, mode, factory };
  };
  const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('[data-account]')];

  it('loads nothing for a visitor who never signed in', async () => {
    const { bootOwner, factory } = await load();
    bootOwner(document, window);
    await new Promise((r) => setTimeout(r, 20));
    expect(factory).not.toHaveBeenCalled();
  });
  it('checks a stored session', async () => {
    const { bootOwner, mode } = await load();
    localStorage.setItem(AUTH_KEY, '{}');
    bootOwner(document, window);
    await vi.waitFor(() => expect(mode.startOwnerMode).toHaveBeenCalled());
  });
  it('disables both buttons on the first click, so a double click starts once', async () => {
    const { bootOwner, mode } = await load();
    bootOwner(document, window);
    buttons()[0].click();
    expect(buttons().map((b) => b.disabled)).toEqual([true, true]);
    buttons()[0].click();
    buttons()[1].click();
    await vi.waitFor(() => expect(mode.account).toHaveBeenCalled());
    expect(mode.account).toHaveBeenCalledTimes(1);
  });
  it('re-enables the buttons and says so when Google cannot be opened', async () => {
    const { bootOwner, mode } = await load();
    mode.account.mockRejectedValue(new Error('offline'));
    bootOwner(document, window);
    buttons()[1].click();
    const msg = document.querySelector('[data-account-msg]')!;
    await vi.waitFor(() => expect(msg.textContent).toBe("Couldn't open Google. Try again."));
    expect(buttons().map((b) => b.disabled)).toEqual([false, false]);
  });
});
