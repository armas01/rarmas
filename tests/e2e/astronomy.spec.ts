import { test, expect, type Page } from '@playwright/test';

const panel = (page: Page) => page.locator('#astronomy .visual');
const button = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true });

async function open(page: Page, path = '/') {
  await page.goto(`${path}#astronomy`);
  await expect(panel(page)).toHaveAttribute('data-live', '');
}

/** A constellation counts as drawn when every line is fully inked and its name is showing. */
async function expectDrawn(page: Page, name: string) {
  const el = button(page, name);
  await expect(el).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() =>
      el.locator('.lines line').evaluateAll((lines) =>
        lines.every((l) => {
          const s = getComputedStyle(l);
          return s.opacity === '1' && parseFloat(s.strokeDashoffset) === 0;
        }),
      ),
    )
    .toBe(true);
  await expect(el.locator('.name')).toHaveCSS('opacity', '1');
  await expect(panel(page).locator('button[aria-pressed="true"]')).toHaveCount(1);
}

test('the first constellation is drawn when the chapter comes into view', async ({ page }) => {
  await open(page);
  await expectDrawn(page, 'Southern Cross');
});

test('focusing Orion draws its lines and shows its name', async ({ page }) => {
  await open(page);
  await button(page, 'Orion').focus();
  await expectDrawn(page, 'Orion');
  await expect(button(page, 'Southern Cross').locator('.name')).toHaveCSS('opacity', '0');
});

test('the keyboard moves between constellations', async ({ page }) => {
  await open(page);
  await button(page, 'Orion').focus();
  await page.keyboard.press('Tab');
  await expect(panel(page).locator('button:focus-visible')).toHaveCount(1);
  await expect(panel(page).locator('button:focus')).toHaveAttribute('aria-pressed', 'true');
});

test('hovering draws a constellation', async ({ page }) => {
  await open(page);
  await button(page, 'Scorpius').hover();
  await expectDrawn(page, 'Scorpius');
});

test.describe('phone with touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('tapping Orion draws it', async ({ page }) => {
    await open(page);
    await button(page, 'Orion').tap();
    await expectDrawn(page, 'Orion');
  });

  for (const width of [320, 390])
    test(`the three targets fit at ${width}px without overlapping`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await open(page);
      const boxes = await panel(page)
        .getByRole('button')
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
      expect(boxes).toHaveLength(3);
      const outer = (await panel(page).boundingBox())!;
      boxes.forEach((b, i) => {
        expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
        expect(b.left).toBeGreaterThanOrEqual(outer.x);
        expect(b.right).toBeLessThanOrEqual(outer.x + outer.width);
        for (const o of boxes.slice(i + 1))
          expect(b.right <= o.left || o.right <= b.left || b.bottom <= o.top || o.bottom <= b.top).toBe(true);
      });
    });
});

test('Spanish names come from the content', async ({ page }) => {
  await open(page, '/es/');
  await expect(button(page, 'Cruz del Sur')).toBeVisible();
});

test.describe('no javascript', () => {
  test.use({ javaScriptEnabled: false });
  test('all three constellations are drawn and named', async ({ page }) => {
    await page.goto('/#astronomy');
    await expect(panel(page).locator('.name')).toHaveCount(3);
    for (const name of await panel(page).locator('.name').all()) await expect(name).toHaveCSS('opacity', '1');
    await expect(panel(page).locator('.lines line').first()).toHaveCSS('opacity', '1');
  });
});

test.describe('hero sky', () => {
  test('sits behind the heading and buttons, which stay clickable', async ({ page }) => {
    await page.goto('/');
    const sky = page.locator('#top canvas.sky');
    await expect(sky).toHaveAttribute('aria-hidden', 'true');
    await expect(sky).toHaveAttribute('data-running', 'true');
    expect(Number(await sky.getAttribute('data-stars'))).toBeLessThanOrEqual(220);
    await expect(page.locator('#top h1')).toBeVisible();
    for (const link of await page.locator('#top .actions a').all()) {
      await expect(link).toBeVisible();
      await link.click({ trial: true });
    }
    expect(await sky.evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth)).toBeLessThanOrEqual(2);
  });

  test('stops drawing off screen and starts again', async ({ page }) => {
    await page.goto('/');
    const sky = page.locator('#top canvas.sky');
    await expect(sky).toHaveAttribute('data-running', 'true');
    await page.locator('#contact').scrollIntoViewIfNeeded();
    await expect(sky).toHaveAttribute('data-running', 'false');
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(sky).toHaveAttribute('data-running', 'true');
  });
});
