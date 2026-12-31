import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { spawn } from 'node:child_process';
import { asOwner, mockSupabase, reply } from './helpers/owner';
import cfg from '../../src/data/privado.json' with { type: 'json' };
import { AUTH_KEY } from '../../src/scripts/owner/session';

const STATS = {
  totals: { view: 12, save: 5, copy: 2, whatsapp: 1 },
  bySource: { qr: 7, link: 4, direct: 1 },
  byEvent: [{ event: '<b>BCG</b>', views: 9, saves: 4, shares: 3, last: '2026-10-01' }],
  byDay: [{ day: '2026-10-01', views: 12, saves: 5 }],
};

/** Answers card_stats and records what was asked. Register after asOwner: later routes win. */
async function mockStats(page: Page, status = 200) {
  const asked: unknown[] = [];
  await page.route(`${cfg.url}/rest/v1/rpc/card_stats`, (route) => {
    if (route.request().method() === 'OPTIONS') return reply(route, {});
    asked.push(route.request().postDataJSON());
    return reply(route, status === 200 ? STATS : { message: 'fault' }, status);
  });
  return asked;
}

const flagDevice = (page: Page) => page.addInitScript(() => localStorage.setItem('card:owner', '1'));
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);

async function expectTools(page: Page, on: boolean) {
  for (const sel of ['[data-share-open]', '[data-flip-toggle]', '.owner-chip', '#stats'])
    await expect(page.locator(sel)).toBeVisible({ visible: on });
}

test('the card reveals its content and tilts toward the pointer', async ({ page }) => {
  await page.goto('/card/');
  await expect(page.locator('html')).toHaveClass(/motion-ready/);
  await expect(page.locator('html')).not.toHaveClass(/lenis/);
  for (const el of await page.locator('[data-motion~="reveal-up"]').all())
    await expect(el).toHaveAttribute('data-motion-state', 'done');
  const box = (await page.locator('.stage').boundingBox())!;
  await page.mouse.move(box.x + 8, box.y + 8);
  await page.mouse.move(box.x + 12, box.y + 12);
  await expect
    .poll(() => page.locator('.tilt').evaluate((el) => getComputedStyle(el).transform))
    .toContain('matrix3d');
});

test('the card stays visible if its scripts fail to load', async ({ page }) => {
  await page.route(/\/_astro\/.*\.js$/, (r) => r.abort());
  await page.goto('/card/');
  await expect(page.locator('html')).not.toHaveClass(/js-motion/, { timeout: 5000 });
  await expect(page.locator('.links')).toHaveCSS('opacity', '1');
});

test.describe('card view', () => {
  test('visitors get the card, Save contact and links, but no sharing tools', async ({ page }) => {
    await page.goto('/card/?met=BCG%20<b>Finals</b>');
    await expect(page.locator('[data-greeting]')).toHaveText('Great meeting you at BCG bFinalsb');
    await expect(page.locator('header nav[aria-label="View"] a[aria-current="page"]')).toHaveAttribute(
      'aria-label',
      'Card',
    );
    await expect(page.locator('[data-share-open]')).toBeHidden();
    await expect(page.locator('[data-flip-toggle]')).toBeHidden();
    await expect(page.locator('.owner-chip')).toBeHidden();
    await page.locator('[data-flip]').click();
    await expect(page.locator('[data-flip]')).not.toHaveAttribute('data-flipped', '');
    const save = page.locator('a[href="/rodo-armas.vcf"]');
    await expect(save).toBeVisible();
    await expect(save).toHaveAttribute('download', /\.vcf$/);
    const res = await page.request.get('/rodo-armas.vcf');
    expect(res.ok()).toBe(true);
    expect(await res.text()).toContain('FN:Rodo Armas');
  });

  for (const flag of ['?me', '?admin=x', '?admin'])
    test(`${flag} unlocks nothing and leaves the URL, keeping met`, async ({ page }) => {
      await page.goto(`/card/${flag}&met=BCG&src=link`);
      await expect(page).toHaveURL(/\/card\/\?met=BCG$/);
      await expect(page.locator('[data-greeting]')).toHaveText('Great meeting you at BCG');
      await expectTools(page, false);
      expect(await stored(page, 'card:owner')).toBeNull();
      expect(await stored(page, 'card:adminKey')).toBeNull();
    });

  test('an old admin key is deleted from storage', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('card:adminKey', 'old-secret'));
    await page.goto('/card/');
    await expect.poll(() => stored(page, 'card:adminKey')).toBeNull();
    await expectTools(page, false);
  });

  test('has two "more" links: Professional and CV', async ({ page }) => {
    await page.goto('/card/');
    const links = page.locator('nav.more a');
    await expect(links).toHaveCount(2);
    await expect(links.nth(0)).toHaveAttribute('href', '/');
    await expect(links.nth(1)).toHaveAttribute('href', /\.pdf$/);
  });

  test('a signed-in owner sees sharing, QR, stats and QR downloads', async ({ page }) => {
    let tracked = 0;
    await page.route('**/rest/v1/card_events', (r) => {
      tracked++;
      return r.fulfill({ status: 201, body: '' });
    });
    await asOwner(page);
    const asked = await mockStats(page);
    await page.goto('/card/');
    await expectTools(page, true);
    const panel = page.locator('#stats');
    await expect(panel.locator('.tile b').first()).toHaveText('12');
    await expect(panel.locator('.events td').first()).toHaveText('<b>BCG</b>'); // rendered as text, not HTML
    await panel.getByRole('button', { name: '7d' }).click();
    await expect.poll(() => asked).toEqual([{ days: 30 }, { days: 7 }]);
    await page.locator('[data-share-open]').click();
    await page.getByLabel('Where did you meet? (optional)').fill('BCG Finals');
    const dl = page.waitForEvent('download');
    await page.locator('[data-qr-dl="svg"]').click();
    expect((await dl).suggestedFilename()).toBe('rarmas-card-qr-bcg-finals.svg');
    expect(tracked).toBe(0); // localhost never sends stats
  });

  test('the owner bar link lands on the stats panel', async ({ page }) => {
    await asOwner(page);
    await mockStats(page);
    await page.goto('/card/#stats');
    await expect(page.locator('#stats .tile').first()).toBeVisible();
    await expect(page.locator('#stats')).toBeInViewport();
  });

  test('a failing stats call says so', async ({ page }) => {
    await asOwner(page);
    await mockStats(page, 500);
    await page.goto('/card/');
    await expect(page.locator('#stats .admin-msg')).toHaveText("Couldn't load stats right now.");
  });

  test('an unreachable database keeps the tools and says stats need a connection', async ({ page }) => {
    await asOwner(page);
    await flagDevice(page);
    await page.unrouteAll();
    await mockSupabase(page, 503);
    await page.goto('/card/');
    await expect(page.locator('#stats .admin-msg')).toHaveText("You're offline. Stats need a connection.");
    await expectTools(page, true);
  });

  test('a flagged device without a session gets the tools and is asked to sign in', async ({ page }) => {
    await flagDevice(page);
    await mockSupabase(page);
    await page.goto('/card/');
    await expectTools(page, true);
    await expect(page.locator('#stats .admin-msg')).toHaveText('Sign in to see your stats.');
  });

  test('a session the database rejects closes the tools', async ({ page }) => {
    await asOwner(page, { verdict: false });
    await flagDevice(page);
    await page.goto('/card/');
    await expect.poll(() => stored(page, AUTH_KEY)).toBeNull();
    await expectTools(page, false);
  });

  test('"See it as a visitor" hides tools and bar until the next visit, without signing out', async ({
    page,
  }) => {
    await asOwner(page);
    await mockStats(page);
    await page.goto('/card/');
    const bar = page.locator('[data-owner-bar]');
    await expect(bar).toBeVisible();
    await page.locator('[data-flip-toggle]').click();
    await page.locator('[data-owner-exit]').click();
    await expectTools(page, false);
    await expect(bar).toBeHidden();
    await expect(page.locator('body')).toHaveCSS('padding-bottom', '0px');
    const flip = page.locator('[data-flip]');
    await expect(flip).not.toHaveAttribute('data-flipped', '');
    await flip.click();
    await expect(flip).not.toHaveAttribute('data-flipped', '');
    expect(await stored(page, 'card:owner')).toBe('1');
    expect(await stored(page, AUTH_KEY)).not.toBeNull();
    await page.reload();
    await expectTools(page, true);
    await expect(bar).toBeVisible();
  });

  test('a late verdict does not bring back what "See it as a visitor" hid', async ({ page }) => {
    await asOwner(page);
    await flagDevice(page);
    await mockStats(page);
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route(`${cfg.url}/rest/v1/rpc/soy_dueno`, async (route) => {
      await held;
      await reply(route, true);
    });
    await page.goto('/card/');
    await page.locator('[data-owner-exit]').click();
    release();
    await expect(page.locator('[data-owner-bar]')).toBeAttached();
    await expect(page.locator('[data-owner-bar]')).toBeHidden();
    await expectTools(page, false);
  });

  test('owner share sheet: event greeting preview, no visible URL, copy, WhatsApp, event QR', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await asOwner(page);
    await page.goto('/card/');
    await page.locator('[data-share-open]').click();
    const sheet = page.locator('[data-share-sheet]');
    await expect(sheet).toBeVisible();
    await expect(page.locator('[data-share-preview]')).toHaveText('Your card, without a greeting');
    await page.getByLabel('Where did you meet? (optional)').fill('BCG Finals');
    await expect(page.locator('[data-share-preview]')).toHaveText('Great meeting you at BCG Finals');
    await expect(sheet.getByText('rarmas.cl/card', { exact: false })).toHaveCount(0);
    await expect(page.locator('[data-share-whatsapp]')).toHaveAttribute(
      'href',
      /wa\.me\/\?text=.*BCG%20Finals.*rarmas\.cl%2Fcard%2F%3Fmet%3DBCG%2BFinals/,
    );
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.locator('[data-share-status]')).toHaveText('Link copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      'https://rarmas.cl/card/?met=BCG+Finals',
    );
    await page.locator('[data-share-qr]').click();
    await expect(sheet).toBeHidden();
    await expect(page.locator('[data-flip]')).toHaveAttribute('data-flipped', '');
    await expect(page.locator('.qr-url')).toHaveText('rarmas.cl/card · BCG Finals');
    await page.reload();
    await page.locator('[data-share-open]').click();
    await expect(page.getByLabel('Where did you meet? (optional)')).toHaveValue('BCG Finals');
  });

  test('has link-preview tags', async ({ page }) => {
    await page.goto('/card/');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://rarmas.cl/og/card.png',
    );
    expect((await page.request.get('/og/card.png')).ok()).toBe(true);
  });

  for (const who of ['visitor', 'owner'])
    test(`no serious accessibility violations for the ${who}`, async ({ page }) => {
      if (who === 'owner') {
        await asOwner(page);
        await mockStats(page);
      }
      await page.goto('/card/?met=BCG');
      if (who === 'owner') await expect(page.locator('#stats .tile').first()).toBeVisible();
      await page.waitForTimeout(800);
      const results = await new AxeBuilder({ page }).analyze();
      expect(
        results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id),
      ).toEqual([]);
    });
});

test('email links open a chooser with mail app, Gmail, Outlook and copy', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/card/');
  await page.locator('.links a[href^="mailto:"]').click();
  const menu = page.locator('[data-email-menu]');
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-email-opt="gmail"]')).toHaveAttribute(
    'href',
    /mail\.google\.com.*rodoarmas%40gmail\.com/,
  );
  await expect(menu.locator('[data-email-opt="outlook"]')).toHaveAttribute(
    'href',
    /outlook\.live\.com.*rodoarmas%40gmail\.com/,
  );
  await menu.getByRole('button', { name: 'Copy address' }).click();
  await expect(menu.locator('[data-email-status]')).toHaveText('Address copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('rodoarmas@gmail.com');
});

test.describe('card language', () => {
  test.use({ locale: 'es-CL' });
  test('a Spanish phone opening /card/ gets the Spanish card, keeping ?met=', async ({ page }) => {
    await page.goto('/card/?met=BCG');
    await expect(page).toHaveURL(/\/es\/card\/\?met=BCG$/);
    await expect(page.locator('[data-greeting]')).toHaveText('Un gusto conocerte en BCG');
    await expect(page.getByRole('link', { name: 'Guardar contacto' })).toBeVisible();
  });
  test('choosing English sticks', async ({ page }) => {
    await page.goto('/es/card/');
    await page.locator('.nav-inner [data-lang-switch="en"]').click();
    await expect(page).toHaveURL(/\/card\/$/);
    await page.goto('/card/');
    await expect(page).toHaveURL(/\/card\/$/);
    await expect(page.getByRole('link', { name: 'Save contact' })).toBeVisible();
  });
});

// At an event with no signal. The server is really stopped, so only the service worker can answer.
test('offline after one online visit: the card opens with sharing and QR', async ({ page, context }) => {
  const port = Number(process.env.PORT ?? 4321) + 100;
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['scripts/serve-dist.mjs'], {
    env: { ...process.env, PORT: String(port) },
  });
  try {
    await new Promise<void>((ready, fail) => {
      server.stdout.once('data', () => ready());
      server.once('exit', () => fail(new Error(`no server on ${port}`)));
    });
    await asOwner(page);
    await mockStats(page);
    await page.goto(`${origin}/card/`);
    await expect(page.locator('#stats .tile').first()).toBeVisible();
    // The site registers the worker only on https; this is the same worker, registered by hand.
    await page.evaluate(() => navigator.serviceWorker.register('/card/sw.js', { scope: '/card/' }));
    const cached = () =>
      page.evaluate(async () => {
        const keys = await (await caches.open('card-v6:/card/')).keys();
        return keys.map((r) => new URL(r.url).pathname).join(' ');
      });
    for (const chunk of [/\/_astro\/card-owner\./, /\/_astro\/mode\./])
      await expect.poll(cached).toMatch(chunk);

    server.kill();
    await page.unrouteAll();
    await page.route(`${cfg.url}/**`, (r) => r.abort('internetdisconnected'));
    await context.setOffline(true);
    await page.reload();

    await expect(page.locator('#stats .admin-msg')).toHaveText("You're offline. Stats need a connection.");
    await page.locator('[data-share-open]').click();
    await page.getByLabel('Where did you meet? (optional)').fill('BCG Finals');
    await page.locator('[data-share-qr]').click();
    await expect(page.locator('[data-flip]')).toHaveAttribute('data-flipped', '');
    await expect(page.locator('.qr-url')).toHaveText('rarmas.cl/card · BCG Finals');
    await expect(page.locator('.qr svg')).toBeVisible();
  } finally {
    server.kill();
  }
});
