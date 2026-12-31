import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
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

const flagDevice = (page: Page) => page.addInitScript(() => localStorage.setItem('card:owner:2', '1'));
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
      expect(await stored(page, 'card:owner:2')).toBeNull();
      expect(await stored(page, 'card:adminKey')).toBeNull();
    });

  test('an old admin key is deleted from storage', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('card:adminKey', 'old-secret'));
    await page.goto('/card/');
    await expect.poll(() => stored(page, 'card:adminKey')).toBeNull();
    await expectTools(page, false);
  });

  test('a device flagged by the old ?me link gets no tools', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('card:owner', '1'));
    await page.goto('/card/');
    await expect.poll(() => stored(page, 'card:owner')).toBeNull();
    await expectTools(page, false);
  });

  // Chromium remembers a failed import for as long as the page lives: a reload is the next chance.
  test('tools that fail to load are hidden, not left dead', async ({ page }) => {
    await flagDevice(page);
    await mockSupabase(page);
    await page.route(/\/_astro\/card-owner\./, (r) => r.abort());
    await page.goto('/card/');
    await page.waitForLoadState('networkidle');
    await expectTools(page, false);
    await page.unroute(/\/_astro\/card-owner\./);
    await page.reload();
    await expectTools(page, true);
  });

  for (const late of ['answer', 'failure'])
    test(`a late ${late} for another period does not replace the chosen one`, async ({ page }) => {
      await asOwner(page);
      let settled = 0;
      await page.route(`${cfg.url}/rest/v1/rpc/card_stats`, async (route) => {
        if (route.request().method() === 'OPTIONS') return reply(route, {});
        const { days } = route.request().postDataJSON();
        const slow = days === 90;
        if (slow) await new Promise((done) => setTimeout(done, 800));
        const fails = slow && late === 'failure';
        await reply(route, { ...STATS, totals: { view: days } }, fails ? 500 : 200);
        if (slow) settled++;
      });
      await page.goto('/card/');
      const views = page.locator('#stats .tile b').first();
      await expect(views).toHaveText('30');
      await page.getByRole('button', { name: '90d' }).click();
      await page.getByRole('button', { name: '7d' }).click();
      await expect(views).toHaveText('7');
      await expect.poll(() => settled).toBe(1);
      await page.waitForTimeout(300);
      await expect(views).toHaveText('7');
      await expect(page.locator('[data-admin-body]')).not.toHaveAttribute('aria-busy');
    });

  test('a period change without signal says so, and stats retry when it returns', async ({
    page,
    context,
  }) => {
    await asOwner(page);
    let down = false;
    await page.route(`${cfg.url}/rest/v1/rpc/card_stats`, (route) => {
      if (route.request().method() === 'OPTIONS') return reply(route, {});
      return down ? route.abort('internetdisconnected') : reply(route, STATS);
    });
    await page.goto('/card/');
    await expect(page.locator('#stats .tile').first()).toBeVisible();
    down = true;
    await context.setOffline(true);
    await page.getByRole('button', { name: '7d' }).click();
    await expect(page.locator('#stats .admin-msg')).toHaveText("You're offline. Stats need a connection.");
    down = false;
    await context.setOffline(false);
    await expect(page.locator('#stats .tile').first()).toBeVisible();
  });

  test('a check that failed without signal is retried when it returns', async ({ page, context }) => {
    await asOwner(page);
    await mockStats(page);
    let down = true;
    await page.route(`${cfg.url}/rest/v1/rpc/soy_dueno`, (route) => {
      if (route.request().method() === 'OPTIONS') return reply(route, {});
      return down ? route.abort('internetdisconnected') : reply(route, true);
    });
    await flagDevice(page);
    await page.goto('/card/');
    await expect(page.locator('#stats .admin-msg')).toHaveText("You're offline. Stats need a connection.");
    down = false;
    await context.setOffline(true);
    await context.setOffline(false);
    await expect(page.locator('#stats .tile').first()).toBeVisible();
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
    const account = page.locator('[data-account]:visible');
    await expect(account).toHaveAccessibleName('Sign out');
    await page.locator('[data-owner-exit]').click();
    await expectTools(page, false);
    await expect(bar).toBeHidden();
    await expect(account).not.toHaveAccessibleName('Sign out');
    await expect(page.locator('body')).toHaveCSS('padding-bottom', '0px');
    const flip = page.locator('[data-flip]');
    await expect(flip).not.toHaveAttribute('data-flipped', '');
    await flip.click();
    await expect(flip).not.toHaveAttribute('data-flipped', '');
    expect(await stored(page, 'card:owner:2')).toBe('1');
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

/**
 * The built site on its own port, so the service worker can be tried against a server that fails,
 * stalls, deploys a new version or disappears.
 */
async function startSite() {
  const site = {
    origin: '',
    status: 0, // answer everything with this instead
    slowPage: 0, // ms before the card page is answered
    deployed: false, // every script and stylesheet gets a new name, as a new build would
    broken: null as RegExp | null, // files that fail
    slow: null as RegExp | null, // files that take their time
    portal: null as 'page' | 'redirect' | null, // a wifi login stands in the way
    asked: [] as string[],
    pass: {} as Record<string, string>, // scripts served whatever else is going on
    stop: () => {},
  };
  const types: Record<string, string> = {
    html: 'text/html; charset=utf-8',
    js: 'text/javascript',
    css: 'text/css',
    png: 'image/png',
    woff2: 'font/woff2',
    vcf: 'text/vcard',
  };
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url!, 'http://site');
    site.asked.push(pathname);
    const send = (status: number, body: string | Buffer, type = 'text/plain') =>
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
    if (site.pass[pathname]) return send(200, site.pass[pathname], types.js);
    if (site.status) return send(site.status, 'broken');
    if (site.broken?.test(pathname)) return send(503, 'broken');
    const login = '<!DOCTYPE html><title>Wifi</title><h1>Log in to the wifi</h1>';
    // "localhost" is the same server as 127.0.0.1, but another origin: a portal's own host.
    if (site.portal === 'redirect' && req.headers.host!.startsWith('127.'))
      return res.writeHead(302, { location: `${site.origin.replace('127.0.0.1', 'localhost')}/login` }).end();
    if (site.portal) return send(200, login, types.html);
    if (pathname === '/card') return res.writeHead(301, { location: '/card/' }).end(); // as GitHub Pages does
    const file = pathname.endsWith('/') ? `${pathname}index.html` : pathname.replace(/v2(\.(js|css))$/, '$1');
    const ext = file.split('.').pop()!;
    try {
      let body: string | Buffer = await readFile(`dist${file}`);
      if (site.deployed && ['html', 'js', 'css'].includes(ext))
        body = body.toString().replace(/(\.[\w-]{8})\.(js|css)(?=["'`)])/g, '$1v2.$2');
      if (site.slow?.test(pathname)) await new Promise((done) => setTimeout(done, 1500));
      if (site.slowPage && ext === 'html') await new Promise((done) => setTimeout(done, site.slowPage));
      send(200, body, types[ext]);
    } catch {
      send(404, 'Not found');
    }
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  site.origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  site.stop = () => {
    server.close();
    server.closeAllConnections();
  };
  return site;
}

const cacheList = (page: Page) =>
  page.evaluate(async () => {
    const keys = await (await caches.open('card-v6:/card/')).keys();
    return keys.map((r) => new URL(r.url).pathname + new URL(r.url).search).join(' ');
  });
const cachedPage = (page: Page) =>
  page.evaluate(async () => (await (await caches.open('card-v6:/card/')).match('/card/'))!.text());

test.describe('at an event, with the service worker', () => {
  let site: Awaited<ReturnType<typeof startSite>>;

  /** One online visit by the signed-in owner. */
  test.beforeEach(async ({ page }) => {
    site = await startSite();
    await asOwner(page);
    await mockStats(page);
    await page.goto(`${site.origin}/card/?met=BCG`);
    await expect(page.locator('#stats .tile').first()).toBeVisible();
    // The site registers the worker only on https; this is the same worker, registered by hand.
    await page.evaluate(() => navigator.serviceWorker.register('/card/sw.js', { scope: '/card/' }));
    for (const chunk of [/\/_astro\/card-owner\./, /\/_astro\/mode\./])
      await expect.poll(() => cacheList(page)).toMatch(chunk);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  });
  test.afterEach(() => site.stop());

  /** The server is really stopped, so only the service worker can answer. */
  async function loseSignal(page: Page, path = '/card/') {
    site.stop();
    await page.unrouteAll();
    await page.route(`${cfg.url}/**`, (r) => r.abort('internetdisconnected'));
    await page.context().setOffline(true);
    await page.goto(`${site.origin}${path}`);
  }

  async function sharingAndQrWork(page: Page) {
    await page.locator('[data-share-open]').click();
    await page.getByLabel('Where did you meet? (optional)').fill('BCG Finals');
    await page.locator('[data-share-qr]').click();
    await expect(page.locator('[data-flip]')).toHaveAttribute('data-flipped', '');
    await expect(page.locator('.qr-url')).toHaveText('rarmas.cl/card · BCG Finals');
    await expect(page.locator('.qr svg')).toBeVisible();
  }

  test('offline after one online visit: the card opens with sharing and QR', async ({ page }) => {
    await loseSignal(page);
    await expect(page.locator('#stats .admin-msg')).toHaveText("You're offline. Stats need a connection.");
    await sharingAndQrWork(page);
  });

  test('pages are stored without their query, and each link keeps its own greeting', async ({ page }) => {
    await page.goto(`${site.origin}/card/?met=Other`);
    await expect(page.locator('[data-greeting]')).toHaveText('Great meeting you at Other');
    expect(await cacheList(page)).not.toContain('?');
    await loseSignal(page, '/card/?met=Later');
    await expect(page.locator('[data-greeting]')).toHaveText('Great meeting you at Later');
    await page.goto(`${site.origin}/card/`);
    await expect(page.locator('[data-greeting]')).toBeHidden();
  });

  for (const status of [503, 404])
    test(`a ${status} from the server does not replace the saved card or contact`, async ({ page }) => {
      site.status = status;
      await page.reload();
      const vcf = await page.evaluate(() => fetch('/rodo-armas.vcf').then((r) => r.text()));
      await expect(page.locator('.name')).toHaveText('Rodo Armas');
      expect(vcf).toContain('BEGIN:VCARD');
      await loseSignal(page);
      await sharingAndQrWork(page);
      const saved = await page.evaluate(() => fetch('/rodo-armas.vcf').then((r) => r.text()));
      expect(saved).toContain('BEGIN:VCARD');
    });

  for (const portal of ['page', 'redirect'] as const)
    test(`a wifi login ${portal} does not take the place of the saved card`, async ({ page }) => {
      const before = await cacheList(page);
      site.portal = portal;
      await page.reload();
      await expect(page.locator('.name')).toHaveText('Rodo Armas');
      await expect(page.locator('[data-share-open]')).toBeVisible();
      const contact = () => page.evaluate(() => fetch('/rodo-armas.vcf').then((r) => r.text()));
      expect(await contact()).toContain('BEGIN:VCARD');
      await page.waitForTimeout(1000);
      expect(await cacheList(page)).toBe(before);
      expect(await cachedPage(page)).not.toContain('Log in to the wifi');
      await loseSignal(page);
      await sharingAndQrWork(page);
      expect(await contact()).toContain('BEGIN:VCARD');
    });

  test('versions that arrive on top of each other are saved in turn', async ({ page }) => {
    site.deployed = true;
    site.slow = /card-owner\..*v2\.js$/;
    site.asked = [];
    await page.reload();
    await expect.poll(() => site.asked.some((p) => site.slow!.test(p))).toBe(true);
    site.deployed = false; // rolled back before the first one was saved
    await page.reload();
    // Both saves are over once the server has been left alone for a while.
    let asked;
    do {
      asked = site.asked.length;
      await page.waitForTimeout(2500);
    } while (site.asked.length > asked);
    expect(await cachedPage(page)).not.toContain('v2.js');
    expect(await cacheList(page)).not.toContain('v2.');
    await loseSignal(page);
    await sharingAndQrWork(page);
  });

  test('on a weak signal the saved card answers after a few seconds', async ({ page }) => {
    site.slowPage = 20_000;
    const started = Date.now();
    await page.reload();
    await expect(page.locator('[data-share-open]')).toBeVisible();
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  test('a new version that arrives only in part leaves the saved one in place', async ({ page }) => {
    site.deployed = true;
    site.broken = /card-owner\..*v2\.js$/;
    site.asked = [];
    await page.reload();
    await expect.poll(() => site.asked.some((p) => site.broken!.test(p))).toBe(true);
    await page.waitForTimeout(1000);
    expect(await cachedPage(page)).not.toContain('v2.js');
    await loseSignal(page);
    await sharingAndQrWork(page);
  });

  test('a new version is saved whole, then the old files are dropped', async ({ page }) => {
    // Too slow to be shown: the saved page answers, and the new one arrives behind it.
    site.deployed = true;
    site.slowPage = 4000;
    await page.reload();
    await expect.poll(() => cachedPage(page), { timeout: 10_000 }).toContain('v2.js');
    expect(await cacheList(page)).toMatch(/card-owner\.[\w-]+v2\.js/);
    expect(await cacheList(page)).toMatch(/mode\.[\w-]+v2\.js/);
    site.slowPage = 0;
    await page.reload();
    await expect.poll(() => cacheList(page)).not.toMatch(/(?<!v2)\.(js|css)( |$)/);
    await loseSignal(page);
    await sharingAndQrWork(page);
  });
});

test('a visitor saves the card for offline without downloading the owner code', async ({ page }) => {
  const site = await startSite();
  try {
    await page.goto(`${site.origin}/card/`);
    await page.evaluate(() => navigator.serviceWorker.register('/card/sw.js', { scope: '/card/' }));
    await expect.poll(() => cacheList(page)).toMatch(/\/_astro\/CardPage\.astro/);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    expect(site.asked.filter((p) => /\/(card-owner|mode|client)\./.test(p))).toEqual([]);
  } finally {
    site.stop();
  }
});

test.describe('the service worker, before any saved card', () => {
  let site: Awaited<ReturnType<typeof startSite>>;
  test.beforeEach(async () => {
    site = await startSite();
  });
  test.afterEach(() => site.stop());

  const register = (page: Page) =>
    page.evaluate(() => navigator.serviceWorker.register('/card/sw.js', { scope: '/card/' }).then(() => {}));
  const workers = (page: Page) =>
    page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration('/card/');
      return [reg?.installing, reg?.waiting, reg?.active].filter(Boolean).length;
    });

  test('a wifi login page met while installing is not saved', async ({ page }) => {
    await page.goto(`${site.origin}/card/`);
    await page.waitForLoadState('networkidle');
    // The worker's own script gets through; everything it then asks for meets the portal.
    const script = await (await page.request.get(`${site.origin}/card/sw.js`)).text();
    site.portal = 'page';
    site.pass = { '/card/sw.js': script };
    await register(page);
    await expect.poll(() => workers(page)).toBe(0);
    expect(await cacheList(page)).toBe('');
  });

  test('redirects inside the site still work', async ({ page }) => {
    await page.goto(`${site.origin}/card/`);
    await register(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.goto(`${site.origin}/card?met=BCG`);
    await expect(page.locator('.name')).toHaveText('Rodo Armas');
    await page.goto(`${site.origin}/card/`);
    await page.evaluate(() => localStorage.setItem('lang', 'es'));
    await page.reload();
    await expect(page).toHaveURL(`${site.origin}/es/card/`);
  });

  test('upgrading from card-v5 keeps the owner tools for offline', async ({ page }) => {
    await page.goto(`${site.origin}/card/`);
    await page.waitForLoadState('networkidle');
    // What the old worker left on a device where the tools had been used.
    await page.evaluate(async () => {
      const old = await caches.open('card-v5:/card/');
      await old.put('/_astro/card-owner.0ldHash1.js', new Response('old'));
    });
    await register(page);
    await expect.poll(() => cacheList(page)).toMatch(/\/_astro\/card-owner\./);
    await expect.poll(() => page.evaluate(() => caches.has('card-v5:/card/'))).toBe(false);
    await page.evaluate(() => localStorage.setItem('card:owner:2', '1'));
    site.stop();
    await page.context().setOffline(true);
    await page.reload();
    await page.locator('[data-share-open]').click();
    await expect(page.locator('[data-share-sheet]')).toBeVisible();
  });
});
