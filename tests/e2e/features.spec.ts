import { test, expect, type Page } from '@playwright/test';

const show = (page: Page, id: string) =>
  page.evaluate(
    (id) => document.getElementById(id)!.scrollIntoView({ block: 'center', behavior: 'instant' }),
    id,
  );

test.describe('choices take turns', () => {
  for (const [id, choice] of [
    ['strategy', '[data-step]'],
    ['agents', '[data-ask]'],
  ])
    test(`${id} goes once round by itself and ends on the first`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.goto('/');
      const section = page.locator(`#${id}`);
      const pressed = (i: number) =>
        expect(section.locator(choice).nth(i)).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
      await show(page, id);
      await expect(section).toHaveAttribute('data-turns', '', { timeout: 15_000 });
      await pressed(1);
      await pressed(2);
      await pressed(0);
      await expect(section).not.toHaveAttribute('data-turns');
    });

  test('a visitor who picks one keeps it', async ({ page }) => {
    await page.goto('/');
    await show(page, 'strategy');
    const section = page.locator('#strategy');
    await expect(section).toHaveAttribute('data-turns', '', { timeout: 15_000 });
    await section.locator('[data-step]').nth(2).click();
    await expect(section).not.toHaveAttribute('data-turns');
    await page.waitForTimeout(6000);
    await expect(section.locator('[data-step]').nth(2)).toHaveAttribute('aria-pressed', 'true');
  });
});

for (const width of [390, 1280])
  test(`the posts sit in depth and turn both ways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await show(page, 'linkedin');
    const deck = page.locator('.carousel');
    await expect(deck).toHaveAttribute('data-ready', '');
    const cards = deck.locator('li');
    const size = (i: number) =>
      cards.nth(i).evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
    await expect.poll(() => size(0)).toBeGreaterThan(0.99);
    expect(await size(1)).toBeLessThan(0.9);
    await deck.getByRole('button', { name: 'Next post' }).click();
    await expect(deck.locator('[data-count]')).toHaveText(`2 / ${await cards.count()}`);
    await expect.poll(() => size(1)).toBeGreaterThan(0.99);
    const previous = deck.getByRole('button', { name: 'Previous post' });
    await previous.click();
    await expect(deck.locator('[data-count]')).toHaveText(/^1 /);
    // At the end it gives and comes back.
    await previous.click();
    await expect(deck).toHaveAttribute('data-pull', '');
    await expect(deck).not.toHaveAttribute('data-pull');
  });

test('a picture opens large, closes with Escape and gives the focus back', async ({ page }) => {
  await page.goto('/');
  await show(page, 'photos');
  const open = page.getByRole('button', { name: 'See it larger: Summit' });
  const large = page.locator('[data-large]');
  await expect(async () => {
    await open.press('Enter');
    await expect(large).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(large.getByText('Summit')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(large).toBeHidden();
  await expect(open).toBeFocused();
});

test('the year on the bike follows the road', async ({ page }) => {
  await page.goto('/');
  const year = () =>
    page
      .locator('[data-odometer] i')
      .evaluateAll((reels) => reels.map((r) => (r as HTMLElement).style.getPropertyValue('--d')).join(''));
  const to = (n: number) =>
    page.evaluate((n) => {
      const sign = document.querySelectorAll('#path ol > li')[n].querySelector('[data-sign]')!;
      window.scrollTo(0, sign.getBoundingClientRect().top + scrollY - innerHeight * 0.5);
    }, n);
  await to(1);
  await expect.poll(year).toBe('2022');
  await to(4);
  await expect.poll(year).toBe('2025');
  await to(0);
  await expect.poll(year).toBe('2021');
});
