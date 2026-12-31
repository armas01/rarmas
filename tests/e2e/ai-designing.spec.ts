import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import items from '../../src/content/ai-designing.json' with { type: 'json' };

const visible = (page: Page) => page.locator('[data-item]:visible');

test.describe('library', () => {
  test('search narrows the list, updates the count and the URL', async ({ page }) => {
    await page.goto('/ai-designing/');
    await expect(visible(page)).toHaveCount(102);
    await page.getByRole('searchbox').fill('labor illusion');
    await expect(visible(page)).toHaveCount(1);
    await expect(page.locator('[data-count]')).toHaveText('1 of 102 entries');
    await expect(page).toHaveURL(/\?q=labor\+illusion$/);
    await page.getByRole('searchbox').fill('');
    await expect(page).toHaveURL(/\/ai-designing\/$/);
  });

  test('group filter updates the count, the URL and the pressed state', async ({ page }) => {
    await page.goto('/ai-designing/');
    const hacks = page.locator('button[data-group="hacks"]');
    await hacks.click();
    await expect(hacks).toHaveAttribute('aria-pressed', 'true');
    await expect(visible(page)).toHaveCount(14);
    await expect(page.locator('[data-count]')).toHaveText('14 of 102 entries');
    await expect(page).toHaveURL(/\?g=hacks$/);
    await page.locator('button[data-group=""]').click();
    await expect(visible(page)).toHaveCount(102);
    await expect(page).toHaveURL(/\/ai-designing\/$/);
  });

  test('restores the search and group from the URL, accents ignored', async ({ page }) => {
    await page.goto('/es/ai-designing/?q=ilusion&g=principles');
    await expect(page.getByRole('searchbox')).toHaveValue('ilusion');
    await expect(page.locator('button[data-group="principles"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(visible(page)).toHaveCount(1);
    await expect(visible(page)).toHaveAttribute('data-item', 'labor-illusion');
  });

  test('shows an empty state whose Clear button brings everything back', async ({ page }) => {
    await page.goto('/ai-designing/?g=safety');
    await page.getByRole('searchbox').fill('zzzzqq');
    await expect(visible(page)).toHaveCount(0);
    await expect(page.locator('[data-empty]')).toBeVisible();
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(visible(page)).toHaveCount(102);
    await expect(page.locator('[data-empty]')).toBeHidden();
    await expect(page.getByRole('searchbox')).toBeFocused();
    await expect(page).toHaveURL(/\/ai-designing\/$/);
  });

  test('visitors see no checklist, and the slot for it takes no space', async ({ page }) => {
    await page.goto('/ai-designing/');
    const slot = page.locator('[data-checklist]');
    await expect(slot).toBeEmpty();
    expect((await slot.boundingBox())?.height ?? 0).toBe(0);
  });

  test('has its own metadata and is in the sitemap', async ({ page, request }) => {
    await page.goto('/ai-designing/');
    await expect(page).toHaveTitle('AI Designing · Rodo Armas');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      /\/og\/ai-designing\.png$/,
    );
    await page.goto('/es/ai-designing/');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      /\/og\/ai-designing-es\.png$/,
    );
    const map = await (await request.get('/sitemap-0.xml')).text();
    expect(map).toContain('https://rarmas.cl/ai-designing/');
    expect(map).toContain('https://rarmas.cl/es/ai-designing/');
  });

  test('loads no demo code until a demo is near the screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 400 });
    await page.goto('/ai-designing/?g=must');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-demo][data-ready]')).toHaveCount(0);
  });

  test('every demo runs from the keyboard, twice', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/ai-designing/');
    const stages = page.locator('[data-demo]');
    await expect(stages).toHaveCount(16);
    for (const stage of await stages.all()) {
      const name = await stage.getAttribute('data-demo');
      await stage.scrollIntoViewIfNeeded();
      await expect(stage, name!).toHaveAttribute('data-ready', '');
      const control = stage.locator('[data-run]').first();
      for (let run = 0; run < 2; run++) {
        // A demo may move its trigger (e.g. the deleted row); focus whatever now carries it.
        await control.focus();
        await stage.evaluate((el) => {
          el.dataset.mutations = '0';
          new MutationObserver((list, mo) => {
            if (list.every((m) => m.target === el)) return;
            el.dataset.mutations = String(list.length);
            mo.disconnect();
          }).observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
        });
        await page.keyboard.press((await control.getAttribute('data-key')) ?? 'Enter');
        await expect.poll(() => stage.getAttribute('data-mutations'), { message: name! }).not.toBe('0');
      }
    }
  });

  for (const path of ['/ai-designing/', '/es/ai-designing/']) {
    test(`no accessibility violations on ${path}`, async ({ page }) => {
      await page.goto(path);
      for (const stage of await page.locator('[data-demo]').all()) {
        await stage.scrollIntoViewIfNeeded();
        await expect(stage).toHaveAttribute('data-ready', '');
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(1500);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
    });

    test(`fits a 320 px phone on ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      for (const stage of await page.locator('[data-demo]').all()) {
        await stage.scrollIntoViewIfNeeded();
        await expect(stage).toHaveAttribute('data-ready', '');
        expect(
          await stage.evaluate((el) => el.scrollWidth <= el.clientWidth),
          (await stage.getAttribute('data-demo'))!,
        ).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      for (const button of await page.locator('[data-toolbar] button:visible').all())
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    });
  }
});

test.describe('without javascript', () => {
  test.use({ javaScriptEnabled: false });
  test('all 102 titles are there', async ({ page }) => {
    for (const [path, locale] of [
      ['/ai-designing/', 'en'],
      ['/es/ai-designing/', 'es'],
    ] as const) {
      await page.goto(path);
      await expect(page.locator('[data-item] h3')).toHaveText(items.map((i) => i.title[locale]));
      await expect(page.locator('[data-item]').first()).toBeVisible();
      await expect(page.getByRole('searchbox')).toBeHidden();
    }
  });
});
