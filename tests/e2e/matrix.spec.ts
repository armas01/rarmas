// Every public page: fits each width, no serious axe findings, a quiet console, and readable on a bad line.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const paths = [
  '/',
  '/es/',
  '/card/',
  '/ai-designing/',
  '/privacy/',
  '/es/card/',
  '/es/ai-designing/',
  '/es/privacy/',
];
const widths = [320, 390, 768, 1440];

function errorsOf(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

for (const path of paths) {
  test(`${path} fits every width with a quiet console`, async ({ page }) => {
    const errors = errorsOf(page);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      // Scrolled through, so that what loads late is measured too.
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForLoadState('networkidle');
      const wider = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(wider, `${width}px`).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });

  test(`${path} has nothing serious for axe`, async ({ page }) => {
    await page.goto(path);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    // Re-scanned until fades started by the scroll finish; a real violation still fails.
    await expect
      .poll(
        async () =>
          (await new AxeBuilder({ page }).analyze()).violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .map((v) => `${v.id}: ${v.nodes[0].target}`),
        { timeout: 20_000 },
      )
      .toEqual([]);
  });

  test(`${path} can be read on a slow line`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 400,
      downloadThroughput: (400 * 1000) / 8,
      uploadThroughput: (400 * 1000) / 8,
    });
    await page.goto(path, { waitUntil: 'commit' });
    const heading = page.locator('main h1');
    await expect(heading).toBeVisible({ timeout: 10_000 });
    await expect
      .poll(() => heading.evaluate((el) => el.checkVisibility({ opacityProperty: true })), {
        timeout: 10_000,
      })
      .toBe(true);
  });
}
