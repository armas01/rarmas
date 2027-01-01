import type { Page, Route } from '@playwright/test';
import cfg from '../../../src/data/privado.json' with { type: 'json' };
import { AUTH_KEY } from '../../../src/scripts/owner/session';

const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

export const fakeSession = () => ({
  access_token: 'e2e-access-token',
  refresh_token: 'e2e-refresh-token',
  token_type: 'bearer',
  expires_in: 3600,
  // Far enough for the tests that set the clock some days ahead.
  expires_at: Math.floor(Date.now() / 1000) + 30 * 86400,
  user: { id: '00000000-0000-0000-0000-000000000000', aud: 'authenticated', email: 'owner@example.test' },
});

export const reply = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });

/** Nothing in a test reaches the real database: unknown calls are aborted. */
export async function mockSupabase(page: Page, verdict: boolean | number = true): Promise<void> {
  await page.route(`${cfg.url}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/rest/v1/rpc/soy_dueno') {
      return typeof verdict === 'number'
        ? reply(route, { message: 'fault' }, verdict)
        : reply(route, verdict);
    }
    if (pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers });
    return route.abort();
  });
}

/** Stores a session once per tab, so a sign-out or a denial stays signed out. */
export async function seedSession(page: Page): Promise<void> {
  await page.addInitScript(
    ([key, session]) => {
      if (sessionStorage.getItem('e2e:seeded')) return;
      sessionStorage.setItem('e2e:seeded', '1');
      localStorage.setItem(key, session);
    },
    [AUTH_KEY, JSON.stringify(fakeSession())],
  );
}

export async function asOwner(page: Page, opts: { verdict?: boolean } = {}): Promise<void> {
  await seedSession(page);
  await mockSupabase(page, opts.verdict ?? true);
}

/** Signs out with the account button, wherever the navbar has tucked itself. */
export const signOut = (page: Page) => page.locator('[data-account]:visible').first().dispatchEvent('click');
