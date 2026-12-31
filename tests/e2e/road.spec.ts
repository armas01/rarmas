import { test, expect, type Page } from '@playwright/test';

const trip = (page: Page) => page.locator('#path [data-motion="road"]');
const stops = (page: Page) => page.locator('#path ol > li');
const lit = (page: Page) => page.locator('#path ol > li[data-lit]');

async function open(page: Page, path = '/') {
  await page.goto(path);
  await trip(page).evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await expect(trip(page)).toHaveAttribute('data-ready', '');
}

/** Puts the sign of a stop at the given share of the screen height, from the top. */
const bring = (page: Page, i: number, share: number) =>
  stops(page)
    .nth(i)
    .evaluate((li, share) => {
      const sign = li.querySelector('[data-sign]')!.getBoundingClientRect();
      window.scrollTo({ top: sign.y + window.scrollY - window.innerHeight * share, behavior: 'instant' });
    }, share);

/** The bike's wheels on the road, down and across, in page pixels. */
const bikeAt = (page: Page) =>
  page.locator('[data-bike]').evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { x: box.x, y: box.y + window.scrollY };
  });

test('there are seven stops, oldest first, and the old addresses land here', async ({ page }) => {
  await page.goto('/');
  await expect(stops(page)).toHaveCount(7);
  await expect(stops(page).first()).toContainText('National #1 score');
  await expect(stops(page).last()).toContainText('Uber Eats');
  for (const id of ['timeline', 'motorcycling']) await expect(page.locator(`#path #${id}`)).toHaveCount(1);
});

test('the bike rides the road as the page scrolls and lights the stops behind it', async ({ page }) => {
  await open(page);
  await bring(page, 0, 0.9);
  await expect(lit(page)).toHaveCount(0);
  const start = await bikeAt(page);

  await bring(page, 3, 0.45);
  await expect(lit(page)).toHaveCount(4);
  await expect.poll(async () => (await bikeAt(page)).y).toBeGreaterThan(start.y + 500);

  await bring(page, 6, 0.2);
  await expect(lit(page)).toHaveCount(7);
  // It parks at today's sign.
  const sign = (await stops(page).last().locator('[data-sign]').boundingBox())!;
  const scrolled = await page.evaluate(() => window.scrollY);
  await expect.poll(async () => (await bikeAt(page)).y).toBeCloseTo(sign.y + scrolled + sign.height / 2, -1);

  await bring(page, 1, 0.45);
  await expect(lit(page)).toHaveCount(2);
});

for (const [width, height, path] of [
  [1440, 900, '/'],
  [800, 900, '/es/'],
  [390, 844, '/'],
  [320, 568, '/es/'],
] as const)
  test(`the bike stays on screen and off the words at ${width}px on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, path);
    for (let i = 0; i < 7; i++) {
      await bring(page, i, 0.55);
      await page.waitForTimeout(700);
      const bike = (await page.locator('[data-bike] svg').boundingBox())!;
      expect(bike.x).toBeGreaterThanOrEqual(0);
      expect(bike.x + bike.width).toBeLessThanOrEqual(width);
      const covered = await page.evaluate((bike) => {
        // The drawing's box has air around it.
        const [left, right] = [bike.x + 8, bike.x + bike.width - 8];
        const [top, bottom] = [bike.y + 8, bike.y + bike.height - 4];
        return Array.from(document.querySelectorAll('#path li :is(h3, .org, .text)')).flatMap((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return Array.from(range.getClientRects()).some(
            (r) => r.left < right && r.right > left && r.top < bottom && r.bottom > top,
          )
            ? [el.textContent]
            : [];
        });
      }, bike);
      expect(covered, `stop ${i}`).toEqual([]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });

test('the road is measured again when the window changes size', async ({ page }) => {
  await open(page);
  await bring(page, 6, 0.2);
  await expect(lit(page)).toHaveCount(7);
  await page.setViewportSize({ width: 390, height: 844 });
  await bring(page, 6, 0.2);
  await expect
    .poll(async () => {
      const sign = (await stops(page).last().locator('[data-sign]').boundingBox())!;
      const scrolled = await page.evaluate(() => window.scrollY);
      return Math.abs((await bikeAt(page)).y - (sign.y + scrolled + sign.height / 2));
    })
    .toBeLessThan(3);
  // Phones: the road hugs the left edge.
  expect((await bikeAt(page)).x).toBeLessThan(80);
});

test.describe('no javascript', () => {
  test.use({ javaScriptEnabled: false });
  test('the road is whole, every stop is lit and the bike is parked at today', async ({ page }) => {
    await page.goto('/');
    await expect(lit(page)).toHaveCount(7);
    for (const text of await stops(page).locator('.text').all()) await expect(text).toBeVisible();
    const last = stops(page).last();
    await expect(last.locator('[data-bike] svg')).toBeVisible();
    await expect(last.locator('.flag')).toBeVisible();
    await expect(page.locator('#path .lit').first()).toBeVisible();
  });
});
