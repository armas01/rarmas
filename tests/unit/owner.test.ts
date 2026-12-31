import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AuthApiError, AuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';
import cfg from '../../src/data/privado.json';
import { AUTH_KEY, RETURN_KEY, hasStoredSession, safeReturnPath } from '../../src/scripts/owner/session';

type Rpc = { data: unknown; error: unknown; status: number };
const rpcOk = (data: unknown): Rpc => ({ data, error: null, status: 200 });
const rpcFail = (status: number, code?: string): Rpc => ({
  data: null,
  error: { code, message: 'x' },
  status,
});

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
  localStorage.setItem('card:owner:2', '1');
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
    expect(localStorage.getItem('card:owner:2')).toBe('1');
    expect(signOut).not.toHaveBeenCalled();
  });

  it.each([
    ['the database answers false', { rpc: rpcOk(false) }],
    ['the token is rejected (401)', { rpc: rpcFail(401, 'PGRST301') }],
    ['the call is not permitted (403)', { rpc: rpcFail(403, '42501') }],
    ['the stored session is unusable', { session: null }],
  ])('denies, signs out and forgets the device when %s', async (_, opts) => {
    const { verifyOwner } = await load();
    signedIn();
    const { sb, signOut } = fakeSb(opts);
    expect(await verifyOwner(sb)).toBe('denied');
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(localStorage.getItem('card:owner:2')).toBeNull();
    expect(localStorage.getItem(AUTH_KEY)).toBeNull();
  });

  it.each([
    ['no signal at refresh', { session: null, sessionError: new AuthRetryableFetchError('offline', 0) }],
    ['a 503 at refresh', { session: null, sessionError: new AuthRetryableFetchError('down', 503) }],
    ['a rate limited refresh', { session: null, sessionError: new AuthApiError('slow', 429, 'x') }],
    ['no signal at the check', { rpc: rpcFail(0) }],
    ['a 500', { rpc: rpcFail(500) }],
    ['a missing function', { rpc: rpcFail(404, 'PGRST202') }],
    ['a 401 that is not from the database', { rpc: rpcFail(401) }],
    ['a 403 that is not from the database', { rpc: rpcFail(403) }],
    ['a nonsense answer', { rpc: rpcOk('<html>') }],
  ])('keeps the device on %s', async (_, opts) => {
    const { verifyOwner } = await load();
    signedIn();
    const { sb, signOut } = fakeSb(opts);
    expect(await verifyOwner(sb)).toBe('offline');
    expect(signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem('card:owner:2')).toBe('1');
    expect(localStorage.getItem(AUTH_KEY)).toBe('{}');
  });

  it('is not owner, and writes nothing, if the session was removed while the database answered', async () => {
    const { verifyOwner } = await load();
    signedIn();
    const rpc = new Promise<Rpc>((done) =>
      setTimeout(() => {
        localStorage.clear(); // signed out in another tab
        done(rpcOk(true));
      }),
    );
    expect(await verifyOwner(fakeSb({ rpc }).sb)).not.toBe('owner');
    expect(localStorage.getItem('card:owner:2')).toBeNull();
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
    expect(localStorage.getItem('card:owner:2')).toBe('1');
  });
});

describe('startOwnerMode', () => {
  const start = async (verdict: 'owner' | 'denied' | 'offline') => {
    vi.doMock('../../src/scripts/owner/client', () => ({
      getClient: () => ({ auth: { onAuthStateChange: () => {} } }),
      verifyOwner: async () => verdict,
      signIn: vi.fn(),
      signOut: vi.fn(),
      refreshFailed: () => false,
      refreshRefused: () => false,
    }));
    const { startOwnerMode } = await import('../../src/scripts/owner/mode');
    const { onVerdict } = await import('../../src/scripts/owner/session');
    const seen = vi.fn();
    onVerdict(seen);
    expect(await startOwnerMode(document, window)).toBe(verdict);
    expect(seen).toHaveBeenCalledWith(verdict);
  };
  const labels = () =>
    [...document.querySelectorAll('[data-account]')].map((b) => b.getAttribute('aria-label'));

  it('marks the page and shows the bar for the owner', async () => {
    signedIn();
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
    signedIn();
    await start('offline');
    expect(document.querySelector('[data-owner-bar]')).toBeNull();
    expect(localStorage.getItem('card:owner:2')).toBe('1');
    expect(labels()).toEqual(['Sign out', 'Sign out']);
  });
});

describe('a session auth-js drops in this tab', () => {
  type Listener = (event: string) => void;
  const open = async (refresh?: 'failed' | 'refused', verdict: 'owner' | 'offline' = 'owner') => {
    let emit: Listener = () => {};
    const sb = { auth: { onAuthStateChange: (cb: Listener) => void (emit = cb) } };
    vi.doMock('../../src/scripts/owner/client', () => ({
      getClient: () => sb,
      verifyOwner: async () => verdict,
      signIn: vi.fn(),
      signOut: vi.fn(async () => localStorage.removeItem(AUTH_KEY)),
      refreshFailed: () => refresh === 'failed',
      refreshRefused: () => refresh === 'refused',
    }));
    const win = {
      localStorage,
      sessionStorage,
      navigator: { onLine: true },
      location: { reload: vi.fn() },
      addEventListener: () => {},
    };
    signedIn();
    localStorage.setItem('card:lastEvent', 'BCG');
    localStorage.setItem('ai-designing:project', 'secret');
    const mode = await import('../../src/scripts/owner/mode');
    const { onVerdict } = await import('../../src/scripts/owner/session');
    const seen = vi.fn();
    onVerdict(seen);
    await mode.startOwnerMode(document, win as unknown as Window);
    return { emit: (e: string) => emit(e), win, mode, seen };
  };
  const shown = () => !!document.querySelector('[data-owner-bar]');
  const kept = () =>
    ['card:owner:2', 'card:lastEvent', 'ai-designing:project'].map((k) => localStorage.getItem(k));

  it('takes the owner state off without a reload and forgets the device', async () => {
    const { emit, win, seen } = await open('refused');
    localStorage.removeItem(AUTH_KEY);
    emit('SIGNED_OUT');
    expect(shown()).toBe(false);
    expect(document.documentElement.hasAttribute('data-is-owner')).toBe(false);
    expect(seen).toHaveBeenLastCalledWith('denied');
    expect(kept()).toEqual([null, null, null]);
    expect(win.location.reload).not.toHaveBeenCalled();
  });
  it('removes nothing after an offline or rate limited refresh', async () => {
    const { emit, seen } = await open('failed');
    emit('SIGNED_OUT');
    expect(shown()).toBe(true);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(kept()).toEqual(['1', 'BCG', 'secret']);
  });
  it('keeps the device memory when the sign-out was heard from another tab', async () => {
    // The tab that signed out forgets for itself; its failed refresh must not be taken for one.
    const { emit } = await open();
    emit('SIGNED_OUT');
    expect(shown()).toBe(false);
    expect(kept()).toEqual(['1', 'BCG', 'secret']);
  });
  it('ignores other auth events', async () => {
    const { emit } = await open('refused');
    for (const e of ['INITIAL_SESSION', 'TOKEN_REFRESHED', 'SIGNED_IN']) emit(e);
    expect(shown()).toBe(true);
  });
  it('also listens when the first check got no answer', async () => {
    const { emit } = await open('refused', 'offline');
    emit('SIGNED_OUT');
    expect(localStorage.getItem('card:owner:2')).toBeNull();
    expect([...document.querySelectorAll('[data-account]')].map((b) => b.getAttribute('aria-label'))).toEqual(
      ['Account', 'Account'],
    );
  });
  it('puts focus on the account button after signing out offline from the bar', async () => {
    const { win } = await open();
    win.navigator.onLine = false;
    document.querySelector<HTMLButtonElement>('[data-owner-bar] button')!.click();
    await vi.waitFor(() => expect(document.activeElement).toBe(document.querySelector('[data-account]')));
  });
  it('marks its English words as English and gives the buttons their language back', async () => {
    const [first, second] = document.querySelectorAll('[data-account]');
    second.setAttribute('lang', 'es-CL');
    const { emit } = await open();
    expect(document.querySelector('[data-owner-bar]')!.getAttribute('lang')).toBe('en');
    expect([first, second].map((b) => b.getAttribute('lang'))).toEqual(['en', 'en']);
    emit('SIGNED_OUT');
    expect([first, second].map((b) => b.getAttribute('lang'))).toEqual([null, 'es-CL']);
  });
  it('does not say Sign out while the Card is seen as a visitor', async () => {
    const html = document.documentElement;
    const label = () => document.querySelector('[data-account]')!.getAttribute('aria-label');
    await open();
    html.setAttribute('data-card-visitor', '');
    await vi.waitFor(() => expect(label()).toBe('Account'));
    html.removeAttribute('data-card-visitor');
    await vi.waitFor(() => expect(label()).toBe('Sign out'));
  });
});

// The real client, so the shapes are the ones auth-js actually produces.
describe('an expired session being refreshed', () => {
  const answer = (status: number, body: string) => async () =>
    new Response(body, { status, headers: { 'content-type': 'application/json' } });
  const run = async (fetcher: () => Promise<Response>) => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(fetcher));
    const expired = { access_token: 'a', refresh_token: 'r', expires_at: 1, user: { id: 'u' } };
    localStorage.setItem(AUTH_KEY, JSON.stringify(expired));
    localStorage.setItem('card:owner:2', '1');
    const { getClient, verifyOwner } = await import('../../src/scripts/owner/client');
    const verdict = verifyOwner(getClient());
    await vi.advanceTimersByTimeAsync(60_000);
    return verdict;
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is denied when the server rejects the token', async () => {
    const body = { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' };
    expect(await run(answer(400, JSON.stringify(body)))).toBe('denied');
    expect(localStorage.getItem('card:owner:2')).toBeNull();
  });

  it.each([
    ['rate limited', answer(429, '{"code":429,"error_code":"over_request_rate_limit"}')],
    ['a 500', answer(500, '{"code":500,"error_code":"unexpected_failure"}')],
    ['a 502 page', answer(502, '<html>bad gateway</html>')],
    ['a 599', answer(599, '{"code":599}')],
    ['a 409 while another refresh is under way', answer(409, '{"code":409,"error_code":"conflict"}')],
    ['a 403 page', answer(403, '<html>blocked</html>')],
    ['a portal page', answer(200, '<html>log in to the wifi</html>')],
    ['no signal', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('is offline and keeps card:owner on %s', async (_, fetcher) => {
    expect(await run(fetcher)).toBe('offline');
    expect(localStorage.getItem('card:owner:2')).toBe('1');
  });

  it('forgets an earlier failure once a later request succeeds with the session still there', async () => {
    await run(async () => {
      throw new TypeError('Failed to fetch');
    });
    const client = await import('../../src/scripts/owner/client');
    expect(client.refreshFailed()).toBe(true);
    // The signal is back, and a token that is still good.
    vi.stubGlobal('fetch', vi.fn(answer(200, '[]')));
    const good = { access_token: 'a', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: {} };
    localStorage.setItem(AUTH_KEY, JSON.stringify(good));
    const read = client
      .getClient()
      .from('sitio_proyectos')
      .select('id')
      .then((r) => r);
    await vi.advanceTimersByTimeAsync(60_000);
    expect((await read).error).toBeNull();
    expect(client.refreshFailed()).toBe(false);
  });
});

describe('a session that disappears under an open page', () => {
  const open = async () => {
    vi.doMock('../../src/scripts/owner/client', () => ({
      getClient: () => ({ auth: { onAuthStateChange: () => {} } }),
      verifyOwner: async () => 'owner',
      signIn: vi.fn(),
      signOut: vi.fn(async () => localStorage.removeItem(AUTH_KEY)),
    }));
    const events = new EventTarget();
    const win = {
      localStorage,
      sessionStorage,
      navigator: { onLine: true },
      location: { reload: vi.fn() },
      addEventListener: events.addEventListener.bind(events),
    };
    signedIn();
    const mode = await import('../../src/scripts/owner/mode');
    await mode.startOwnerMode(document, win as unknown as Window);
    const storage = (key: string) => events.dispatchEvent(Object.assign(new Event('storage'), { key }));
    const restore = (persisted: boolean) =>
      events.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
    return { win, mode, storage, restore };
  };
  const shown = () => !!document.querySelector('[data-owner-bar]');

  it('reloads when another tab signs out', async () => {
    const { win, storage } = await open();
    localStorage.removeItem(AUTH_KEY);
    storage(AUTH_KEY);
    expect(win.location.reload).toHaveBeenCalledTimes(1);
  });
  it('ignores a token refresh rewriting the session, and other keys', async () => {
    const { win, storage, restore } = await open();
    localStorage.setItem(AUTH_KEY, '{"refreshed":true}');
    storage(AUTH_KEY);
    restore(true);
    localStorage.removeItem(AUTH_KEY);
    storage('card:owner:2');
    expect(win.location.reload).not.toHaveBeenCalled();
    expect(shown()).toBe(true);
  });
  it('notices on a page restored by the Back button', async () => {
    const { win, restore } = await open();
    localStorage.removeItem(AUTH_KEY);
    restore(true);
    expect(win.location.reload).toHaveBeenCalledTimes(1);
  });
  it('takes the owner state off in place when offline', async () => {
    const { win, storage } = await open();
    win.navigator.onLine = false;
    localStorage.removeItem(AUTH_KEY);
    storage(AUTH_KEY);
    expect(win.location.reload).not.toHaveBeenCalled();
    expect(shown()).toBe(false);
    expect(document.documentElement.hasAttribute('data-is-owner')).toBe(false);
    expect(document.querySelector('[data-account]')?.getAttribute('aria-label')).toBe('Account');
  });
  it('signs out in place when offline, without a reload', async () => {
    const { win, mode } = await open();
    win.navigator.onLine = false;
    await mode.account(win as unknown as Window);
    expect(win.location.reload).not.toHaveBeenCalled();
    expect(shown()).toBe(false);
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
    vi.doMock('@supabase/supabase-js', async (orig) => ({
      ...(await orig<object>()),
      createClient: () => sb,
    }));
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
    localStorage.setItem('card:lastEvent', 'BCG');
    localStorage.setItem('ai-designing:project', 'secret');
    await out(window);
    expect(localStorage.getItem('card:lastEvent')).toBeNull();
    expect(localStorage.getItem('ai-designing:project')).toBeNull();
    expect(localStorage.getItem(AUTH_KEY)).toBeNull();
    expect(localStorage.getItem('card:owner:2')).toBeNull();
    expect(sessionStorage.getItem(RETURN_KEY)).toBeNull();
  });
});

describe('the agricultura panel', () => {
  it('forgets the device on a deliberate sign-out, also after a refresh that failed', async () => {
    const signOut = vi.fn(async () => ({ error: null }));
    const auth = {
      signOut,
      onAuthStateChange: vi.fn(),
      getSession: async () => ({ data: { session: null } }),
    };
    vi.doMock('../../src/scripts/owner/client', () => ({
      getClient: () => ({ auth }),
      verifyOwner: vi.fn(),
      refreshFailed: () => true,
      refreshRefused: () => false,
    }));
    document.body.innerHTML = '<div data-raiz></div><p data-estado></p><button data-entrar></button>';
    signedIn();
    localStorage.setItem('card:lastEvent', 'BCG');
    localStorage.setItem('ai-designing:project', 'secret');
    await import('../../src/scripts/agricultura');
    await auth.signOut();
    expect(signOut).toHaveBeenCalled();
    for (const key of ['card:owner:2', 'card:lastEvent', 'ai-designing:project'])
      expect(localStorage.getItem(key)).toBeNull();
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
  const message = () => document.querySelector('[data-account-msg]')!.textContent;

  it('clears a return path left by an abandoned sign-in, on load and on a restored page', async () => {
    const { bootOwner } = await load();
    sessionStorage.setItem(RETURN_KEY, '/es/');
    bootOwner(document, window);
    expect(sessionStorage.getItem(RETURN_KEY)).toBeNull();
    sessionStorage.setItem(RETURN_KEY, '/es/');
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    expect(sessionStorage.getItem(RETURN_KEY)).toBeNull();
  });
  it('clears the failure message after a few seconds and on the next click', async () => {
    const { bootOwner, mode } = await load();
    mode.account.mockRejectedValueOnce(new Error('offline'));
    bootOwner(document, window);
    vi.useFakeTimers();
    buttons()[0].click();
    await vi.waitFor(() => expect(message()).toBeTruthy());
    await vi.advanceTimersByTimeAsync(7000);
    expect(message()).toBe('');
    mode.account.mockRejectedValueOnce(new Error('offline'));
    buttons()[0].click();
    await vi.waitFor(() => expect(message()).toBeTruthy());
    buttons()[0].click();
    expect(message()).toBe('');
  });
  it('gives focus back to the button after a failed click', async () => {
    const { bootOwner, mode } = await load();
    mode.account.mockRejectedValue(new Error('offline'));
    bootOwner(document, window);
    const focus = vi.spyOn(buttons()[1], 'focus');
    buttons()[1].click();
    await vi.waitFor(() => expect(focus).toHaveBeenCalled());
    expect(buttons()[1].disabled).toBe(false);
  });
  it('does not blame Google when signing out fails', async () => {
    const { bootOwner, mode } = await load();
    mode.account.mockRejectedValue(new Error('offline'));
    localStorage.setItem(AUTH_KEY, '{}');
    bootOwner(document, window);
    // Click once the boot-time load is done: two mocked imports in flight at once can miss the mock.
    await vi.waitFor(() => expect(mode.startOwnerMode).toHaveBeenCalled());
    buttons()[0].click();
    await vi.waitFor(() => expect(mode.account).toHaveBeenCalled());
    await vi.waitFor(() => expect(buttons()[0].disabled).toBe(false));
    expect(message()).toBe('');
  });
  it('reports offline and stays usable when the login code cannot be loaded', async () => {
    vi.doMock('../../src/scripts/owner/mode', () => {
      throw new Error('chunk failed');
    });
    const { bootOwner } = await import('../../src/scripts/owner/boot');
    const { onVerdict } = await import('../../src/scripts/owner/session');
    const seen = vi.fn();
    onVerdict(seen);
    localStorage.setItem(AUTH_KEY, '{}');
    bootOwner(document, window);
    await vi.waitFor(() => expect(seen).toHaveBeenCalledWith('offline'));
    buttons()[0].click();
    await vi.waitFor(() => expect(buttons()[0].disabled).toBe(false));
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
