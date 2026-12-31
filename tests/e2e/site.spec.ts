import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const views: [string, string[]][] = [
  ['/', ['work', 'agents', 'timeline', 'beyond', 'projects']],
  ['/es/', ['work', 'agents', 'timeline', 'beyond', 'projects']],
];

for (const [path, sections] of views)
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
            const top = await page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);
            return top >= navBottom - 2 && top < 400;
          },
          { timeout: 4000 },
        )
        .toBe(true);
    }
  });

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
          timeout: 3000,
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
      .poll(() => page.evaluate(() => document.querySelectorAll('#about .word').length))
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
  expect(Number(await page.locator('#work h2').evaluate((el) => getComputedStyle(el).opacity))).toBe(1);
});

test('no serious accessibility violations', async ({ page }) => {
  await page.goto('/');
  // The About paragraph's words start dim and brighten with scroll: scan its settled state
  await page.evaluate(() => {
    const p = document.querySelector('.about-body')!;
    window.scrollTo(0, p.getBoundingClientRect().bottom + scrollY - innerHeight * 0.3);
  });
  await expect
    .poll(() => page.$eval('.about-body .word:last-child', (el) => getComputedStyle(el).opacity))
    .toBe('1');
  // Re-scan until fades triggered by the scroll finish; a persistent violation still fails
  await expect
    .poll(
      async () => {
        const results = await new AxeBuilder({ page }).analyze();
        return results.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${v.id}: ${v.nodes.length}`);
      },
      { timeout: 5000 },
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
  await expect(page.locator('#work')).toHaveCount(0);
});

for (const [from, to] of [
  ['', 'beyond'],
  ['#photography', 'photography'],
  ['#making', 'robotics'],
  ['#sport', 'adventure'],
  ['#adventure', 'adventure'],
])
  for (const prefix of ['', '/es'])
    test(`old link ${prefix}/life/${from} lands on #${to}`, async ({ page }) => {
      await page.goto(`${prefix}/life/${from}`);
      await expect(page).toHaveURL(new RegExp(`:\\d+${prefix}/#${to}$`));
      await expect
        .poll(() => page.locator(`#${to}`).evaluate((el) => Math.abs(el.getBoundingClientRect().top)))
        .toBeLessThan(400);
    });

test('interest chapters and projects have no serious accessibility violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#beyond article')).toHaveCount(5);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect
    .poll(
      async () => {
        const results = await new AxeBuilder({ page }).include('#beyond').include('#projects').analyze();
        return results.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${v.id}: ${v.nodes.length}`);
      },
      { timeout: 6000 },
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

test('the bar never overflows from tablet to desktop widths', async ({ page }) => {
  for (const width of [768, 920, 1024, 1100, 1200, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/es/');
    for (const state of ['top', 'floating']) {
      if (state === 'floating') await page.evaluate(() => window.scrollTo(0, 300));
      await expect(page.locator('header[data-nav]')).toHaveAttribute('data-state', state);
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
    await expect(page.locator('h1')).toHaveText('Curiosidad, con ingeniería.');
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

for (const path of ['/', '/es/'])
  test(`photo placeholder labels fit their slots at 320px on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(path);
    const clipped = await page.locator('.slot .placeholder').evaluateAll(
      (all) =>
        all.filter((el) => {
          const label = el.querySelector('span')!;
          const slot = el.parentElement!;
          return el.scrollWidth > el.clientWidth || label.getBoundingClientRect().width > slot.clientWidth;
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

test('the timeline line shows if its script fails to load', async ({ page }) => {
  await page.route(/\/_astro\/draw-line\..*\.js$/, (r) => r.abort());
  await page.goto('/');
  await page.locator('#timeline').scrollIntoViewIfNeeded();
  await expect(page.locator('.timeline')).toHaveAttribute('data-motion-state', 'done');
  await expect(page.locator('[data-line-fill]')).toHaveCSS(
    'transform',
    /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/,
  );
});

test('chapter visuals are wider than their text on desktop, on alternating sides', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const chapters = await page.locator('#beyond article').all();
  for (const [i, chapter] of chapters.entries()) {
    const media = (await chapter.locator('.media').boundingBox())!;
    const text = (await chapter.locator('.text').boundingBox())!;
    expect(media.width / (media.width + text.width)).toBeCloseTo(0.58, 2);
    expect(media.x < text.x).toBe(i % 2 === 0);
  }
});

// ---------------------------------------------------------------- keyboard

const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';

for (const width of [768, 1280])
  test(`tabbing through the Professional page reaches every control in order at ${width}px`, async ({
    page,
  }) => {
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
    expect(all.join()).toContain('adventure:BUTTON:Hike');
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

test('a nav click lands a section where a direct link does', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const top = (id: string) => page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);
  for (const id of ['work', 'timeline', 'beyond']) {
    await page.goto(`/#${id}`);
    await expect.poll(() => top(id), { message: `direct ${id}` }).toBeCloseTo(88, -1);
    const direct = await top(id);
    await page.goto('/');
    await page.locator(`header .nav-links a[href="#${id}"]`).click();
    await expect.poll(async () => Math.abs((await top(id)) - direct), { message: id }).toBeLessThan(4);
  }
});

for (const [path, label] of [
  ['/', 'Portrait of Rodo Armas (Photo coming soon)'],
  ['/es/', 'Retrato de Rodo Armas (Foto próximamente)'],
])
  test(`the portrait placeholder is labelled in the page language on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('.portrait [role="img"]')).toHaveAttribute('aria-label', label);
  });

test('a counter that is already on screen never drops back to zero', async ({ page }) => {
  let release = () => {};
  const slow = new Promise<void>((done) => (release = done));
  await page.route(/\/_astro\/counter\..*\.js$/, async (route) => {
    await slow;
    await route.continue();
  });
  await page.goto('/');
  const number = page.locator('#stats [data-motion="counter"]').nth(2);
  await number.scrollIntoViewIfNeeded();
  await expect(number).toHaveText('36h');
  await number.evaluate((el) => {
    const texts: string[] = [];
    Object.assign(window, { texts });
    new MutationObserver(() => texts.push(el.textContent!)).observe(el, { childList: true });
  });
  release();
  await expect(number).toHaveAttribute('data-motion-state', 'done');
  expect(await page.evaluate(() => (window as unknown as { texts: string[] }).texts)).toEqual([]);
});

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [960, 800],
  [1360, 850],
])
  test(`no chapter photo slot is left alone on a row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/es/');
    const short = await page.locator('#beyond .photos').evaluateAll((lists) =>
      lists.flatMap((list) => {
        const rows = new Map<number, number[]>();
        for (const item of list.children) {
          const box = (item as HTMLElement).getBoundingClientRect();
          const row = Math.round((item as HTMLElement).offsetTop);
          rows.set(row, [...(rows.get(row) ?? []), box.width]);
        }
        // Three slots: every row spans the list. Two slots share one row.
        if (list.children.length === 2) return rows.size === 1 ? [] : [list.closest('article')!.id];
        const full = (list as HTMLElement).offsetWidth;
        return [...rows.values()].every((w) => w.reduce((a, b) => a + b, 0) > full - 40)
          ? []
          : [list.closest('article')!.id];
      }),
    );
    expect(short).toEqual([]);
  });
