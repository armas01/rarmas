import { test, expect, type Page } from '@playwright/test';

const section = (page: Page) => page.locator('#agents');
const sky = (page: Page) => page.locator('#agents .sky');
const ask = (page: Page, i: number) => section(page).locator('[data-ask]').nth(i);
const answer = (page: Page, i: number) => section(page).locator('.questions p').nth(i);
const LINKS = [
  [0, 2, 3],
  [5, 2],
  [4, 1, 2],
];

async function open(page: Page, path = '/') {
  await page.goto(path);
  await sky(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(sky(page).locator('[data-source][data-on]').first()).toBeAttached();
}

/** Which lines are fully drawn and which are gone: nothing in between. */
const drawn = (page: Page) =>
  sky(page)
    .locator('[data-line]')
    .evaluateAll((lines) =>
      lines.map((l) => {
        const s = getComputedStyle(l);
        if (s.opacity === '1' && ['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(s.transform)) return 'on';
        return s.opacity === '0' ? 'off' : 'moving';
      }),
    );
const only = (links: number[]) => Array.from({ length: 6 }, (_, i) => (links.includes(i) ? 'on' : 'off'));

async function expectChosen(page: Page, i: number) {
  for (const j of [0, 1, 2]) {
    await expect(ask(page, j)).toHaveAttribute('aria-pressed', String(i === j));
    await expect(answer(page, j)).toBeVisible({ visible: i === j });
  }
  await expect.poll(() => drawn(page)).toEqual(only(LINKS[i]));
}

test('the first question is drawn when the sky comes into view', async ({ page }) => {
  await open(page);
  await expectChosen(page, 0);
});

test('each question draws its own constellation, also when changed mid-way', async ({ page }) => {
  await open(page);
  for (const i of [1, 2, 0]) {
    await ask(page, i).click();
    await expectChosen(page, i);
  }
  await ask(page, 1).click();
  await page.waitForTimeout(100);
  await ask(page, 2).click();
  await expectChosen(page, 2);
});

test('the keyboard reaches and chooses a question, with a visible ring', async ({ page }) => {
  await open(page);
  await ask(page, 0).focus();
  await page.keyboard.press('Tab');
  await expect(ask(page, 1)).toBeFocused();
  await expect(ask(page, 1)).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expectChosen(page, 1);
});

test('the sky is named by the title and the old address lands on it', async ({ page }) => {
  await page.goto('/#astronomy');
  await expect(section(page)).toBeInViewport();
  await expect(page.getByRole('group', { name: 'Drawing lines between the stars' })).toContainText(
    'Knowledge MCP',
  );
});

test('on a wide screen the sky takes about 60% of the width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  expect((await sky(page).boundingBox())!.width / 1440).toBeGreaterThan(0.53);
});

for (const path of ['/', '/es/'])
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [900, 700],
    [1440, 900],
  ])
    test(`every star name stays apart and inside the sky at ${width}px on ${path}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, path);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(900);
      const crowded = await sky(page).evaluate((el) => {
        const outer = el.getBoundingClientRect();
        const gap = (a: DOMRect, b: DOMRect) =>
          Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom);
        const parts = [...el.querySelectorAll('.star')].map((star) => ({
          text: star.textContent!.trim(),
          name: star.querySelector('.name')!.getBoundingClientRect(),
          light: star.querySelector('.light')!.getBoundingClientRect(),
        }));
        const dome = el.querySelector('.observatory')!.getBoundingClientRect();
        return parts.flatMap((a, i) => {
          const found: string[] = [];
          const n = a.name;
          if (n.left < outer.left + 4 || n.right > outer.right - 4 || n.top < outer.top + 4)
            found.push(`${a.text}: outside`);
          if (gap(n, dome) < 4) found.push(`${a.text}: observatory`);
          parts.forEach((b, j) => {
            if (j === i) return;
            if (j > i && gap(n, b.name) < 8) found.push(`${a.text}: ${b.text}`);
            if (gap(n, b.light) < 6) found.push(`${a.text}: star of ${b.text}`);
          });
          return found;
        });
      });
      expect(crowded).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });

test.describe('phone with touch', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true });
  test('a tap chooses a question, and the targets are large enough', async ({ page }) => {
    await open(page, '/es/');
    await ask(page, 2).tap();
    await expectChosen(page, 2);
    for (const card of await section(page).locator('.questions li').all())
      expect((await card.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('no javascript', () => {
  test.use({ javaScriptEnabled: false });
  test('every line is drawn and every answer can be read', async ({ page }) => {
    await page.goto('/');
    expect(await drawn(page)).toEqual(only([0, 1, 2, 3, 4, 5]));
    for (const i of [0, 1, 2]) await expect(answer(page, i)).toBeVisible();
    await expect(section(page).locator('.hint')).toBeHidden();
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
