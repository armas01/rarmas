// Sharing the Card from phone to phone. The system's own sharing is replaced by a stand-in.
import { devices, expect, test } from '@playwright/test';
import { asOwner } from './helpers/owner';

for (const [phone, device, width, offered] of [
  ['an iPhone', 'iPhone 14', 390, true],
  ['a small iPhone', 'iPhone 14', 320, true],
  ['an Android phone', 'Pixel 7', 390, false],
] as const)
  test(`on ${phone} AirDrop is ${offered ? 'offered, with only the link' : 'not offered'}`, async ({
    browser,
    baseURL,
  }) => {
    const { userAgent } = devices[device];
    const context = await browser.newContext({
      userAgent,
      viewport: { width, height: 700 },
      hasTouch: true,
      isMobile: true,
      locale: 'en-US',
      baseURL,
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const shared: ShareData[] = [];
      Object.assign(window, { shared });
      Object.defineProperty(navigator, 'canShare', { value: () => true });
      Object.defineProperty(navigator, 'share', {
        value: async (data: ShareData) => void shared.push(data),
      });
    });
    await asOwner(page);
    await page.goto('/card/');
    await page.locator('[data-share-open]').tap();
    await expect(page.locator('[data-share-native]')).toBeVisible();
    // No keyboard over the buttons until the field is tapped.
    await expect(page.locator('[data-share-event]')).not.toBeFocused();
    const airdrop = page.getByRole('button', { name: 'AirDrop' });
    if (!offered) {
      await expect(airdrop).toBeHidden();
      await expect(page.locator('#airdrop-hint')).toBeHidden();
    } else {
      await page.getByLabel('Where did you meet? (optional)').fill('BCG Finals');
      await expect(airdrop).toHaveAccessibleDescription(/hold the top of your iPhone close to theirs/);
      await airdrop.tap();
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { shared: ShareData[] }).shared))
        .toEqual([{ url: 'https://rarmas.cl/card/?met=BCG+Finals' }]);
      const sheet = (await page.locator('[data-share-sheet]').boundingBox())!;
      expect(sheet.x + sheet.width).toBeLessThanOrEqual(width);
    }
    await context.close();
  });

test('a tap on Share before its code arrives opens it as soon as it does', async ({ page }) => {
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route(/card-owner.*\.js/, async (route) => {
    await held;
    await route.continue();
  });
  await asOwner(page);
  await page.goto('/card/');
  const share = page.locator('[data-share-open]');
  await share.click();
  await expect(share).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('[data-share-sheet]')).toBeHidden();
  arrive();
  await expect(page.locator('[data-share-sheet]')).toBeVisible();
  await expect(share).not.toHaveAttribute('aria-busy');
  // Closed, it stays closed.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-share-sheet]')).toBeHidden();
});
