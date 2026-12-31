import { test, expect, type Locator, type Page } from '@playwright/test';

const panel = (page: Page) => page.locator('#astronomy .visual');
const button = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true });

async function open(page: Page, path = '/') {
  await page.goto(`${path}#astronomy`);
  await expect(panel(page)).toHaveAttribute('data-live', '');
}

const opacity = (l: Locator) => l.evaluate((el) => Number(getComputedStyle(el).opacity));

/** A constellation counts as drawn when every line is fully inked and its name is bright. */
async function expectDrawn(page: Page, name: string) {
  const el = button(page, name);
  await expect(el).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() =>
      el.locator('.lines line').evaluateAll((lines) =>
        lines.every((l) => {
          const s = getComputedStyle(l);
          return s.opacity === '1' && ['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(s.transform);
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
  await expect.poll(() => opacity(button(page, 'Southern Cross').locator('.name'))).toBeLessThan(0.8);
});

test('the keyboard moves between constellations', async ({ page }) => {
  await open(page);
  await button(page, 'Orion').focus();
  await page.keyboard.press('Tab');
  await expect(panel(page).locator('button:focus-visible')).toHaveCount(1);
  await expect(panel(page).locator('button:focus')).toHaveAttribute('aria-pressed', 'true');
});

test('the tab order follows the screen, left to right', async ({ page }) => {
  await open(page);
  const lefts = await panel(page)
    .getByRole('button')
    .evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label'), e.getBoundingClientRect().left]));
  expect(lefts.map(([name]) => name)).toEqual(['Orion', 'Southern Cross', 'Scorpius']);
  expect([...lefts].sort((a, b) => Number(a[1]) - Number(b[1]))).toEqual(lefts);
});

test('unselected constellations stay recognisable: faint lines and a dim name', async ({ page }) => {
  await open(page);
  await expectDrawn(page, 'Southern Cross');
  for (const name of ['Orion', 'Scorpius']) {
    const el = button(page, name);
    await expect.poll(() => opacity(el.locator('.name'))).toBeGreaterThan(0.4);
    expect(await opacity(el.locator('.name'))).toBeLessThan(0.8);
    await expect(el.locator('.name')).toHaveAttribute('aria-hidden', 'true');
    expect(await opacity(el.locator('.guide'))).toBeGreaterThan(0.1);
    expect(await opacity(el.locator('.guide'))).toBeLessThan(0.45);
  }
});

for (const [width, height] of [
  [1360, 850],
  [768, 1000],
  [390, 844],
  [320, 568],
])
  test(`figure lines are 1.75 to 2 px on screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const stroke = (selector: string) =>
      panel(page)
        .locator(selector)
        .first()
        .evaluate((el) => {
          const s = getComputedStyle(el);
          return { width: parseFloat(s.strokeWidth), effect: s.getPropertyValue('vector-effect') };
        });
    const line = await stroke('.lines line');
    expect(line.effect).toBe('non-scaling-stroke');
    expect(line.width).toBeGreaterThanOrEqual(1.75);
    expect(line.width).toBeLessThanOrEqual(2);
    for (const scenery of ['.scene .rim', '.observatory .draw'])
      expect(line.width).toBeGreaterThanOrEqual((await stroke(scenery)).width);
  });

for (const path of ['/', '/es/'])
  test(`names keep apart at 320px on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page, path);
    await page.evaluate(() => document.fonts.ready);
    const boxes = await panel(page)
      .locator('.name')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    const outer = (await panel(page).boundingBox())!;
    // Nor may a name crowd a star of a neighbouring figure
    const crowded = await panel(page).evaluate((el) =>
      [...el.querySelectorAll('.name')].flatMap((name) => {
        const n = name.getBoundingClientRect();
        return [...el.querySelectorAll('.core')]
          .filter((c) => c.closest('button') !== name.closest('button'))
          .filter((c) => {
            const s = c.getBoundingClientRect();
            return Math.max(s.left - n.right, n.left - s.right, s.top - n.bottom, n.top - s.bottom) < 6;
          })
          .map((c) => `${name.textContent}: ${c.parentElement!.getAttribute('data-star')}`);
      }),
    );
    expect(crowded).toEqual([]);
    boxes.forEach((a, i) => {
      expect(a.left).toBeGreaterThanOrEqual(outer.x + 4);
      expect(a.right).toBeLessThanOrEqual(outer.x + outer.width - 4);
      for (const b of boxes.slice(i + 1)) {
        const apartX = Math.max(b.left - a.right, a.left - b.right);
        const apartY = Math.max(b.top - a.bottom, a.top - b.bottom);
        expect(Math.max(apartX, apartY)).toBeGreaterThanOrEqual(8);
      }
    });
  });

test('loading the script does not fade the static figures out', async ({ page }) => {
  await page.addInitScript(() => {
    new MutationObserver((records, observer) => {
      const el = records.find((r) => (r.target as Element).hasAttribute('data-live'))?.target as Element;
      if (!el) return;
      observer.disconnect();
      const line = el.querySelector('.lines line')!;
      (window as unknown as { atLoad: string }).atLoad = getComputedStyle(line).opacity;
    }).observe(document, { subtree: true, attributeFilter: ['data-live'] });
  });
  await open(page);
  expect(await page.evaluate(() => (window as unknown as { atLoad: string }).atLoad)).toBe('0');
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
    const sky = page.locator('[data-backdrop] canvas.sky');
    await expect(page.locator('[data-backdrop]')).toHaveAttribute('aria-hidden', 'true');
    await expect(sky).toHaveAttribute('data-running', 'true');
    expect(Number(await sky.getAttribute('data-stars'))).toBeLessThanOrEqual(220);
    await expect(page.locator('#top h1')).toBeVisible();
    for (const link of await page.locator('#top .actions a').all()) {
      await expect(link).toBeVisible();
      await link.click({ trial: true });
    }
    expect(await sky.evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth)).toBeLessThanOrEqual(2);
  });

  test('follows a pixel-ratio change that comes without a resize', async ({ page }) => {
    await page.goto('/');
    const sky = page.locator('[data-backdrop] canvas.sky');
    await expect(sky).toHaveAttribute('data-running', 'true');
    const ratio = () => sky.evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth);
    expect(await ratio()).toBeCloseTo(1, 1);
    const cdp = await page.context().newCDPSession(page);
    const { width, height } = page.viewportSize()!;
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await expect.poll(ratio).toBeCloseTo(2, 1);
  });

  test('holds still where the sky is not the subject, and starts again', async ({ page }) => {
    await page.goto('/');
    const sky = page.locator('[data-backdrop] canvas.sky');
    await expect(sky).toHaveAttribute('data-running', 'true');
    await page.locator('#contact').scrollIntoViewIfNeeded();
    await expect(sky).toHaveAttribute('data-running', 'false');
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(sky).toHaveAttribute('data-running', 'true');
  });
});
