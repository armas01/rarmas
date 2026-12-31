import { test, expect, type Page, type Locator } from '@playwright/test';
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

  const open = async (page: Page, name: string) => {
    const stage = page.locator(`[data-demo="${name}"]`);
    await stage.scrollIntoViewIfNeeded();
    await expect(stage).toHaveAttribute('data-ready', '');
    return stage;
  };
  const press = async (control: Locator, key = 'Enter') => {
    await control.focus();
    await control.press(key);
  };
  /** What each demo must visibly do when driven from the keyboard, then do again. */
  const effects: Record<string, (stage: Locator, page: Page) => Promise<void>> = {
    'dark-mode-wipe': async (stage) => {
      const button = stage.locator('button');
      const face = stage.locator('.face').first();
      await press(button);
      await button.press('Enter'); // a quick second press must still show a change
      await expect(stage.locator('.face.next')).toBeVisible();
      await expect(face).toHaveClass(/dark/);
      await press(button);
      await expect(face).not.toHaveClass(/dark/);
    },
    'number-odometer': async (stage) => {
      const status = stage.getByRole('status');
      await press(stage.locator('button'));
      await expect(status).toHaveText(/^\$\d{4}$/);
      const first = await status.textContent();
      await press(stage.locator('button'));
      await expect(status).not.toHaveText(first!);
    },
    'text-decode': async (stage) => {
      for (let run = 0; run < 2; run++) {
        await press(stage.locator('button'));
        await expect(stage.locator('.noise').first()).toBeAttached();
        await expect(stage.locator('.noise')).toHaveCount(0);
        await expect(stage.locator('.word')).toHaveText('DECODED');
      }
    },
    'drag-lift': async (stage) => {
      const chip = stage.locator('.dm-chip');
      const note = stage.locator('p');
      await press(chip);
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      await chip.press('ArrowRight');
      await expect(note).toHaveText('Moved to place 2');
      await chip.press('Enter');
      await expect(chip).toHaveAttribute('aria-pressed', 'false');
      await expect(note).toHaveText('Dropped in place 2');
    },
    'avatar-fan-out': async (stage) => {
      const button = stage.locator('button');
      await button.focus();
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await button.press('Enter');
      await expect(button).toHaveAttribute('aria-expanded', 'false');
      await button.press('Enter');
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await button.hover();
      await button.click();
      await expect(button).toHaveAttribute('aria-expanded', 'true');
    },
    'toast-stack': async (stage) => {
      await press(stage.locator('button'));
      await expect(stage.locator('.note')).toHaveText(['Changes saved']);
      await press(stage.locator('button'));
      await expect(stage.locator('.note')).toHaveText(['Changes saved', 'Link copied']);
    },
    'swipe-actions': async (stage, page) => {
      const front = stage.locator('.front');
      for (const [tabs, result] of [
        [1, /^Archived/],
        [2, /^Deleted/],
      ] as const) {
        await press(front);
        await expect(front).toHaveAttribute('aria-expanded', 'true');
        for (let i = 0; i < tabs; i++) await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        await expect(stage.locator('p')).toHaveText(result);
        await expect(front).toHaveAttribute('aria-expanded', 'false');
        await expect(front).toBeFocused();
      }
    },
    'checkmark-draw': async (stage) => {
      for (let run = 0; run < 2; run++) {
        await press(stage.locator('button'));
        await expect(stage.getByRole('status')).toHaveText('Paid');
        expect(await stage.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBeGreaterThan(0);
        await expect.poll(() => stage.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
      }
    },
    'carousel-depth': async (stage) => {
      await press(stage.getByRole('button', { name: 'Next card' }));
      await expect(stage.getByRole('status')).toHaveText('2 / 5');
      await press(stage.getByRole('button', { name: 'Previous card' }));
      await expect(stage.getByRole('status')).toHaveText('1 / 5');
    },
    'delete-collapse': async (stage) => {
      const rows = stage.locator('li');
      const undo = stage.getByRole('button', { name: 'Undo all' });
      await expect(undo).toBeHidden();
      for (let run = 0; run < 2; run++) {
        await press(rows.first().locator('button'));
        await expect(rows).toHaveCount(2);
        await press(undo);
        await expect(rows).toHaveCount(3);
        await expect(undo).toBeHidden();
      }
    },
    'pulse-to-confirm': async (stage, page) => {
      for (let run = 0; run < 2; run++) {
        await page.evaluate(() => navigator.clipboard.writeText(''));
        await press(stage.locator('button'));
        await expect(stage.getByRole('status')).toHaveText('Link copied');
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
          'https://rarmas.cl/ai-designing/',
        );
      }
      await page.evaluate(() => (navigator.clipboard.writeText = () => Promise.reject(new Error('no'))));
      await press(stage.locator('button'));
      await expect(stage.getByRole('status')).toHaveText('Could not copy. Select the link.');
    },
    'expand-same-element': async (stage) => {
      const card = stage.locator('button');
      await press(card);
      await expect(card).toHaveAttribute('aria-expanded', 'true');
      await press(card);
      await expect(card).toHaveAttribute('aria-expanded', 'false');
    },
    'crossfade-icons-blur': async (stage) => {
      const button = stage.locator('button');
      await press(button);
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(stage.locator('svg').first()).toHaveClass('off');
      await press(button);
      await expect(button).toHaveAttribute('aria-pressed', 'false');
    },
    'rubber-band': async (stage) => {
      const view = stage.locator('.window');
      const x = () => stage.locator('ul').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
      await expect(view).toHaveCSS('touch-action', 'pan-y');
      await press(view, 'ArrowLeft'); // already at the start: it stretches and springs back
      await expect.poll(x, { intervals: [20] }).toBeGreaterThan(5);
      await expect.poll(x).toBe(0);
      await view.press('ArrowRight');
      await expect.poll(x).toBeLessThan(-50);
    },
    'reveal-masks': async (stage) => {
      for (let run = 0; run < 2; run++) {
        await press(stage.locator('button'));
        expect(await stage.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBeGreaterThan(0);
        await expect.poll(() => stage.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
      }
    },
    'stage-focus': async (stage) => {
      const plus = stage.locator('button').nth(1);
      await plus.focus();
      await expect(plus).toHaveClass(/on/);
      await plus.press('Enter');
      await expect(plus).toHaveAttribute('aria-pressed', 'true');
      await plus.press('Enter');
      await expect(plus).toHaveAttribute('aria-pressed', 'false');
    },
  };

  for (const [name, effect] of Object.entries(effects))
    test(`demo from the keyboard: ${name}`, async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.goto('/ai-designing/');
      await effect(await open(page, name), page);
    });

  test('every demo has a test', async ({ page }) => {
    await page.goto('/ai-designing/');
    const names = await page
      .locator('[data-demo]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-demo')!));
    expect(names.sort()).toEqual(Object.keys(effects).sort());
  });

  /** Why a focused control's ring cannot be seen, or null. */
  const ringProblem = (control: Locator) =>
    control.evaluate((el) => {
      const drawn = [el, ...el.querySelectorAll('*')].find((n) => {
        const s = getComputedStyle(n);
        return (
          (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) ||
          s.boxShadow.includes('rgb(61, 123, 255)')
        );
      });
      if (!drawn) return 'no ring';
      const style = getComputedStyle(drawn);
      const out =
        style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
      const r = drawn.getBoundingClientRect();
      for (let n: Element | null = drawn; n && !n.matches('[data-item]'); n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.clipPath !== 'none') return `clip-path on ${n.className}`;
        if (n === drawn || s.overflow === 'visible') continue;
        const c = n.getBoundingClientRect();
        if (
          r.left - out < c.left - 0.5 ||
          r.right + out > c.right + 0.5 ||
          r.top - out < c.top - 0.5 ||
          r.bottom + out > c.bottom + 0.5
        )
          return `cut by ${n.className || n.tagName}`;
      }
      return null;
    });

  test('a focused control in every demo shows a ring that is not clipped', async ({ page }) => {
    await page.goto('/ai-designing/');
    const problems: string[] = [];
    const names = await page
      .locator('[data-demo]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-demo')!));
    await page.keyboard.press('Tab'); // focus from here on counts as keyboard focus
    for (const name of names) {
      const stage = await open(page, name);
      if (name === 'swipe-actions') await press(stage.locator('.front'));
      if (name === 'delete-collapse') await press(stage.locator('li button').first());
      if (name === 'delete-collapse') await expect(stage.locator('li')).toHaveCount(2);
      const controls = stage.locator('button:visible, [tabindex="0"]');
      for (let i = 0; i < (await controls.count()); i++) {
        await controls.nth(i).focus();
        await page.waitForTimeout(700); // let slides and expansions settle
        const problem = await ringProblem(controls.nth(i));
        if (problem) problems.push(`${name} control ${i}: ${problem}`);
      }
    }
    expect(problems).toEqual([]);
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
