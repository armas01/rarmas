import { test, expect, type Page, type Locator } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import items from '../../src/content/ai-designing.json' with { type: 'json' };
import cfg from '../../src/data/privado.json' with { type: 'json' };
import { asOwner, reply } from './helpers/owner';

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

test.describe('owner checklist', () => {
  type Check = { proyecto: string; item: string; estado: string; nota: string };
  type Project = { id: string; nombre: string; url: string | null };

  /** A pretend database. `gate` can hold or fail writes. */
  async function database(page: Page, seed: { checks?: Check[]; projects?: Project[] } = {}) {
    const db = {
      projects: seed.projects ?? [
        { id: 'zeta', nombre: 'Zeta', url: null },
        { id: 'rarmas', nombre: 'rarmas.cl', url: 'https://rarmas.cl' },
        { id: 'alfa', nombre: 'Alfa', url: null },
      ],
      checks: seed.checks ?? [
        { proyecto: 'rarmas', item: 'unit-tests', estado: 'done', nota: '' },
        { proyecto: 'rarmas', item: 'fake-payment', estado: 'na', nota: '' },
        { proyecto: 'alfa', item: 'ci-cd', estado: 'done', nota: '' },
      ],
      writes: [] as Check[],
      added: [] as Project[],
      requests: 0,
      gate: undefined as undefined | ((write: Check, n: number) => Promise<number | void>),
      /** Holds or fails the answer to a read, which is taken from the data as it was when asked. */
      readGate: undefined as undefined | ((project: string) => Promise<number | void> | void),
      addGate: undefined as undefined | (() => Promise<number | void>),
      failReads: false,
    };
    await asOwner(page);
    await page.route(`${cfg.url}/rest/v1/sitio_proyectos*`, async (route) => {
      db.requests++;
      if (route.request().method() === 'POST') {
        const row = route.request().postDataJSON() as Project;
        const status = await db.addGate?.();
        if (status) return reply(route, { message: 'fault' }, status);
        db.added.push(row);
        db.projects.push(row);
        return reply(route, [], 201);
      }
      return db.failReads ? reply(route, { message: 'fault' }, 500) : reply(route, db.projects);
    });
    await page.route(`${cfg.url}/rest/v1/sitio_checks*`, async (route) => {
      db.requests++;
      const request = route.request();
      if (request.method() === 'POST') {
        const row = request.postDataJSON() as Check;
        db.writes.push(row);
        const status = await db.gate?.(row, db.writes.length);
        if (status) return reply(route, { message: 'fault' }, status);
        db.checks = db.checks.filter((c) => c.proyecto !== row.proyecto || c.item !== row.item);
        db.checks.push(row);
        return reply(route, [], 201);
      }
      const project = new URL(request.url()).searchParams.get('proyecto')!.slice(3);
      const answer = db.checks.filter((c) => c.proyecto === project);
      const status = await db.readGate?.(project);
      return status ? reply(route, { message: 'fault' }, status) : reply(route, answer);
    });
    return db;
  }

  const panel = (page: Page) => page.locator('[data-ck-panel]');
  const done = (page: Page) => page.locator('[data-ck-progress]');
  const entry = (page: Page, id: string) => page.locator(`[data-item="${id}"]`);
  const radio = (page: Page, id: string, name: string) => entry(page, id).getByRole('radio', { name });
  const say = (page: Page) => page.locator('[data-ck-say]');
  const ready = async (page: Page, path = '/ai-designing/') => {
    await page.goto(path);
    await expect(panel(page)).toHaveAttribute('data-state', 'ready');
  };
  const hold = () => {
    let release!: (status?: number) => void;
    const held = new Promise<number | void>((r) => (release = r));
    return { held, release };
  };

  const picker = (page: Page) => page.getByLabel('Project', { exact: true });
  const noteBox = (page: Page, id: string) => entry(page, id).getByRole('textbox', { name: 'Note' });
  const writeNote = async (page: Page, id: string, text: string) => {
    await entry(page, id).locator('.ck button', { hasText: /note/i }).first().click();
    await noteBox(page, id).fill(text);
    await entry(page, id).getByRole('button', { name: 'Save note' }).click();
  };

  for (const [when, leave] of [
    ['the project is switched', async (page: Page) => void (await picker(page).selectOption('alfa'))],
    ['the editor is closed', async (page: Page) => noteBox(page, 'ci-cd').press('Escape')],
    [
      'Save is pressed again',
      async (page: Page) => entry(page, 'ci-cd').getByRole('button', { name: 'Save note' }).click(),
    ],
  ] as const)
    test(`a note that fails to save survives when ${when}`, async ({ page }) => {
      const db = await database(page);
      const { held, release } = hold();
      db.gate = () => held;
      await ready(page);
      await writeNote(page, 'ci-cd', 'do not lose me');
      await leave(page);
      release(500);
      await expect(say(page)).toHaveText('Not saved: CI/CD (rarmas.cl). Your text is still here.');
      await picker(page).selectOption('rarmas');
      await expect(panel(page)).toHaveAttribute('data-state', 'ready');
      await expect(noteBox(page, 'ci-cd')).toBeVisible();
      await expect(noteBox(page, 'ci-cd')).toHaveValue('do not lose me');
    });

  test('text not yet saved stays through a project change, until Cancel', async ({ page }) => {
    await database(page);
    await ready(page);
    await entry(page, 'ci-cd').getByRole('button', { name: 'Add note' }).click();
    await noteBox(page, 'ci-cd').fill('half written');
    await picker(page).selectOption('alfa');
    await expect(panel(page)).toHaveAttribute('data-state', 'ready');
    await expect(noteBox(page, 'ci-cd')).toBeHidden();
    await picker(page).selectOption('rarmas');
    await expect(noteBox(page, 'ci-cd')).toHaveValue('half written');
    await entry(page, 'ci-cd').getByRole('button', { name: 'Cancel' }).click();
    await entry(page, 'ci-cd').getByRole('button', { name: 'Add note' }).click();
    await expect(noteBox(page, 'ci-cd')).toHaveValue('');
  });

  for (const [outcome, status] of [
    ['fails', 500],
    ['succeeds', undefined],
  ] as const)
    test(`a status change while a note saves does not swallow the result when it ${outcome}`, async ({
      page,
    }) => {
      const db = await database(page);
      const { held, release } = hold();
      db.gate = async (_, n) => (n === 1 ? held : status);
      await ready(page);
      await writeNote(page, 'ci-cd', 'both');
      await radio(page, 'ci-cd', 'Done').check();
      release(status);
      if (status) {
        await expect(say(page)).toContainText('Your text is still here.');
        await expect(noteBox(page, 'ci-cd')).toHaveValue('both');
        await expect(radio(page, 'ci-cd', 'To do')).toBeChecked();
      } else {
        await expect(say(page)).toHaveText('Saved');
        await expect(noteBox(page, 'ci-cd')).toBeHidden();
        await expect(entry(page, 'ci-cd').locator('.ck-note')).toHaveText('both');
      }
    });

  test('a failed status change names the entry and project', async ({ page }) => {
    const db = await database(page);
    // Held until the tick is seen: the site undoes it as soon as the write fails.
    const { held, release } = hold();
    db.gate = () => held;
    await ready(page);
    await radio(page, 'ci-cd', 'Done').check();
    release(500);
    await expect(say(page)).toHaveText('Not saved: CI/CD (rarmas.cl). The change was undone.');
    await expect(radio(page, 'ci-cd', 'To do')).toBeChecked();
  });

  test('switching project keeps focus on the picker while it loads', async ({ page }) => {
    const db = await database(page);
    await ready(page);
    const { held, release } = hold();
    db.readGate = () => held;
    await picker(page).focus();
    await picker(page).selectOption('alfa');
    await expect(panel(page)).toHaveAttribute('aria-busy', 'true');
    await expect(picker(page)).toBeEnabled();
    await expect(picker(page)).toBeFocused();
    release();
    await expect(panel(page)).toHaveAttribute('data-state', 'ready');
    await expect(picker(page)).toBeFocused();
  });

  test('adding by keyboard never drops focus', async ({ page }) => {
    const db = await database(page);
    await ready(page);
    const insert = hold();
    const read = hold();
    db.addGate = () => insert.held;
    db.readGate = () => read.held;
    const add = page.getByRole('button', { name: 'Add project' });
    await add.press('Enter');
    await page.keyboard.type('New thing');
    const submit = page.locator('.ck-form button[type="submit"]');
    await submit.press('Enter');
    await expect(submit).toHaveText('Adding…');
    await expect(submit).toBeFocused();
    await submit.press('Enter');
    insert.release();
    await expect(panel(page)).toHaveAttribute('aria-busy', 'true');
    await expect(add).toBeFocused();
    read.release();
    await expect(panel(page)).toHaveAttribute('data-state', 'ready');
    await expect(add).toBeFocused();
    expect(db.added).toHaveLength(1);
  });

  for (const which of ['projects', 'checks'] as const)
    test(`Retry by keyboard keeps focus when the ${which} failed`, async ({ page }) => {
      const db = await database(page);
      if (which === 'projects') db.failReads = true;
      else db.readGate = async () => 500;
      await page.goto('/ai-designing/');
      const retry = page.getByRole('button', { name: 'Retry' });
      await expect(retry).toBeVisible();
      const { held, release } = hold();
      db.failReads = false;
      db.readGate = () => held;
      await retry.press('Enter');
      await expect(panel(page)).toHaveAttribute('aria-busy', 'true');
      expect(await page.evaluate(() => !!document.activeElement?.closest('[data-ck-panel]'))).toBe(true);
      release();
      await expect(panel(page)).toHaveAttribute('data-state', 'ready');
      await expect(picker(page)).toBeFocused();
    });

  test('a read that started before a write finished does not undo it', async ({ page }) => {
    const db = await database(page);
    await ready(page);
    const write = hold();
    db.gate = () => write.held;
    await radio(page, 'ci-cd', 'Done').check();
    await picker(page).selectOption('alfa');
    await expect(panel(page)).toHaveAttribute('data-state', 'ready');
    const read = hold();
    let asked = false;
    db.readGate = () => {
      asked = true; // the mock has taken its answer, without the write
      return read.held;
    };
    await picker(page).selectOption('rarmas');
    await expect.poll(() => asked).toBe(true);
    write.release();
    await expect(say(page)).toHaveText('Saved');
    read.release();
    await expect(panel(page)).toHaveAttribute('data-state', 'ready');
    await expect(radio(page, 'ci-cd', 'Done')).toBeChecked();
  });

  test('a project that cannot load releases "Only pending" and does not trap the picker', async ({
    page,
  }) => {
    const db = await database(page);
    await ready(page);
    await page.getByRole('button', { name: 'Only pending' }).click();
    db.readGate = async (project) => (project === 'alfa' ? 500 : undefined);
    await picker(page).selectOption('alfa');
    await expect(panel(page)).toHaveAttribute('data-state', 'error');
    await expect(page.locator('[data-item]:visible')).toHaveCount(102);
    await expect(page.locator('.ck-pending')).toHaveAttribute('aria-pressed', 'false');
    await expect(picker(page)).toBeEnabled();
    await picker(page).selectOption('rarmas');
    await expect(panel(page)).toHaveAttribute('data-state', 'ready');
  });

  test('"Only pending" brings back an entry whose change was undone', async ({ page }) => {
    const db = await database(page);
    await ready(page);
    const { held, release } = hold();
    db.gate = () => held;
    await page.getByRole('button', { name: 'Only pending' }).click();
    await radio(page, 'ci-cd', 'Done').check();
    await page.getByRole('searchbox').fill('CI/CD');
    await expect(entry(page, 'ci-cd')).toBeHidden();
    release(500);
    await expect(entry(page, 'ci-cd')).toBeVisible();
  });

  test('gives a different id to a different name that reads the same', async ({ page }) => {
    const db = await database(page, { projects: [{ id: 'c', nombre: 'C', url: null }] });
    await ready(page);
    await page.getByRole('button', { name: 'Add project' }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill('C++');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(picker(page)).toHaveValue('c-2');
    expect(db.added).toMatchObject([{ id: 'c-2', nombre: 'C++' }]);
  });

  for (const [outcome, status] of [
    ['succeeds', undefined],
    ['fails', 500],
  ] as const)
    test(`Cancel while adding leaves the project as it was when the insert ${outcome}`, async ({ page }) => {
      const db = await database(page);
      await ready(page);
      const { held, release } = hold();
      db.addGate = () => held;
      await page.getByRole('button', { name: 'Add project' }).click();
      await page.getByRole('textbox', { name: 'Name' }).fill('Later');
      await page.locator('.ck-form button[type="submit"]').click();
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      release(status);
      await expect(say(page)).toHaveText(status ? "Couldn't add Later. Try again." : 'Project added');
      await expect(picker(page)).toHaveValue('rarmas');
      await expect(picker(page).locator('option', { hasText: 'Later' })).toHaveCount(status ? 0 : 1);
    });

  test('a first project whose form was cancelled in flight is shown when it arrives', async ({ page }) => {
    const db = await database(page, { projects: [], checks: [] });
    await page.goto('/ai-designing/');
    await expect(panel(page)).toHaveAttribute('data-state', 'empty');
    const { held, release } = hold();
    db.addGate = () => held;
    await page.getByRole('button', { name: 'Add project' }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill('First');
    await page.locator('.ck-form button[type="submit"]').click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    release();
    await expect(panel(page)).toHaveAttribute('data-state', 'ready');
    await expect(picker(page)).toHaveValue('first');
    await expect(picker(page)).toBeEnabled();
  });

  test('text equal to the saved note is not called unsaved', async ({ page }) => {
    const db = await database(page, {
      checks: [{ proyecto: 'rarmas', item: 'ci-cd', estado: 'todo', nota: 'kept' }],
    });
    const { held, release } = hold();
    db.gate = () => held;
    await ready(page);
    await radio(page, 'ci-cd', 'Done').check();
    await entry(page, 'ci-cd').getByRole('button', { name: 'Edit note' }).click();
    await noteBox(page, 'ci-cd').fill('kept');
    await noteBox(page, 'ci-cd').press('Escape');
    await expect(entry(page, 'ci-cd').getByRole('button', { name: 'Edit note' })).toBeVisible();
    release();
  });

  test('a saved note closes its editor even if the status behind it fails', async ({ page }) => {
    const db = await database(page);
    const { held, release } = hold();
    db.gate = async (_, n) => (n === 1 ? held : 500);
    await ready(page);
    await writeNote(page, 'ci-cd', 'saved anyway');
    await radio(page, 'ci-cd', 'Done').check();
    release();
    await expect(say(page)).toContainText('The change was undone.');
    await expect(noteBox(page, 'ci-cd')).toBeHidden();
    await expect(entry(page, 'ci-cd').locator('.ck-note')).toHaveText('saved anyway');
  });

  for (const [path, width, owner] of [
    ['/ai-designing/', 320, false],
    ['/es/ai-designing/', 320, false],
    ['/ai-designing/', 390, true],
    ['/ai-designing/', 320, true],
  ] as const)
    test(`the toolbar of ${path} stays slim at ${width} px, owner ${owner}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      if (owner) {
        await database(page);
        await ready(page, path);
      } else await page.goto(path);
      const toolbar = page.locator('[data-toolbar]');
      expect((await toolbar.boundingBox())!.height).toBeLessThanOrEqual(115);
      // Read in one go: the owner's panel above is still opening and moves the toolbar.
      const [input, count] = await toolbar.evaluate((el) =>
        ['input', '[data-count]'].map((part) => el.querySelector(part)!.getBoundingClientRect().toJSON()),
      );
      expect(input.height).toBeGreaterThanOrEqual(44);
      expect(input.width).toBeGreaterThanOrEqual(140);
      // The count shares the search box's line.
      expect(count.y).toBeGreaterThanOrEqual(input.y);
      expect(count.y + count.height).toBeLessThanOrEqual(input.y + input.height);
      expect(count.x + count.width).toBeLessThanOrEqual(width);
      if (!owner) return;
      await toolbar.locator('.filters').evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await expect(toolbar.getByRole('button', { name: 'Only pending' })).toBeInViewport();
    });

  test('says so when the checklist code cannot be downloaded', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await database(page);
    await page.route('**/_astro/checklist*.js', (route) => route.abort());
    await page.goto('/ai-designing/');
    await expect(page.locator('[data-checklist]')).toHaveText(
      "Couldn't load your checklist. Reload the page.",
    );
    expect(errors).toEqual([]);
  });

  test('a visitor requests neither the code nor the data', async ({ page }) => {
    const scripts: Promise<string>[] = [];
    const database: string[] = [];
    page.on('request', (r) => r.url().startsWith(cfg.url) && database.push(r.url()));
    page.on('response', (r) => {
      if (r.url().endsWith('.js')) scripts.push(r.text());
    });
    await page.goto('/ai-designing/', { waitUntil: 'networkidle' });
    expect((await Promise.all(scripts)).join('\n')).not.toMatch(/sitio_checks|sitio_proyectos/);
    expect(database).toEqual([]);
    await expect(page.locator('.ck')).toHaveCount(0);
  });

  test('shows the projects, rarmas first, and progress that ignores not applicable', async ({ page }) => {
    await database(page);
    await ready(page, '/es/ai-designing/');
    await expect(page.getByLabel('Project', { exact: true }).locator('option')).toHaveText([
      'rarmas.cl',
      'Alfa',
      'Zeta',
    ]);
    await expect(done(page)).toHaveText('1 of 65 done');
    await expect(page.locator('[data-ck-group="hacks"]')).toContainText('0 of 13');
    await expect(page.locator('[data-ck-group="must"]')).toContainText('1 of 40');
    await expect(radio(page, 'unit-tests', 'Done')).toBeChecked();
    await expect(radio(page, 'ci-cd', 'To do')).toBeChecked();
    await expect(page.locator('.ck')).toHaveCount(66);
    await expect(page.locator('[data-section="principles"] .ck')).toHaveCount(0);
  });

  test('shows a skeleton with disabled controls while loading', async ({ page }) => {
    await database(page);
    const { held, release } = hold();
    await page.route(`${cfg.url}/rest/v1/sitio_checks*`, async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto('/ai-designing/');
    await expect(panel(page)).toHaveAttribute('aria-busy', 'true');
    await expect(radio(page, 'unit-tests', 'Done')).toBeDisabled();
    release();
    await expect(radio(page, 'unit-tests', 'Done')).toBeEnabled();
    await expect(panel(page)).not.toHaveAttribute('aria-busy', 'true');
  });

  test('marks an entry Done at once, then saves it', async ({ page }) => {
    const db = await database(page);
    const { held, release } = hold();
    db.gate = () => held;
    await ready(page);
    await radio(page, 'ci-cd', 'Done').check();
    await expect(done(page)).toHaveText('2 of 65 done');
    await expect(entry(page, 'ci-cd').locator('.ck')).toHaveAttribute('data-estado', 'done');
    release();
    await expect(say(page)).toHaveText('Saved');
    expect(db.writes).toMatchObject([{ proyecto: 'rarmas', item: 'ci-cd', estado: 'done', nota: '' }]);
  });

  test('reverts the mark and says so when saving fails', async ({ page }) => {
    const db = await database(page);
    const { held, release } = hold();
    db.gate = () => held;
    await ready(page);
    await radio(page, 'ci-cd', 'Done').check();
    release(500);
    await expect(say(page)).toContainText('Not saved');
    await expect(radio(page, 'ci-cd', 'To do')).toBeChecked();
    await expect(done(page)).toHaveText('1 of 65 done');
  });

  for (const [name, first] of [
    ['succeeds', undefined],
    ['fails', 500],
  ] as const)
    test(`two quick changes end in the last one when the first ${name}`, async ({ page }) => {
      const db = await database(page);
      const { held, release } = hold();
      db.gate = async (_, n) => (n === 1 ? held : undefined);
      await ready(page);
      await radio(page, 'ci-cd', 'Done').check();
      await radio(page, 'ci-cd', 'N/A').check();
      // The second write waits for the first, so the database cannot apply them backwards.
      await page.waitForTimeout(300);
      expect(db.writes).toHaveLength(1);
      release(first);
      await expect.poll(() => db.writes.map((w) => w.estado)).toEqual(['done', 'na']);
      await expect(say(page)).toHaveText('Saved');
      await expect(radio(page, 'ci-cd', 'N/A')).toBeChecked();
      expect(db.checks.find((c) => c.item === 'ci-cd' && c.proyecto === 'rarmas')?.estado).toBe('na');
    });

  test('a note containing HTML shows as text', async ({ page }) => {
    const nota = '<img src=x onerror="window.hacked=1">';
    const db = await database(page, {
      projects: [{ id: 'rarmas', nombre: '<b>rarmas</b>', url: null }],
      checks: [{ proyecto: 'rarmas', item: 'ci-cd', estado: 'todo', nota }],
    });
    await ready(page);
    await expect(page.getByLabel('Project', { exact: true }).locator('option')).toHaveText(['<b>rarmas</b>']);
    await expect(entry(page, 'ci-cd').locator('.ck-note')).toHaveText(nota);
    await expect(page.locator('[data-library] img, [data-library] b:has-text("rarmas")')).toHaveCount(0);
    await entry(page, 'ci-cd').getByRole('button', { name: 'Edit note' }).click();
    const box = entry(page, 'ci-cd').getByRole('textbox', { name: 'Note' });
    await expect(box).toHaveValue(nota);
    await expect(box).toBeFocused();
    await box.fill('line <i>two</i>');
    await entry(page, 'ci-cd').getByRole('button', { name: 'Save note' }).click();
    await expect(entry(page, 'ci-cd').locator('.ck-note')).toHaveText('line <i>two</i>');
    expect(db.writes.at(-1)).toMatchObject({ estado: 'todo', nota: 'line <i>two</i>' });
    expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
  });

  test('keeps the typed note when saving it fails', async ({ page }) => {
    const db = await database(page);
    db.gate = async () => 500;
    await ready(page);
    await entry(page, 'ci-cd').getByRole('button', { name: 'Add note' }).click();
    const box = entry(page, 'ci-cd').getByRole('textbox', { name: 'Note' });
    await expect(box).toHaveAttribute('maxlength', '500');
    await box.fill('do not lose me');
    await entry(page, 'ci-cd').getByRole('button', { name: 'Save note' }).click();
    await expect(say(page)).toContainText('Not saved');
    await expect(box).toBeVisible();
    await expect(box).toHaveValue('do not lose me');
    await expect(entry(page, 'ci-cd').locator('.ck-note')).toBeHidden();
  });

  test('adds a project, with inline validation', async ({ page }) => {
    const db = await database(page);
    await ready(page);
    await page.getByRole('button', { name: 'Add project' }).click();
    const name = page.getByRole('textbox', { name: 'Name' });
    const link = page.getByRole('textbox', { name: 'Link (optional)' });
    const add = page.getByRole('button', { name: 'Add', exact: true });
    const error = page.locator('[data-ck-form-error]');
    await expect(name).toBeFocused();
    await add.click();
    await expect(error).toHaveText('Give the project a name.');
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await name.fill('Alfa');
    await add.click();
    await expect(error).toHaveText('A project with that name already exists.');
    await name.fill('Mi Página Ñandú');
    await link.fill('javascript:alert(1)');
    await add.click();
    await expect(error).toContainText('https://');
    await expect(link).toHaveAttribute('aria-invalid', 'true');
    expect(db.added).toEqual([]);
    await link.fill('https://example.test/x');
    await add.click();
    await expect(say(page)).toHaveText('Project added');
    expect(db.added).toEqual([
      { id: 'mi-pagina-nandu', nombre: 'Mi Página Ñandú', url: 'https://example.test/x' },
    ]);
    await expect(page.getByLabel('Project', { exact: true })).toHaveValue('mi-pagina-nandu');
    await expect(done(page)).toHaveText('0 of 66 done');
    await expect(name).toBeHidden();
  });

  test('switches project and remembers it on this device', async ({ page }) => {
    await database(page);
    await ready(page);
    await page.getByLabel('Project', { exact: true }).selectOption('alfa');
    await expect(radio(page, 'ci-cd', 'Done')).toBeChecked();
    await expect(radio(page, 'unit-tests', 'To do')).toBeChecked();
    await expect(done(page)).toHaveText('1 of 66 done');
    await page.reload();
    await expect(page.getByLabel('Project', { exact: true })).toHaveValue('alfa');
  });

  test('"Only pending" hides what is done or not applicable, and Clear resets it', async ({ page }) => {
    await database(page);
    await ready(page);
    const only = page.getByRole('button', { name: 'Only pending' });
    await only.click();
    await expect(only).toHaveAttribute('aria-pressed', 'true');
    await expect(visible(page)).toHaveCount(64);
    await expect(page.locator('[data-count]')).toHaveText('64 of 102 entries');
    await expect(entry(page, 'unit-tests')).toBeHidden();
    // What was just marked stays under the finger until the filter is applied again.
    await radio(page, 'ci-cd', 'Done').check();
    await expect(entry(page, 'ci-cd')).toBeVisible();
    await page.getByRole('searchbox').fill('zzzzqq');
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(only).toHaveAttribute('aria-pressed', 'false');
    await expect(visible(page)).toHaveCount(102);
  });

  test('says when it cannot load, and retries', async ({ page }) => {
    const db = await database(page);
    db.failReads = true;
    await page.goto('/ai-designing/');
    await expect(panel(page)).toHaveAttribute('data-state', 'error');
    await expect(panel(page)).toContainText("Couldn't load your checklist.");
    await expect(page.locator('.ck:visible')).toHaveCount(0);
    db.failReads = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(panel(page)).toHaveAttribute('data-state', 'ready');
  });

  test('everything private leaves the page on sign-out', async ({ page, context }) => {
    await database(page);
    await ready(page);
    await page.getByRole('button', { name: 'Only pending' }).click();
    // Offline there is no reload to hide behind.
    await context.setOffline(true);
    await page.locator('[data-owner-bar]').getByRole('button', { name: 'Sign out' }).click();
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator('.ck, .ck-pending, [data-ck-say]')).toHaveCount(0);
    await expect(page.locator('[data-checklist]')).toBeEmpty();
    await expect(visible(page)).toHaveCount(102);
    expect(await page.content()).not.toContain('Zeta');
  });

  for (const [width, height] of [
    [1360, 850],
    [320, 568],
  ])
    test(`owner view is accessible, fits and has 44 px targets at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await database(page, {
        checks: [{ proyecto: 'rarmas', item: 'ci-cd', estado: 'done', nota: 'GitHub Actions' }],
      });
      await ready(page);
      await page.getByRole('button', { name: 'Add project' }).click();
      await entry(page, 'ci-cd').getByRole('button', { name: 'Edit note' }).click();
      await page.waitForTimeout(800);
      const small = await page
        .locator(
          '.ck-panel :is(button, select, input):visible, .ck :is(button, textarea, .ck-choice):visible, .ck-pending',
        )
        .evaluateAll((els) =>
          els
            .map((el) => ({ el, r: el.getBoundingClientRect() }))
            .filter(({ r }) => r.height < 43.5 || r.width < 43.5)
            .map(({ el, r }) => `${el.className || el.tagName} ${r.width}x${r.height}`),
        );
      expect(small).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.evaluate(() => window.scrollTo(0, 0));
      const { violations } = await new AxeBuilder({ page })
        // The navbar's logo link loses its name under 400 px, on every page (Navbar.astro).
        .exclude('.nav-brand')
        .analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
    });
});
