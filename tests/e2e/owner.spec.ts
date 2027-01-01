import { test, expect, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { AUTH_KEY } from '../../src/scripts/owner/session';
import { asOwner, fakeSession, mockSupabase, reply, seedSession, signOut } from './helpers/owner';
import cfg from '../../src/data/privado.json' with { type: 'json' };

const bar = (page: Page) => page.locator('[data-owner-bar]');
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);
const account = (page: Page) => page.locator('[data-account]:visible');

for (const path of ['/', '/card/']) {
  test(`a visitor never requests the login code on ${path}`, async ({ page }) => {
    const scripts = new Set<string>();
    const database: string[] = [];
    page.on('request', (r) => r.url().startsWith(cfg.url) && database.push(r.url()));
    page.on('request', (r) => r.url().endsWith('.js') && scripts.add(r.url()));
    // Read apart from the page: the click below leaves it, which can cut off a body being read.
    const read = async () =>
      (await Promise.all([...scripts].map(async (u) => (await page.request.get(u)).text()))).join('\n');
    await mockSupabase(page);
    await page.goto(path, { waitUntil: 'networkidle' });
    expect(scripts.size).toBeGreaterThan(0);
    expect(await read()).not.toMatch(/soy_dueno|signInWithOAuth/);
    expect(database).toEqual([]);

    // Positive control: a click does load it, the pattern finds it, and it heads for Google.
    const authorize = page.waitForRequest((r) => r.url().includes('/auth/v1/authorize'));
    await account(page).click();
    expect((await authorize).url()).toContain('provider=google');
    const loaded = await read();
    expect(loaded).toContain('soy_dueno');
    expect(loaded).toContain('signInWithOAuth');
  });
}

test('the owner sees the bar', async ({ page }) => {
  await asOwner(page);
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  await expect(bar(page).getByRole('link', { name: 'AI Designing' })).toHaveAttribute(
    'href',
    '/ai-designing/',
  );
  await expect(bar(page).getByRole('link', { name: 'Visitors' })).toHaveAttribute('href', '/visitors/');
  await expect(bar(page).getByRole('link', { name: 'Agricultura' })).toHaveAttribute('href', '/agricultura/');
  await expect(bar(page).getByRole('button')).toHaveText('CV');
  await expect(page.locator('html')).toHaveAttribute('data-is-owner', '');
  await expect(account(page)).toHaveAccessibleName('Sign out');
  expect(await stored(page, 'card:owner:2')).toBe('1');
});

test('a forged session gets nothing', async ({ page }) => {
  await asOwner(page, { verdict: false });
  await page.goto('/');
  await expect.poll(() => stored(page, AUTH_KEY)).toBeNull();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-is-owner', '');
  expect(await stored(page, 'card:owner:2')).toBeNull();
});

test('returns to the page where sign-in started', async ({ page, baseURL }) => {
  await mockSupabase(page);
  await page.route(`${cfg.url}/auth/v1/authorize**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<script>location.replace(${JSON.stringify(`${baseURL}/agricultura/?code=e2e`)})</script>`,
    }),
  );
  await page.route(`${cfg.url}/auth/v1/token**`, (route) => reply(route, fakeSession()));
  await page.goto('/es/#projects');
  // The bar tucks itself away on a scrolled page, so press the button where it is.
  await account(page).dispatchEvent('click');
  await page.waitForURL('**/es/#projects');
  await expect(bar(page)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('owner:return'))).toBeNull();
  // Already remembered on arrival, so the Card's tools are there on the first visit back.
  expect(await stored(page, 'card:owner:2')).toBe('1');
});

test('a denied sign-in is told so on the door and cannot redirect later', async ({ page }) => {
  await asOwner(page, { verdict: false });
  await page.addInitScript(() => {
    if (location.pathname === '/agricultura/') sessionStorage.setItem('owner:return', '/es/');
  });
  await page.goto('/agricultura/');
  await expect(page.locator('[data-estado]')).toHaveText('Esa cuenta no tiene acceso.');
  await expect(page).toHaveURL(/\/agricultura\/$/);
  expect(await page.evaluate(() => sessionStorage.getItem('owner:return'))).toBeNull();
});

for (const [fault, verdict] of [
  ['a 500', 500],
  ['a timeout', 'hang'],
] as const) {
  test(`${fault} keeps card:owner`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('card:owner:2', '1'));
    await seedSession(page);
    await mockSupabase(page, typeof verdict === 'number' ? verdict : true);
    if (verdict === 'hang') await page.route(`${cfg.url}/rest/v1/rpc/soy_dueno`, () => {});
    const asked = page.waitForRequest((r) => r.url().endsWith('/rest/v1/rpc/soy_dueno'));
    await page.goto('/card/');
    await asked;
    // The button says so once the check has started; the hung one gives up after 8 s.
    await expect(account(page)).toHaveAccessibleName('Sign out');
    await page.waitForTimeout(verdict === 'hang' ? 9_000 : 1_000);
    await expect(bar(page)).toHaveCount(0);
    expect(await stored(page, 'card:owner:2')).toBe('1');
    expect(await stored(page, AUTH_KEY)).not.toBeNull();
  });
}

test('Sign out clears the session and card:owner', async ({ page }) => {
  await asOwner(page);
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  const reloaded = page.waitForEvent('load');
  await account(page).click();
  await reloaded;
  await expect(bar(page)).toHaveCount(0);
  expect(await stored(page, AUTH_KEY)).toBeNull();
  expect(await stored(page, 'card:owner:2')).toBeNull();
});

test.describe('the CV', () => {
  const PDF = { name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') };
  const note = (page: Page) => page.locator('[data-owner-note]');
  /** Private storage as it answers: nothing until something is uploaded. */
  async function storage(page: Page, state: { file: boolean; sent: string[] }) {
    const answer = (route: Route) => {
      const r = route.request();
      const path = new URL(r.url()).pathname;
      if (r.method() === 'OPTIONS')
        return route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': r.headers()['access-control-request-headers'] ?? '*',
            'access-control-allow-methods': '*',
          },
        });
      if (r.method() === 'GET') return route.fulfill({ contentType: 'text/html', body: '<h1>The CV</h1>' });
      if (path.includes('/object/sign/'))
        return state.file
          ? reply(route, { signedURL: '/object/sign/sitio-privado/cv.pdf?token=e2e' })
          : reply(route, { statusCode: '404', error: 'not_found', message: 'Object not found' }, 400);
      state.sent.push(path);
      state.file = true;
      return reply(route, { Key: 'sitio-privado/cv.pdf', Id: '1' });
    };
    // The page's own rule wins over the one that blocks the rest; the new tab needs the context's.
    await page.route(`${cfg.url}/storage/v1/**`, answer);
    await page.context().route(`${cfg.url}/storage/v1/**`, answer);
  }

  for (const width of [1280, 360])
    test(`asks for the PDF once, then opens it in a new tab, ${width} px`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 800 });
      const state = { file: false, sent: [] as string[] };
      await asOwner(page);
      await storage(page, state);
      await page.goto('/es/');
      const cv = bar(page).getByRole('button', { name: 'CV' });
      await cv.click();
      await expect(note(page).getByRole('status')).toContainText('isn’t here yet');
      await expect.poll(() => context.pages().length).toBe(1);

      const input = note(page).locator('input[type=file]');
      await input.setInputFiles({ ...PDF, name: 'x.png', mimeType: 'image/png' });
      await expect(note(page).getByRole('status')).toContainText('PDF under 5 MB');
      await input.setInputFiles(PDF);
      await expect(note(page).getByRole('status')).toContainText('Saved');
      expect(state.sent).toEqual(['/storage/v1/object/sitio-privado/cv.pdf']);

      const opened = context.waitForEvent('page');
      await cv.click();
      await expect((await opened).getByRole('heading', { name: 'The CV' })).toBeVisible();
      await expect(note(page).getByRole('button', { name: 'Replace it' })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).include('[data-owner-note]').analyze();
      expect(violations.map((v) => v.id)).toEqual([]);
      await note(page).getByRole('button', { name: 'Close' }).click();
      await expect(note(page)).toBeHidden();
    });

  test('without an answer it says so and leaves no empty tab', async ({ page, context }) => {
    await asOwner(page);
    await page.goto('/');
    await bar(page).getByRole('button', { name: 'CV' }).click();
    await expect(note(page).getByRole('status')).toContainText('Couldn’t open your CV');
    await expect.poll(() => context.pages().length).toBe(1);
  });
});

test('says so when Google cannot be opened', async ({ page, context }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await context.setOffline(true);
  await account(page).click();
  await expect(
    page.getByRole('status').filter({ hasText: "Couldn't open Google. Try again." }),
  ).toBeVisible();
  await expect(account(page)).toBeEnabled();
});

test('with the bar shown the page is accessible and no footer link is covered', async ({ page }) => {
  await asOwner(page);
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const links = page.locator('footer.footer a');
  for (const link of await links.all()) {
    await link.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        link.evaluate((a) => {
          const r = a.getBoundingClientRect();
          return a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }),
      )
      .toBe(true);
  }
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id),
  ).toEqual([]);
});

test('keyboard focus is never left under the bar', async ({ page }) => {
  await asOwner(page);
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  const reserved = await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom);
  expect(parseFloat(reserved)).toBeGreaterThanOrEqual((await bar(page).boundingBox())!.height - 1);
});

test('with large text at 320 px every item in the bar stays reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await asOwner(page);
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  for (const item of await bar(page).locator('a, button').all()) {
    await item.scrollIntoViewIfNeeded();
    const box = (await item.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(321);
    // The label is inside its own button, not squeezed over its neighbours.
    expect(await item.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  }
});

test('signing out in another tab takes the bar off this one, a token refresh does not', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  for (const p of [page, other]) {
    await asOwner(p);
    await p.goto('/');
    await expect(bar(p)).toBeVisible();
  }
  await other.evaluate(() => Object.assign(window, { same: true }));
  await page.evaluate((key) => localStorage.setItem(key, localStorage.getItem(key) + ' '), AUTH_KEY);
  await other.waitForTimeout(500);
  expect(await other.evaluate(() => 'same' in window)).toBe(true);
  await signOut(page);
  await expect(bar(other)).toHaveCount(0);
  await expect(account(other)).not.toHaveAccessibleName('Sign out');
});

test('a page restored after the session went away drops the bar', async ({ page, context }) => {
  await asOwner(page);
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  await context.setOffline(true);
  await page.evaluate((key) => {
    localStorage.removeItem(key);
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  }, AUTH_KEY);
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-is-owner', '');
});

test('if the login code fails to load, the device is kept and only sign-in blames Google', async ({
  page,
}) => {
  await page.route('**/_astro/mode.*.js', (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem('card:owner:2', '1'));
  await seedSession(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  await account(page).click();
  await expect(account(page)).toBeEnabled();
  await expect(account(page)).toBeFocused();
  await expect(page.locator('[data-account-msg]')).toBeEmpty();
  expect(await stored(page, 'card:owner:2')).toBe('1');
  await page.evaluate((key) => localStorage.removeItem(key), AUTH_KEY);
  await account(page).click();
  await expect(page.locator('[data-account-msg]')).toHaveText("Couldn't open Google. Try again.");
});

for (const path of ['/', '/card/']) {
  test(`at 320 px the bar fits and covers nothing at the end of ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await asOwner(page);
    await page.goto(path);
    await expect(bar(page)).toBeVisible();
    for (const item of await bar(page).locator('a, button').all()) {
      const box = (await item.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const last = path === '/' ? page.locator('footer.footer') : page.locator('.card-page');
    await expect
      .poll(async () => {
        const [a, b] = [await last.boundingBox(), await bar(page).boundingBox()];
        return a!.y + a!.height - b!.y;
      })
      .toBeLessThanOrEqual(1);
  });
}

// auth-js looks at the stored session again whenever the tab comes back to the front.
for (const [outcome, status, code] of [
  ['refused', 400, 'refresh_token_not_found'],
  ['rate limited', 429, 'over_request_rate_limit'],
] as const)
  test(`a session that ends mid-use after a ${outcome} refresh`, async ({ page }) => {
    await asOwner(page);
    await page.goto('/');
    await expect(bar(page)).toBeVisible();
    await page.evaluate(() => Object.assign(window, { same: true }));
    await page.route(`${cfg.url}/auth/v1/token**`, (route) =>
      reply(route, { code: status, error_code: code, msg: 'x' }, status),
    );
    const refreshed = page.waitForResponse((r) => r.url().includes('/auth/v1/token'));
    await page.evaluate((key) => {
      const session = JSON.parse(localStorage.getItem(key)!);
      localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 1 }));
      window.dispatchEvent(new Event('visibilitychange'));
    }, AUTH_KEY);
    await refreshed;
    await expect.poll(() => stored(page, AUTH_KEY)).toBeNull();
    if (status === 400) {
      await expect(bar(page)).toHaveCount(0);
      await expect(page.locator('html')).not.toHaveAttribute('data-is-owner', '');
      await expect(account(page)).not.toHaveAccessibleName('Sign out');
      expect(await stored(page, 'card:owner:2')).toBeNull();
    } else {
      await page.waitForTimeout(500);
      await expect(bar(page)).toBeVisible();
      expect(await stored(page, 'card:owner:2')).toBe('1');
    }
    expect(await page.evaluate(() => 'same' in window)).toBe(true);
  });

test('signing out offline takes the bar and its note away and keeps the focus', async ({ page, context }) => {
  await asOwner(page);
  await page.goto('/es/');
  await expect(bar(page)).toHaveAttribute('lang', 'en');
  await bar(page).getByRole('button', { name: 'CV' }).click();
  await expect(page.locator('[data-owner-note]')).toBeVisible();
  await context.setOffline(true);
  await account(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator('[data-owner-note]')).toHaveCount(0);
  await expect(page.locator('.account-bar')).toBeFocused();
  await expect(page.locator('.account-bar')).not.toHaveAttribute('lang', 'en');
});
