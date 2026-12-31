// The cookie message, what it records, deleting it, and the private dashboard. Pages are opened at
// the real address, answered by the local build, with a stand-in for the database.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import cfg from '../../src/data/privado.json' with { type: 'json' };
import { asOwner, reply } from './helpers/owner';

test.use({ serviceWorkers: 'block' });

const SITE = 'https://rarmas.cl';
interface Call {
  name: string;
  args: { token: string; pasos?: string[]; nombre?: string; origen?: string | null; evento?: string | null };
}

async function live(page: Page, baseURL: string, opts: { fail?: string[] } = {}): Promise<Call[]> {
  const calls: Call[] = [];
  await page.route(`${SITE}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    await route.fulfill({ response: await page.request.get(baseURL + pathname) });
  });
  await page.route(`${cfg.url}/**`, (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!;
    if (route.request().method() === 'OPTIONS') return reply(route, null);
    if (name.startsWith('visita_')) calls.push({ name, args: route.request().postDataJSON() });
    return reply(route, null, opts.fail?.includes(name) ? 500 : 200);
  });
  return calls;
}
const box = (page: Page) => page.locator('[data-ask-visitor]');
const token = async (page: Page) => (await page.context().cookies()).find((c) => c.name === 'visitor');

test('accepting creates the token and saves the name', async ({ page, baseURL }) => {
  const calls = await live(page, baseURL!);
  await page.goto(`${SITE}/card/?met=Sample+Hack`);
  await expect(box(page)).toBeVisible();
  expect(await token(page)).toBeUndefined();
  expect(calls).toEqual([]);

  await box(page).getByRole('button', { name: 'Accept' }).click();
  const cookie = (await token(page))!;
  expect(cookie.value).toMatch(/^[0-9a-f-]{36}$/);
  expect(cookie.secure).toBe(true);
  expect(cookie.sameSite).toBe('Lax');
  expect(Math.round((cookie.expires - Date.now() / 1000) / 86400)).toBe(90);
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0].args).toMatchObject({ token: cookie.value, pasos: ['view:card'], evento: 'Sample Hack' });

  const name = page.getByLabel("Thanks! What's your name?");
  await expect(name).toBeFocused();
  await name.fill('  Ana  ');
  await name.press('Enter');
  await expect(page.getByText('Good to meet you, Ana.')).toBeVisible();
  expect(calls[1]).toEqual({ name: 'visita_nombre', args: { token: cookie.value, nombre: 'Ana' } });
  await expect(box(page)).toBeHidden();
});

test('closing it creates nothing and it stays closed', async ({ page, baseURL }) => {
  const calls = await live(page, baseURL!);
  await page.goto(`${SITE}/es/`);
  await box(page).getByRole('button', { name: 'Cerrar' }).click();
  await expect(box(page)).toBeHidden();
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(box(page)).toBeHidden();
  expect(await token(page)).toBeUndefined();
  expect(calls).toEqual([]);
});

test('Do Not Track is never asked', async ({ page, baseURL }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'doNotTrack', { value: '1' }));
  await live(page, baseURL!);
  await page.goto(`${SITE}/`);
  await page.waitForTimeout(2500);
  await expect(box(page)).toBeHidden();
});

test('on a phone it waits until the opening is behind', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await live(page, baseURL!);
  await page.goto(`${SITE}/`);
  await page.waitForTimeout(2500);
  await expect(box(page)).toBeHidden();
  await page.mouse.wheel(0, 500);
  await expect(box(page)).toBeVisible();
});

test('a name that cannot be saved says so and can be tried again', async ({ page, baseURL }) => {
  await live(page, baseURL!, { fail: ['visita_nombre'] });
  await page.goto(`${SITE}/card/`);
  await box(page).getByRole('button', { name: 'Accept' }).click();
  await page.getByLabel("Thanks! What's your name?").fill('Ana');
  await box(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText("That didn't save. Try again.")).toBeVisible();
  await expect(box(page).getByRole('button', { name: 'Save' })).toBeEnabled();
});

test('a visitor who returns is recorded: sections read and links used', async ({ page, baseURL }) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await page.context().addCookies([{ name: 'visitor', value: id, url: SITE }]);
  const calls = await live(page, baseURL!);
  await page.goto(`${SITE}/`);
  await expect.poll(() => calls[0]?.args.pasos).toEqual(['view:pro']);
  await expect(box(page)).toBeHidden();
  await page.evaluate(() =>
    document.getElementById('photos')!.scrollIntoView({ block: 'center', behavior: 'instant' }),
  );
  await expect.poll(() => calls.flatMap((c) => c.args.pasos), { timeout: 15_000 }).toContain('read:photos');
  expect(calls.every((c) => c.args.token === id)).toBe(true);
});

test('the privacy page deletes what was recorded', async ({ page, baseURL }) => {
  const id = '11111111-1111-4111-8111-111111111111';
  await page.context().addCookies([{ name: 'visitor', value: id, url: SITE }]);
  const calls = await live(page, baseURL!);
  await page.goto(`${SITE}/privacy/`);
  await page.getByRole('button', { name: 'Delete my data' }).click();
  await expect(page.getByText('Done. Everything recorded')).toBeVisible();
  expect(calls).toEqual([{ name: 'visita_borrar', args: { token: id } }]);
  expect(await token(page)).toBeUndefined();
});

test('a failed deletion keeps the only key to the data', async ({ page, baseURL }) => {
  await page
    .context()
    .addCookies([{ name: 'visitor', value: '11111111-1111-4111-8111-111111111111', url: SITE }]);
  await live(page, baseURL!, { fail: ['visita_borrar'] });
  await page.goto(`${SITE}/privacy/`);
  await page.getByRole('button', { name: 'Delete my data' }).click();
  await expect(page.getByText("That didn't work.")).toBeVisible();
  expect(await token(page)).toBeDefined();
});

for (const width of [320, 1280])
  test(`the message is accessible and fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/card/?demo');
    await expect(box(page)).toHaveAttribute('data-open', '');
    await page.waitForTimeout(600);
    const at = (await box(page).boundingBox())!;
    expect(at.x).toBeGreaterThanOrEqual(0);
    expect(at.x + at.width).toBeLessThanOrEqual(width);
    const results = await new AxeBuilder({ page }).include('[data-ask-visitor]').analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

test.describe('dashboard', () => {
  test('shows a stranger nothing', async ({ page }) => {
    await page.goto('/visitors/');
    await expect(page.getByText('This page is private.')).toBeVisible();
    await expect(page.locator('[data-panel]')).toBeEmpty();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  });

  test('refuses another Google account', async ({ page }) => {
    await asOwner(page, { verdict: false });
    await page.goto('/visitors/');
    await expect(page.getByText('This page is private.')).toBeVisible();
    await expect(page.locator('[data-panel]')).toBeEmpty();
  });

  test('shows the owner who came, treats names as plain text and deletes on a second press', async ({
    page,
  }) => {
    await asOwner(page);
    const id = '11111111-1111-4111-8111-111111111111';
    const now = new Date().toISOString();
    await page.route(`${cfg.url}/rest/v1/rpc/visitas_panel`, (route) =>
      reply(route, {
        views: 12,
        visitors: 1,
        returning: 1,
        named: 1,
        byDay: [],
        origins: [{ name: 'direct', n: 1 }],
        steps: [{ name: 'read:agents', n: 1 }],
        people: [
          {
            id,
            name: '<img src=x onerror=alert(1)>',
            visits: 2,
            first: now,
            seen: now,
            origin: null,
            event: null,
            lang: 'es-CL',
            device: 'phone',
            did: ['read:agents'],
          },
        ],
      }),
    );
    const deleted: string[] = [];
    await page.route(`${cfg.url}/rest/v1/sitio_visitantes*`, (route) => {
      if (route.request().method() === 'DELETE') deleted.push(new URL(route.request().url()).search);
      return reply(route, []);
    });
    await page.goto('/visitors/');
    const person = page.locator('.person');
    await expect(person.locator('h3')).toHaveText('<img src=x onerror=alert(1)>');
    await expect(page.locator('.person img')).toHaveCount(0);
    await expect(person).toContainText('Agentic AI');
    await person.locator('.forget').click();
    expect(deleted).toEqual([]);
    await person.locator('.forget').click();
    await expect(person).toHaveCount(0);
    expect(deleted).toEqual([`?id=eq.${id}`]);
  });

  for (const width of [320, 1280])
    test(`fits and is accessible at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/visitors/?demo');
      await expect(page.locator('.person').first()).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0);
      const results = await new AxeBuilder({ page }).include('main').analyze();
      expect(results.violations.map((v) => v.id)).toEqual([]);
    });
});
