import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const trail = (page: Page) => page.locator('#projects .trail');
const pick = (page: Page, line: string) => page.locator(`#projects [data-pick="${line}"]`);
const card = (page: Page, id: string) => page.locator(`#projects [data-project="${id}"]`);
const offset = (page: Page, line: string) =>
  page
    .locator(`#projects [data-seg="${line}"] .draw`)
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).strokeDashoffset));
/** How solid the words of a card are. */
const solid = (page: Page, id: string) =>
  card(page, id)
    .locator('.info')
    .evaluate((el) => Number(getComputedStyle(el).opacity));

async function open(page: Page, path = '/') {
  await page.goto(path);
  await trail(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(trail(page)).toHaveAttribute('data-ready', '');
}

test('the ski line plays once in view, with nothing chosen', async ({ page }) => {
  await open(page);
  await expect.poll(() => offset(page, 'ski'), { intervals: [50] }).toBeGreaterThan(10);
  await expect.poll(() => offset(page, 'ski'), { timeout: 8000 }).toBe(0);
  for (const line of ['ski', 'tennis', 'hike'])
    await expect(pick(page, line)).toHaveAttribute('aria-pressed', 'false');
  for (const id of ['saldo', 'lucas', 'macropad']) expect(await solid(page, id)).toBe(1);
});

test('choosing a line draws it and points at its projects; choosing it again clears', async ({ page }) => {
  await open(page);
  const lines = {
    tennis: ['ai-designing', 'macropad'],
    hike: ['agricultura', 'saldo'],
    ski: ['lucas'],
  };
  const all = Object.values(lines).flat();
  for (const [line, own] of Object.entries(lines)) {
    await pick(page, line).click();
    for (const other of Object.keys(lines))
      await expect(pick(page, other)).toHaveAttribute('aria-pressed', String(other === line));
    await expect.poll(() => offset(page, line)).toBeGreaterThan(20);
    for (const id of all) await expect.poll(() => solid(page, id)).toBe(own.includes(id) ? 1 : 0.72);
    await expect.poll(() => offset(page, line), { timeout: 8000 }).toBe(0);
  }
  await pick(page, 'ski').click();
  await expect(pick(page, 'ski')).toHaveAttribute('aria-pressed', 'false');
  for (const id of all) await expect.poll(() => solid(page, id)).toBe(1);
});

test('a finished skier stays put when another line is picked', async ({ page }) => {
  await open(page);
  await expect.poll(() => offset(page, 'ski'), { intervals: [50] }).toBeGreaterThan(10);
  await expect.poll(() => offset(page, 'ski'), { timeout: 8000 }).toBe(0);
  const skier = page.locator('#projects [data-seg="ski"] [data-traveller]');
  const end = await skier.getAttribute('transform');
  await pick(page, 'tennis').click();
  expect(await skier.getAttribute('transform')).toBe(end);
});

test('the lines work from the keyboard, and a card stepped back stays usable', async ({ page }) => {
  await open(page);
  await pick(page, 'ski').focus();
  await page.keyboard.press('Enter');
  await expect(pick(page, 'ski')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => solid(page, 'ai-designing')).toBe(0.72);
  await card(page, 'ai-designing').getByRole('link').focus();
  await expect.poll(() => solid(page, 'ai-designing')).toBe(1);
  await card(page, 'ai-designing').getByRole('link').click();
  await expect(page).toHaveURL(/\/ai-designing\/$/);
});

test('a chosen line passes axe', async ({ page }) => {
  await open(page);
  await pick(page, 'ski').click();
  const list = page.locator('#projects ul');
  await list.scrollIntoViewIfNeeded();
  await expect(list).toHaveAttribute('data-motion-state', 'done');
  await expect.poll(() => solid(page, 'saldo')).toBe(0.72);
  const { violations } = await new AxeBuilder({ page }).include('#projects').analyze();
  expect(violations).toEqual([]);
});

for (const path of ['/', '/es/'])
  test(`on a 320 px phone the drawing slides to the chosen place on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page, path);
    const panel = page.locator('#projects [data-panorama]');
    for (const [line, part] of [
      ['ski', '.gate'],
      ['tennis', '.court'],
      ['hike', '.rock'],
    ]) {
      await pick(page, line).click();
      await expect
        .poll(async () => {
          const frame = (await panel.boundingBox())!;
          const place = (await panel.locator(part).boundingBox())!;
          return place.x >= frame.x - 2 && place.x + place.width <= frame.x + frame.width + 2;
        })
        .toBe(true);
      const box = (await pick(page, line).boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      // Big enough to see: the frame is nearly as tall as it is wide.
      const frame = (await panel.boundingBox())!;
      expect(frame.height).toBeGreaterThan(frame.width * 0.8);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the whole drawing and every line can be read, with no dead buttons', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#projects [data-seg]')).toHaveCount(3);
    for (const text of await page.locator('#projects .line :is(h3, p)').all())
      await expect(text).toBeVisible();
    await expect(page.locator('#projects [data-pick]')).toHaveCount(3);
    for (const button of await page.locator('#projects [data-pick]').all()) await expect(button).toBeHidden();
    // The old address of this drawing still lands here.
    await expect(page.locator('#projects #adventure')).toHaveCount(1);
  });
});
