import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { asOwner, reply } from './helpers/owner';
import cfg from '../../src/data/privado.json' with { type: 'json' };

const TABLE = `${cfg.url}/rest/v1/sitio_proyectos*`;
const XSS = '<img src=x onerror=alert(1)>';

const row = (id: string, nombre: string, url: string | null = null) => ({
  id,
  nombre,
  url,
  resumen: `Summary of ${nombre}`,
  estado: 'Testing',
  creado: '2026-01-01T00:00:00Z',
});

const card = (page: Page, id: string) => page.locator(`#projects [data-project="${id}"]`);
const extras = (page: Page) => page.locator('#projects [data-owner-card]');

/** The owner, with a mocked project table. Register after asOwner so this route wins. */
async function asOwnerWith(page: Page, rows: unknown, status = 200) {
  await asOwner(page);
  await page.route(TABLE, (route) => reply(route, rows, status));
}

test('a visitor sees agricultura as private and nothing asks for the private list', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => r.url().includes('sitio_proyectos') && asked.push(r.url()));
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('#projects').scrollIntoViewIfNeeded();
  await expect(card(page, 'agricultura').getByText('Private', { exact: true })).toBeVisible();
  await expect(card(page, 'agricultura').getByRole('link')).toHaveCount(0);
  await expect(card(page, 'saldo').getByText('Private', { exact: true })).toBeVisible();
  await expect(card(page, 'saldo').getByRole('link')).toHaveCount(0);
  await expect(card(page, 'lucas').getByRole('link')).toHaveAttribute(
    'href',
    'https://github.com/platanus-hack/platanus-hack-25-team-29',
  );
  await expect(card(page, 'ai-designing').getByRole('link')).toHaveAttribute('href', '/ai-designing/');
  await expect(card(page, 'macropad').getByRole('link')).toHaveAttribute('target', '_blank');
  await expect(extras(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('the owner can open agricultura and sees the projects that are only in the database', async ({
  page,
}) => {
  await asOwnerWith(page, [
    row('rarmas', 'This site'),
    row('lucas', 'Lucas again'),
    row('alpha', 'Alpha', 'https://example.com/alpha'),
    row('beta', 'Beta', '/beta/'),
    row('gamma', 'Gamma'),
  ]);
  await page.goto('/');
  const open = card(page, 'agricultura').getByRole('link', { name: 'Open Agricultura' });
  await expect(open).toHaveAttribute('href', '/agricultura/');
  await expect(card(page, 'saldo').getByRole('link', { name: 'Open Saldo' })).toHaveAttribute(
    'href',
    '/saldo/',
  );
  // Still marked, so it is clear that visitors cannot open it.
  await expect(card(page, 'agricultura').getByText('Private', { exact: true })).toHaveAttribute('lang', 'en');

  await expect(extras(page)).toHaveCount(3);
  await expect(extras(page).locator('h3')).toHaveText(['Alpha', 'Beta', 'Gamma']);
  const alpha = card(page, 'alpha');
  await expect(alpha.getByText('Private', { exact: true })).toBeVisible();
  await expect(alpha.getByText('Summary of Alpha')).toBeVisible();
  await expect(alpha.getByText('Testing', { exact: true })).toBeVisible();
  await expect(alpha.getByRole('img', { name: 'Alpha photo coming soon' })).toBeVisible();
  await expect(alpha.getByRole('link', { name: 'Visit Alpha' })).toHaveAttribute(
    'href',
    'https://example.com/alpha',
  );
  await expect(card(page, 'beta').getByRole('link', { name: 'Open Beta' })).toHaveAttribute('href', '/beta/');
  await expect(card(page, 'gamma').getByRole('link')).toHaveCount(0);
});

test('in Spanish the link takes its label from the content', async ({ page }) => {
  await asOwnerWith(page, []);
  await page.goto('/es/');
  await expect(card(page, 'agricultura').getByRole('link', { name: 'Abrir Agricultura' })).toHaveAttribute(
    'href',
    '/agricultura/',
  );
});

test('database text stays text and unsafe addresses are not links', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  const bad = [
    'javascript:alert(1)',
    'http://example.com/',
    '//example.com/',
    '/\\example.com',
    'https:/x',
    'https://user:secret@example.com/',
    'https://user@example.com/',
    'https://example.com\\@other.example/',
    'https://exa mple.com/',
    'https://example.com/a b',
    ' https://example.com/',
    'https://example.com/\n',
    'https://example.com/\u0001',
    '/a b',
    '/a\tb',
    'https://',
  ];
  await asOwnerWith(page, [row('xss', XSS), ...bad.map((url, i) => row(`bad-${i}`, `Bad ${i}`, url))]);
  await page.goto('/');
  await expect(card(page, 'xss').locator('h3')).toHaveText(XSS);
  await expect(card(page, 'xss').locator('img')).toHaveCount(0);
  await expect(extras(page)).toHaveCount(bad.length + 1);
  await expect(extras(page).getByRole('link')).toHaveCount(0);
  expect(dialogs).toEqual([]);
});

test('only the English words are marked as English', async ({ page }) => {
  await asOwnerWith(page, [row('alpha', 'Alpha', '/alpha/')]);
  await page.goto('/es/');
  const alpha = card(page, 'alpha');
  await expect(alpha.getByText('Private', { exact: true })).toHaveAttribute('lang', 'en');
  await expect(alpha.getByText('Open', { exact: true })).toHaveAttribute('lang', 'en');
  await expect(alpha.getByRole('img')).toHaveAttribute('lang', 'en');
  // The frame's visible words and everything from the database keep the page's language.
  await expect(alpha.getByRole('img').locator('span')).toHaveAttribute('lang', 'es-CL');
  for (const part of ['.status', 'h3', '.summary'])
    expect(await alpha.locator(part).evaluate((el) => el.closest('[lang]')!.getAttribute('lang'))).toBe(
      'es-CL',
    );
  await expect(card(page, 'agricultura').getByText('Abrir', { exact: true })).not.toHaveAttribute('lang');
});

test('says so when the private part cannot be downloaded', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await asOwnerWith(page, []);
  await page.route('**/_astro/projects-owner*.js', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('#projects').getByRole('status')).toHaveText("Couldn't load private projects");
  await expect(page.locator('#projects [data-project]')).toHaveCount(5);
  expect(errors).toEqual([]);
});

test('the download error leaves with the owner', async ({ page, context }) => {
  await asOwnerWith(page, []);
  await page.route('**/_astro/projects-owner*.js', (route) => route.abort());
  await page.goto('/');
  const note = page.locator('#projects').getByRole('status');
  await expect(note).toHaveText("Couldn't load private projects");
  await context.setOffline(true);
  await page.locator('[data-owner-bar]').getByRole('button', { name: 'Sign out' }).click();
  await expect(note).toBeEmpty();
});

for (const count of [0, 1, 2]) {
  for (const width of [390, 900, 1360]) {
    test(`at ${width} px no row of cards has a hole, with ${count} private card(s)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await asOwnerWith(page, [row('alpha', 'Alpha'), row('beta', 'Beta')].slice(0, count));
      await page.goto('/');
      await expect(extras(page)).toHaveCount(count);
      const list = page.locator('#projects ul');
      await list.scrollIntoViewIfNeeded();
      await expect(list).toHaveAttribute('data-motion-state', 'done');
      // Layout boxes: a tilted or still-rising card does not move them.
      const rows = await list.evaluate((ul) => {
        const found = new Map<number, number[]>();
        for (const li of Array.from(ul.children) as HTMLElement[])
          found.set(li.offsetTop, [...(found.get(li.offsetTop) ?? []), li.offsetWidth]);
        return { width: ul.clientWidth, widths: [...found.values()] };
      });
      const gap = 32;
      for (const widths of rows.widths) {
        const filled = widths.reduce((a, b) => a + b, gap * (widths.length - 1));
        expect(Math.abs(filled - rows.width), JSON.stringify(rows)).toBeLessThan(3);
      }
    });
  }
}

test('on desktop one private card left over takes the row, its drawing beside the words', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 850 });
  await asOwnerWith(page, [row('alpha', 'Alpha')]);
  await page.goto('/');
  await expect(extras(page)).toHaveCount(1);
  const slot = (await extras(page).locator('.slot').boundingBox())!;
  const info = (await extras(page).locator('.info').boundingBox())!;
  expect(info.x).toBeGreaterThan(slot.x + slot.width);
  expect(slot.height).toBeLessThanOrEqual(360);
});

test('every public card has its picture and the mark of its line', async ({ page }) => {
  await page.goto('/es/');
  for (const [id, line, mark] of [
    ['agricultura', 'hike', 'Trekking'],
    ['saldo', 'hike', 'Trekking'],
    ['ai-designing', 'tennis', 'Tenis'],
    ['lucas', 'ski', 'Ski'],
    ['macropad', 'tennis', 'Tenis'],
  ]) {
    await expect(card(page, id)).toHaveAttribute('data-line', line);
    if (id === 'agricultura') await expect(card(page, id).locator('.slot svg')).toHaveCount(1);
    else {
      const shot = card(page, id).locator('.slot img');
      await expect(shot).toHaveAttribute('alt', /\S/);
      await shot.scrollIntoViewIfNeeded();
      await expect.poll(() => shot.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(900);
    }
    await expect(card(page, id).getByRole('img', { name: mark })).toHaveCount(1);
  }
});

test('a database error leaves the public cards and says so', async ({ page }) => {
  await asOwnerWith(page, { message: 'fault' }, 500);
  await page.goto('/');
  await expect(page.locator('#projects').getByRole('status')).toHaveText("Couldn't load private projects");
  await expect(page.locator('#projects').getByRole('status')).toHaveCSS('margin-top', '24px');
  await expect(page.locator('#projects [data-project]')).toHaveCount(5);
  await expect(card(page, 'lucas').locator('h3')).toHaveText('Lucas');
  await expect(card(page, 'agricultura').getByRole('link', { name: 'Open Agricultura' })).toBeVisible();
});

test('a forged session gets no private projects', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => r.url().includes('sitio_proyectos') && asked.push(r.url()));
  await asOwner(page, { verdict: false });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(card(page, 'agricultura').getByText('Private', { exact: true })).toBeAttached();
  await expect(card(page, 'agricultura').getByRole('link')).toHaveCount(0);
  await expect(extras(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('signing out leaves nothing owner-only behind', async ({ page }) => {
  await asOwnerWith(page, [row('alpha', 'Alpha')]);
  await page.goto('/');
  await expect(extras(page)).toHaveCount(1);
  const reloaded = page.waitForEvent('load');
  await page.locator('[data-owner-bar]').getByRole('button', { name: 'Sign out' }).click();
  await reloaded;
  await expect(card(page, 'agricultura').getByText('Private', { exact: true })).toBeAttached();
  await expect(card(page, 'agricultura').getByRole('link')).toHaveCount(0);
  await expect(extras(page)).toHaveCount(0);
});

for (const width of [320, 390, 900, 1360]) {
  test(`the section fits, has 44 px targets and passes axe at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await asOwnerWith(page, [row('alpha', 'Alpha', '/alpha/'), row('long', 'A'.repeat(60))]);
    await page.goto('/');
    await expect(extras(page)).toHaveCount(2);
    await page.locator('#projects').scrollIntoViewIfNeeded();
    for (const link of await page.locator('#projects a').all()) {
      await link.scrollIntoViewIfNeeded();
      const box = (await link.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    for (const item of await page.locator('#projects [data-project]').all()) {
      const box = (await item.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      const slot = (await item.locator('.slot').boundingBox())!;
      expect(slot.width / slot.height).toBeGreaterThan(1.7);
      expect(slot.height, 'a placeholder must not dominate its card').toBeLessThanOrEqual(360);
    }
    await expect(page.locator('#projects ul')).toHaveAttribute('data-motion-state', 'done');
    const { violations } = await new AxeBuilder({ page }).include('#projects').analyze();
    expect(violations).toEqual([]);
  });
}
