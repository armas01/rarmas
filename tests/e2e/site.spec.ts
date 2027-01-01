import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const sections = ['strategy', 'agents', 'path', 'projects', 'photos'];
const top = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);

for (const path of ['/', '/es/']) {
  test(`nav links land each section below the navbar on ${path}`, async ({ page }) => {
    await page.goto(path);
    for (const id of sections) {
      await page.locator(`header .nav-links a[href="#${id}"]`).click();
      await expect
        .poll(
          async () => {
            const navBottom = await page
              .locator('header[data-nav]')
              .evaluate((el) => el.getBoundingClientRect().bottom);
            const y = await top(page, id);
            return y >= navBottom - 2 && y < 400;
          },
          { message: id, timeout: 12_000 },
        )
        .toBe(true);
    }
  });

  test(`a direct address lands on each section of ${path}`, async ({ page }) => {
    for (const id of sections) {
      // A fresh page: a new # alone would race the end of the last smooth scroll.
      await page.goto('about:blank');
      await page.goto(`${path}#${id}`);
      await expect.poll(() => top(page, id), { message: id }).toBeCloseTo(88, -1);
      // Still there once everything near it has loaded.
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(300);
      expect(await top(page, id), `${id} later`).toBeCloseTo(88, -1);
    }
  });

  for (const [alias, id] of [
    ['work', 'strategy'],
    ['photography', 'strategy'],
    ['astronomy', 'agents'],
    ['timeline', 'path'],
    ['motorcycling', 'path'],
    ['adventure', 'projects'],
    ['beyond', 'photos'],
  ])
    test(`former address ${path}#${alias} lands on #${id}`, async ({ page }) => {
      await page.goto(`${path}#${alias}`);
      await page.waitForLoadState('networkidle');
      await expect.poll(() => top(page, id)).toBeCloseTo(88, -1);
    });
}

test('mobile menu: open, trap, Esc, closes on widen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const toggle = page.locator('.nav-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#mobile-menu')).toBeVisible();
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('header'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await toggle.click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('html')).not.toHaveClass(/menu-open/);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('every section heading becomes visible', async ({ page }) => {
    await page.goto('/');
    for (const h of await page.locator('main h1, main h2').all()) {
      await h.scrollIntoViewIfNeeded();
      await expect(h).toBeVisible();
      await expect
        .poll(async () => Number(await h.evaluate((el) => getComputedStyle(el).opacity)), {
          timeout: 12_000,
        })
        .toBe(1);
    }
  });
  // RESPECT_REDUCED_MOTION is false (owner's choice): the OS setting is ignored
  test('plays the full animations even when the OS asks for reduced motion', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).not.toHaveClass(/reduced-motion/);
    await expect(page.locator('html')).toHaveClass(/lenis/);
    await expect
      .poll(() => page.evaluate(() => document.querySelectorAll('#top .word').length))
      .toBeGreaterThan(0);
  });
});

test.describe('no javascript', () => {
  test.use({ javaScriptEnabled: false });
  test('content is visible', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('#contact h2')).toBeVisible();
  });
});

test('content becomes visible if the motion bundle fails to load', async ({ page }) => {
  await page.route(/\/_astro\/.*\.js$/, (r) => r.abort());
  await page.goto('/');
  await page.waitForTimeout(3000);
  await expect(page.locator('html')).not.toHaveClass(/js-motion/);
  expect(Number(await page.locator('#strategy h2').evaluate((el) => getComputedStyle(el).opacity))).toBe(1);
});

test('no serious accessibility violations', async ({ page }) => {
  await page.goto('/');
  // Re-scan until fades triggered by the scroll finish; a persistent violation still fails
  await expect
    .poll(
      async () => {
        const results = await new AxeBuilder({ page }).analyze();
        return results.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${v.id}: ${v.nodes.length}`);
      },
      { timeout: 20_000 },
    )
    .toEqual([]);
});

test('view switch moves between the professional page and the card', async ({ page }) => {
  await page.goto('/');
  const sw = page.locator('header nav[aria-label="View"]');
  await expect(sw.getByRole('link')).toHaveCount(2);
  await expect(sw.locator('a[aria-current="page"]')).toHaveAttribute('aria-label', 'Professional');
  await expect(page.locator('[data-flip]')).toHaveCount(0);
  await sw.getByRole('link', { name: 'Card' }).click();
  await expect(page).toHaveURL(/\/card\/$/);
  await expect(sw.locator('a[aria-current="page"]')).toHaveAttribute('aria-label', 'Card');
  await expect(page.locator('[data-flip]')).toHaveCount(1);
  await expect(page.locator('#strategy')).toHaveCount(0);
});

for (const [from, to] of [
  ['', 'photos'],
  ['#life', 'photos'],
  ['#photography', 'strategy'],
  ['#making', 'robotics'],
  ['#sport', 'projects'],
  ['#adventure', 'projects'],
])
  for (const prefix of ['', '/es'])
    test(`old link ${prefix}/life/${from} lands on #${to}`, async ({ page }) => {
      await page.goto(`${prefix}/life/${from}`);
      await expect(page).toHaveURL(new RegExp(`:\\d+${prefix}/#${to}$`));
      await expect.poll(() => top(page, to)).toBeCloseTo(88, -1);
    });

test('photos and projects have no serious accessibility violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#photos li')).toHaveCount(6);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect
    .poll(
      async () => {
        const results = await new AxeBuilder({ page }).include('#photos').include('#projects').analyze();
        return results.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${v.id}: ${v.nodes.length}`);
      },
      { timeout: 20_000 },
    )
    .toEqual([]);
});

test('visitors see agricultura as private, with no link to it', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('[data-project="agricultura"]');
  await expect(card).toContainText('Private');
  await expect(card.getByRole('link')).toHaveCount(0);
});

test('the account button is in the bar on desktop and in the menu on phones', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('.nav-inner [data-account]')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.nav-inner [data-account]')).toBeHidden();
  await page.locator('.nav-toggle').click();
  await expect(page.locator('#mobile-menu [data-account]')).toBeVisible();
  await page.goto('/card/');
  await expect(page.locator('.nav-inner [data-account]')).toBeVisible();
});

for (const width of [390, 1280])
  test(`scrolling down shrinks the bar and never hides it, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const bar = page.locator('header[data-nav]');
    const inner = page.locator('header .nav-inner');
    const height = () => inner.evaluate((el) => el.getBoundingClientRect().height);
    await page.evaluate(() => window.scrollTo(0, 300));
    await expect(bar).toHaveAttribute('data-state', 'floating');
    await page.waitForTimeout(1300);
    const full = await height();
    await page.evaluate(() => window.scrollTo(0, 2500));
    await expect(bar).toHaveAttribute('data-small', '');
    await expect.poll(height).toBeLessThan(full - 4);
    await expect(inner).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => window.scrollTo(0, 2300));
    await expect(bar).not.toHaveAttribute('data-small');
    await expect.poll(height).toBeGreaterThan(full - 1);
  });

test('the bar never overflows from tablet to desktop widths', async ({ page }) => {
  for (const width of [768, 920, 1024, 1100, 1200, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/es/');
    for (const state of ['top', 'floating', 'small']) {
      if (state === 'floating') await page.evaluate(() => window.scrollTo(0, 300));
      if (state === 'small') await page.evaluate(() => window.scrollTo(0, 1200));
      const bar = page.locator('header[data-nav]');
      if (state === 'small') await expect(bar).toHaveAttribute('data-small', '');
      else await expect(bar).toHaveAttribute('data-state', state);
      // Polled: the bar animates between its two sizes
      await expect
        .poll(
          () =>
            page.locator('header .nav-inner').evaluate((bar) => {
              const box = bar.getBoundingClientRect();
              const items = [...bar.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width);
              const overlaps = items.some((r, i) => i > 0 && r.left < items[i - 1].right - 1);
              return !overlaps && items[0].left >= box.left && items[items.length - 1].right <= box.right;
            }),
          { message: `${width}px ${state}` },
        )
        .toBe(true);
    }
  }
});

for (const path of ['/', '/card/', '/es/', '/es/card/'])
  for (const [w, h] of [
    [390, 844],
    [360, 640],
    [320, 568],
    [1440, 900],
  ]) {
    test(`no horizontal overflow on ${path} at ${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(path);
      const { scrollW, clientW } = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }));
      expect(scrollW).toBeLessThanOrEqual(clientW);
    });
  }

test('structured data describes the person', async ({ page }) => {
  await page.goto('/');
  const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? '{}');
  expect(data['@type']).toBe('Person');
  expect(data.sameAs).toContain('https://www.instagram.com/rodo_armass/');
});

test('CV is downloadable', async ({ page }) => {
  const res = await page.request.get('/cv/Rodo-Armas-CV.pdf');
  expect(res.ok()).toBe(true);
  expect((await res.body()).subarray(0, 5).toString()).toBe('%PDF-');
});

test.describe('Spanish', () => {
  test('pages are in Spanish with hreflang and a switch back to English', async ({ page }) => {
    await page.goto('/es/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es-CL');
    await expect(page.locator('h1')).toHaveText('De una pregunta difícil a algo que funciona.');
    await expect(page.locator('link[hreflang="en"]')).toHaveAttribute('href', 'https://rarmas.cl/');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://rarmas.cl/og/pro-es.png',
    );
    await page.locator('.nav-inner [data-lang-switch="en"]').click();
    await expect(page).toHaveURL(/:\d+\/$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
  test('no serious accessibility violations on /es/', async ({ page }) => {
    await page.goto('/es/');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(1500);
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id),
    ).toEqual([]);
  });
});

test.describe('phone navbar', () => {
  for (const [w, h] of [
    [390, 844],
    [320, 568],
  ])
    for (const path of ['/', '/card/', '/es/card/'])
      test(`fits on one line at ${w}px on ${path}`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await page.goto(path);
        const box = await page.locator('header .nav-inner').boundingBox();
        expect(box!.height).toBeLessThanOrEqual(60);
        for (const sel of ['.nav-brand', '.view-switch', '.lang, .nav-toggle'])
          for (const el of await page.locator(`header .nav-inner ${sel}`).all()) {
            if (!(await el.isVisible())) continue;
            const b = (await el.boundingBox())!;
            expect(b.x).toBeGreaterThanOrEqual(0);
            expect(b.x + b.width).toBeLessThanOrEqual(w);
          }
      });
});

for (const [path, instagram] of [
  ['/', 'More on Instagram'],
  ['/es/', 'Más en Instagram'],
])
  test(`the gallery shows a described drawing in every frame on ${path}`, async ({ page }) => {
    await page.goto(path);
    const frames = page.locator('#photos li [role="img"]');
    await expect(frames).toHaveCount(6);
    for (const frame of await frames.all()) {
      await expect(frame).toHaveAttribute('aria-label', /\S/);
      await expect(frame.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    }
    await expect(page.locator('#photos').getByRole('link', { name: instagram })).toHaveAttribute(
      'href',
      'https://www.instagram.com/rodo_armass/',
    );
  });

for (const path of ['/', '/es/'])
  test(`gallery captions fit their frames at 320px on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(path);
    const captions = page.locator('#photos figcaption');
    await expect(captions).toHaveCount(6);
    const clipped = await captions.evaluateAll(
      (all) =>
        all.filter((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const text = range.getBoundingClientRect();
          const frame = el.parentElement!.getBoundingClientRect();
          return text.left < frame.left || text.right > frame.right || text.bottom > frame.bottom;
        }).length,
    );
    expect(clipped).toBe(0);
  });

test('a short screen can scroll the whole menu, starting below the bar', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await page.goto('/');
  await page.locator('.nav-toggle').click();
  const bar = (await page.locator('header .nav-inner').boundingBox())!;
  const first = page.locator('#mobile-menu a').first();
  await expect.poll(async () => (await first.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  await page.mouse.move(450, 400);
  await page.mouse.wheel(0, 2000);
  await expect(page.locator('.overlay-cta')).toBeInViewport({ ratio: 1 });
});

test('language links have touch targets of at least 44px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/card/');
  const lang = page.locator('.nav-inner .lang');
  const box = (await lang.boundingBox())!;
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  for (const [dx, dy] of [
    [0, -21],
    [0, 21],
    [-21, 0],
    [21, 0],
  ])
    expect(
      await lang.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), {
        x: centre.x + dx,
        y: centre.y + dy,
      }),
      `${dx},${dy}`,
    ).toBe(true);
  await page.goto('/');
  await page.locator('.nav-toggle').click();
  const menuLang = (await page.locator('.overlay-lang').boundingBox())!;
  expect(menuLang.height).toBeGreaterThanOrEqual(44);
  expect(menuLang.width).toBeGreaterThanOrEqual(44);
});

test("a section's picture stays drawn if its script fails to load", async ({ page }) => {
  await page.route(/\/_astro\/lens\..*\.js$/, (r) => r.abort());
  await page.goto('/');
  await page.locator('#strategy .visual').scrollIntoViewIfNeeded();
  await expect(page.locator('#strategy .visual')).toHaveAttribute('data-motion-state', 'done');
  await expect(page.locator('#strategy [data-sharp]')).toBeVisible();
  // No control that would do nothing.
  await expect(page.locator('#strategy input')).toBeHidden();
});

test('the Strategy visual is wider than its text on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const media = (await page.locator('#strategy .visual').boundingBox())!;
  const text = (await page.locator('#strategy .intro').boundingBox())!;
  expect(media.width / (media.width + text.width)).toBeCloseTo(0.6, 2);
  expect(media.x).toBeLessThan(text.x);
});

// ---------------------------------------------------------------- keyboard

const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';

for (const width of [768, 1280])
  test(`tabbing through the Professional page reaches every control in order at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.evaluate(() => {
      const seen: Element[] = [];
      Object.assign(window, { seen });
      document.addEventListener('focusin', (e) => seen.push(e.target as Element));
    });
    for (let i = 0; i < 120; i++) {
      await page.keyboard.press('Tab');
      await page.waitForTimeout(80); // a quick human, not a machine
      if (await page.evaluate(() => !!document.activeElement?.closest('footer .privacy'))) break;
    }
    const { reached, all } = await page.evaluate((selector) => {
      const name = (el: Element) =>
        `${el.closest('[id]')?.id ?? ''}:${el.tagName}:${(el.getAttribute('aria-label') ?? el.textContent)!.replace(/\s+/g, ' ').trim()}`;
      const controls = [...document.querySelectorAll<HTMLElement>(selector)].filter(
        (el) => el.tabIndex >= 0 && el.checkVisibility({ visibilityProperty: true }),
      );
      return {
        reached: (window as unknown as { seen: Element[] }).seen.map(name),
        all: controls.map(name),
      };
    }, FOCUSABLE);
    expect(all.join()).toContain('robotics:BUTTON:Close gripper');
    // The three lines take their names from the words beside them.
    expect(all.filter((name) => name.startsWith('projects:BUTTON:'))).toHaveLength(3);
    expect(all.join()).toContain('photos:A:More on Instagram');
    expect(reached).toEqual(all);
  });

/** Tabs `steps` times and lists the controls that got focus without a ring anyone can see. */
async function unringed(page: Page, steps: number) {
  const bad = new Set<string>();
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Tab');
    const found = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const ringed = (node: Element) => {
        const s = getComputedStyle(node);
        return (
          s.outlineStyle !== 'none' &&
          parseFloat(s.outlineWidth) >= 2 &&
          !/, 0\)$|^transparent$/.test(s.outlineColor)
        );
      };
      // Some controls draw the ring on a part of themselves, or on the label beside them.
      const ok =
        ringed(el) ||
        [...el.querySelectorAll('*')].some(ringed) ||
        (!!el.nextElementSibling && el.matches('input') && ringed(el.nextElementSibling));
      return ok ? null : `${el.tagName} ${el.className} ${el.textContent!.trim().slice(0, 30)}`;
    });
    if (found) bad.add(found);
  }
  return [...bad];
}

for (const path of ['/', '/card/', '/ai-designing/'])
  test(`every control shows a focus ring on ${path}`, async ({ page }) => {
    await page.goto(path);
    const steps = await page.locator(FOCUSABLE).count();
    expect(await unringed(page, steps + 2)).toEqual([]);
  });

test('the dialogs show a focus ring too', async ({ page }) => {
  await page.goto('/card/');
  await page.locator('[data-share-sheet]').evaluate((d: HTMLDialogElement) => d.showModal());
  expect(await unringed(page, 10)).toEqual([]);
  await page.keyboard.press('Escape');
  await page.goto('/');
  await page.locator('#contact a[href^="mailto:"]').click();
  expect(await unringed(page, 7)).toEqual([]);
});

// ---------------------------------------------------------------- final fixes

for (const prefix of ['', '/es'])
  test(`CV and privacy links on ${prefix}/card/ stay on this host`, async ({ page }) => {
    await page.goto(`${prefix}/card/`);
    await expect(page.locator('main .more a[href="/cv/Rodo-Armas-CV.pdf"]')).toBeVisible();
    await expect(page.locator(`main a[href="${prefix}/privacy/"]`)).toBeVisible();
    await page.goto(`${prefix}/`);
    await expect(page.locator('a[href="/cv/Rodo-Armas-CV.pdf"]')).toHaveCount(2);
  });

/** Whether a finger 21px from the middle, in any direction, still lands on the control. */
async function expectTouchTarget(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  await expect
    .poll(
      () =>
        control.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const x = box.x + box.width / 2;
          const y = box.y + box.height / 2;
          return [
            [0, -21],
            [0, 21],
            [-21, 0],
            [21, 0],
          ].filter(([dx, dy]) => !el.contains(document.elementFromPoint(x + dx, y + dy)));
        }),
      { message: String(control) },
    )
    .toEqual([]);
}

test('small controls have 44px touch targets on phones', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/card/');
  for (const sel of ['.nav-brand', '.view-switch a', '.lang', 'main .more a', 'main .privacy'])
    for (const control of await page.locator(sel).all()) await expectTouchTarget(control);
  await page.locator('[data-share-sheet]').evaluate((d: HTMLDialogElement) => d.showModal());
  for (const sel of ['.sheet .x', '[data-qr-dl="svg"]', '[data-qr-dl="png"]'])
    await expectTouchTarget(page.locator(sel));
  await page.goto('/');
  for (const sel of ['.nav-brand', '.nav-toggle']) await expectTouchTarget(page.locator(sel));
  await expectTouchTarget(page.locator('footer .brand'));
  await page.locator('#contact a[href^="mailto:"]').click();
  await expectTouchTarget(page.locator('[data-email-menu] .x'));
});

test('the logo link keeps its name when the text is hidden', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const [path, home] of [
    ['/', '#top'],
    ['/card/', '/'],
    ['/es/card/', '/es/'],
  ]) {
    await page.goto(path);
    await expect(page.locator('header').getByRole('link', { name: 'Rodo Armas' })).toHaveAttribute(
      'href',
      home,
    );
  }
});

test('the bar is opaque while the phone menu is open', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto('/');
  await page.locator('.nav-toggle').click();
  const backing = await page.locator('header[data-nav]').evaluate((el) => {
    const s = getComputedStyle(el, '::before');
    return { color: s.backgroundColor, height: parseFloat(s.height) };
  });
  expect(backing.color).toBe('rgb(10, 10, 11)');
  expect(backing.height).toBeGreaterThanOrEqual(58);
});

for (const id of ['photos', 'contact'])
  test(`the phone menu lands on #${id}, past visuals that load on the way`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.locator('.nav-toggle').click();
    // Contact is the button at the end of the menu.
    await page.locator(`#mobile-menu a[href="#${id}"]`).click();
    const off = () =>
      page.locator(`#${id}`).evaluate((el) => {
        const wanted = parseFloat(getComputedStyle(el).scrollMarginTop);
        const last = document.documentElement.scrollHeight - innerHeight;
        const goal = Math.min(last, el.getBoundingClientRect().top + scrollY - wanted);
        return Math.abs(scrollY - goal);
      });
    await page.waitForTimeout(2500);
    expect(await off()).toBeLessThan(6);
  });

test('a nav click lands a section where a direct link does', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const id of sections) {
    // A fresh page: a new # alone would race the end of the last smooth scroll.
    await page.goto('about:blank');
    await page.goto(`/#${id}`);
    await expect.poll(() => top(page, id), { message: `direct ${id}` }).toBeCloseTo(88, -1);
    const direct = await top(page, id);
    await page.goto('/');
    await page.locator(`header .nav-links a[href="#${id}"]`).click();
    await expect.poll(async () => Math.abs((await top(page, id)) - direct), { message: id }).toBeLessThan(4);
  }
});

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [768, 1024],
  [960, 800],
  [1360, 850],
])
  test(`the prints gather without covering each other at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/es/');
    const prints = page.locator('#photos ul > li');
    await expect(prints).toHaveCount(6);
    // Seen from below, every print has arrived.
    await page.locator('#contact').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    await expect
      .poll(() => prints.evaluateAll((all) => all.every((p) => (p as HTMLElement).style.transform === '')))
      .toBe(true);
    const boxes = await prints.evaluateAll((all) => all.map((p) => p.getBoundingClientRect().toJSON()));
    for (const [i, a] of boxes.entries()) {
      expect(a.left).toBeGreaterThanOrEqual(0);
      expect(a.right).toBeLessThanOrEqual(width);
      for (const b of boxes.slice(i + 1))
        expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
    }
  });

test('the prints are loose on the way in, and still for whoever asks for less motion', async ({ page }) => {
  const bent = () =>
    page
      .locator('#photos ul > li')
      .evaluateAll((all) => all.filter((p) => (p as HTMLElement).style.transform !== '').length);
  const arrive = () =>
    page.locator('#photos ul').evaluate((el) => {
      window.scrollTo({
        top: el.getBoundingClientRect().top + scrollY - innerHeight * 0.9,
        behavior: 'instant',
      });
    });
  await page.goto('/');
  await arrive();
  await expect.poll(bent).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await arrive();
  await page.waitForTimeout(300);
  expect(await bent()).toBe(0);
});

test('visitors never see an empty photo frame', async ({ page }) => {
  for (const path of ['/', '/es/']) {
    await page.goto(path);
    await expect(page.locator('.frame, .print, .hero .media')).toHaveCount(0);
  }
});
