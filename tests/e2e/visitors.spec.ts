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
  args: {
    token: string;
    utm?: object | null;
    entrada?: string;
    pasos?: string[];
    nombre?: string;
    origen?: string | null;
    evento?: string | null;
  };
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

  await box(page).getByRole('button', { name: 'Accept cookies' }).click();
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

const byHand = (page: Page) => box(page).getByRole('checkbox', { name: /^Analytics/ });

test('reviewing by hand and leaving analytics off creates nothing, for good', async ({ page, baseURL }) => {
  const calls = await live(page, baseURL!);
  await page.goto(`${SITE}/card/`);
  await box(page).getByRole('button', { name: 'Review manually' }).click();
  await expect(box(page).getByRole('checkbox', { name: /^Necessary/ })).toBeDisabled();
  await expect(byHand(page)).not.toBeChecked();
  await box(page).getByRole('button', { name: 'Save selection' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await expect(box(page)).toBeHidden({ timeout: 6000 });
  expect(await token(page)).toBeUndefined();
  expect(calls).toEqual([]);
  await page.evaluate(() => localStorage.removeItem('visitor:closed'));
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(box(page)).toBeHidden();
});

test('the choice can be changed from the foot of the page, and turning it off deletes', async ({
  page,
  baseURL,
}) => {
  const calls = await live(page, baseURL!);
  await page.goto(`${SITE}/`);
  await box(page).getByRole('button', { name: 'Close' }).click();
  await expect(box(page)).toBeHidden();
  const open = page.getByRole('button', { name: 'Cookie preferences' });
  await open.click();
  await byHand(page).check();
  await box(page).getByRole('button', { name: 'Save selection' }).click();
  const id = (await token(page))!.value;
  await expect(page.getByLabel("Thanks! What's your name?")).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(box(page)).toBeHidden();
  await open.click();
  await expect(byHand(page)).toBeChecked();
  await byHand(page).uncheck();
  await box(page).getByRole('button', { name: 'Save selection' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  expect(calls.at(-1)).toEqual({ name: 'visita_borrar', args: { token: id } });
  expect(await token(page)).toBeUndefined();
});

test('nobody else hears about the visit, before or after accepting', async ({ page, baseURL }) => {
  const others = new Set<string>();
  page.on('request', (r) => {
    const { host, protocol } = new URL(r.url());
    if (protocol.startsWith('http') && host !== 'rarmas.cl') others.add(host);
  });
  const calls = await live(page, baseURL!);
  await page.goto(`${SITE}/?utm_source=linkedin&utm_campaign=Strategy+post&utm_other=x&met=Sample+Hack`);
  await expect(box(page)).toBeVisible();
  expect(calls).toEqual([]);
  await box(page).getByRole('button', { name: 'Accept cookies' }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0].args).toMatchObject({
    entrada: '/',
    utm: { source: 'linkedin', campaign: 'Strategy post' },
    evento: 'Sample Hack',
  });
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await expect.poll(() => calls.flatMap((c) => c.args.pasos), { timeout: 15_000 }).toContain('scroll:90');
  expect([...others]).toEqual([new URL(cfg.url).host]);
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

for (const [device, width, height, keyboard] of [
  ['small phone', 320, 568, 260],
  ['phone', 390, 844, 340],
  ['phone on its side', 844, 390, 210],
] as const)
  test(`the name is asked above the keyboard on a ${device}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
      locale: 'en-US',
      baseURL,
    });
    const page = await context.newPage();
    for (const path of ['/card/?demo', '/?demo']) {
      await context.clearCookies();
      await page.goto(path);
      await page.evaluate(() => window.scrollTo(0, 400));
      await box(page).getByRole('button', { name: 'Accept cookies' }).tap();
      await expect(page.getByLabel("Thanks! What's your name?")).toBeFocused();
      await page.waitForTimeout(600);
      const at = (await box(page).boundingBox())!;
      const nav = (await page.locator('header').first().boundingBox())!;
      expect(at.y).toBeGreaterThanOrEqual(height > width ? nav.y + nav.height - 1 : 0);
      const save = (await box(page).getByRole('button', { name: 'Save' }).boundingBox())!;
      expect(save.x + save.width).toBeLessThanOrEqual(at.x + at.width);
      expect(at.y + at.height).toBeLessThanOrEqual(height - keyboard);
    }
    await context.close();
  });

test('a name that cannot be saved says so and can be tried again', async ({ page, baseURL }) => {
  await live(page, baseURL!, { fail: ['visita_nombre'] });
  await page.goto(`${SITE}/card/`);
  await box(page).getByRole('button', { name: 'Accept cookies' }).click();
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
    const problems = async () =>
      (await new AxeBuilder({ page }).include('[data-ask-visitor]').analyze()).violations.map((v) => v.id);
    expect(await problems()).toEqual([]);
    await box(page).getByRole('button', { name: 'Review manually' }).click();
    const open = (await box(page).boundingBox())!;
    expect(open.y).toBeGreaterThanOrEqual(0);
    expect(open.y + open.height).toBeLessThanOrEqual(700);
    expect(await problems()).toEqual([]);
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

  const id = (n: number) => `${n}`.repeat(8) + '-1111-4111-8111-111111111111';
  const person = (n: number, over: object = {}) => ({
    id: id(n),
    name: null,
    visits: 1,
    first: new Date().toISOString(),
    seen: new Date(Date.now() - 3600_000).toISOString(),
    origin: null,
    event: null,
    lang: 'es-CL',
    device: 'phone',
    did: ['view:pro', 'read:strategy'],
    days: [new Date().toISOString().slice(0, 10)],
    back: false,
    done: false,
    ...over,
  });
  const NASTY = '<img src=x onerror=alert(1)>';
  const people = [
    person(1, { name: NASTY, origin: 'linkedin.com', did: ['view:pro', 'read:agents', 'click:email'] }),
    person(2),
  ];

  /** The owner's dashboard over a stand-in database. Returns the writes it received. */
  async function dashboard(page: Page, who: object[] = people, status = 200) {
    const writes: { method: string; search: string; body: unknown }[] = [];
    const state = { who, status };
    await asOwner(page);
    await page.route(`${cfg.url}/rest/v1/rpc/visitas_panel`, (route) =>
      reply(
        route,
        {
          now: new Date().toISOString(),
          today: new Date().toISOString().slice(0, 10),
          views: 12,
          before: { views: 9, visitors: 2, returning: 0, named: 0 },
          byDay: [],
          people: state.who,
        },
        state.status,
      ),
    );
    await page.route(`${cfg.url}/rest/v1/sitio_visitantes*`, (route) => {
      const r = route.request();
      if (r.method() === 'OPTIONS')
        return route.fulfill({
          status: 200,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': '*',
            'access-control-allow-methods': '*',
          },
        });
      writes.push({ method: r.method(), search: new URL(r.url()).search, body: r.postDataJSON() });
      return reply(route, []);
    });
    await page.route(`${cfg.url}/rest/v1/sitio_pasos*`, (route) =>
      reply(route, [
        { que: 'click:email', at: '2026-12-30T13:02:00Z' },
        { que: 'view:pro', at: '2026-12-30T13:00:00Z' },
      ]),
    );
    await page.goto('/visitors/');
    return { writes, state };
  }

  test('says who came, and treats a name as plain text', async ({ page }) => {
    await dashboard(page);
    await expect(page.locator('.answer')).toContainText('2 people let you remember them');
    await expect(page.locator('.person .who b').first()).toHaveText(NASTY);
    await expect(page.locator('main img')).toHaveCount(0);
    await expect(page.locator('.tile').first()).toContainText('3 more than the 30 days before');
  });

  test('every row filters the page, and the address keeps it', async ({ page }) => {
    await dashboard(page);
    const row = page.getByRole('button', { name: /^LinkedIn 1/ });
    await row.click();
    await expect(page.locator('.person')).toHaveCount(1);
    await expect(page.getByRole('heading', { name: '1 of 2 people' })).toBeVisible();
    await expect(row).toBeFocused();
    await expect(page).toHaveURL(/f=origin%3Alinkedin\.com/);
    await page.reload();
    await expect(page.locator('.person')).toHaveCount(1);
    await page.getByRole('button', { name: 'Remove filter: From LinkedIn' }).click();
    await expect(page.locator('.person')).toHaveCount(2);
  });

  test('opening a person tells their visit step by step', async ({ page }) => {
    await dashboard(page);
    const head = page.locator('.person .head').first();
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.visits li')).toHaveText([/Opened the Professional page$/, /Opened Email$/]);
    await head.click();
    await expect(page.locator('.visits')).toHaveCount(0);
  });

  test('deleting a person takes a second press', async ({ page }) => {
    const { writes } = await dashboard(page);
    await page.locator('.person .head').nth(1).click();
    await page.getByRole('button', { name: 'Delete this person' }).click();
    expect(writes).toEqual([]);
    await page.getByRole('button', { name: 'Delete Visitor 2222 for good?' }).click();
    await expect(page.locator('.person')).toHaveCount(1);
    expect(writes).toMatchObject([{ method: 'DELETE', search: `?id=eq.${id(2)}` }]);
  });

  test('a follow-up can be marked done and undone', async ({ page }) => {
    const { writes } = await dashboard(page, [person(1, { name: 'Ana', did: ['click:save-contact'] })]);
    const todo = page.locator('.follow');
    await expect(todo).toContainText('Saved your contact');
    await todo.getByRole('button', { name: 'Done with Ana' }).click();
    await todo.getByRole('button', { name: 'Undo Ana' }).click();
    await expect.poll(() => writes.length).toBe(2);
    expect((writes[0].body as { atendido: string }).atendido).toMatch(/^20/);
    expect(writes[1].body).toEqual({ atendido: null });
  });

  test('someone new appears by itself, but never interrupts', async ({ page }) => {
    await page.clock.install();
    const { state } = await dashboard(page, [people[1]]);
    await expect(page.locator('.person')).toHaveCount(1);
    state.who = people;
    await page.clock.runFor(31_000);
    await expect(page.locator('.person')).toHaveCount(2);

    await page.locator('.person .head').first().click();
    state.who = [...people, person(3)];
    await page.clock.runFor(31_000);
    const fresh = page.getByRole('button', { name: 'New activity. Show it' });
    await expect(fresh).toBeVisible();
    await expect(page.locator('.person')).toHaveCount(2);
    await fresh.click();
    await expect(page.locator('.person')).toHaveCount(3);
  });

  test('says so when it is empty or cannot load', async ({ page }) => {
    const { state } = await dashboard(page, []);
    await expect(page.getByText('Nobody has let you remember them yet.')).toBeVisible();
    state.status = 500;
    await page.reload();
    await expect(page.getByText("Couldn't load your visitors.")).toBeVisible();
  });

  for (const width of [320, 1280])
    test(`fits and is accessible at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/visitors/?demo&f=read:strategy');
      await page.locator('.person .head').first().click();
      await expect(page.locator('.visits').first()).toBeVisible();
      await page.waitForTimeout(1500); // arrival is over
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0);
      const results = await new AxeBuilder({ page }).include('main').analyze();
      expect(results.violations.map((x) => `${x.id} ${x.nodes[0].target}`)).toEqual([]);
    });
});
