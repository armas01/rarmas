import { test, expect } from '@playwright/test';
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

test('the card reveals its content and tilts toward the pointer', async ({ page }) => {
  await page.goto('/card/');
  await expect(page.locator('html')).toHaveClass(/motion-ready/);
  await expect(page.locator('html')).not.toHaveClass(/lenis/);
  for (const el of await page.locator('[data-motion~="reveal-up"]').all())
    await expect(el).toHaveAttribute('data-motion-state', 'done');
  const box = (await page.locator('.stage').boundingBox())!;
  await page.mouse.move(box.x + 8, box.y + 8);
  await page.mouse.move(box.x + 12, box.y + 12);
  await expect
    .poll(() => page.locator('.tilt').evaluate((el) => getComputedStyle(el).transform))
    .toContain('matrix3d');
});

test('the card stays visible if its scripts fail to load', async ({ page }) => {
  await page.route(/\/_astro\/.*\.js$/, (r) => r.abort());
  await page.goto('/card/');
  await expect(page.locator('html')).not.toHaveClass(/js-motion/, { timeout: 5000 });
  await expect(page.locator('.links')).toHaveCSS('opacity', '1');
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

test.describe('card view', () => {
  test('visitors get the card, Save contact and links, but no sharing tools', async ({ page }) => {
    await page.goto('/card/?met=BCG%20<b>Finals</b>');
    await expect(page.locator('[data-greeting]')).toHaveText('Great meeting you at BCG bFinalsb');
    await expect(page.locator('header nav[aria-label="View"] a[aria-current="page"]')).toHaveAttribute(
      'aria-label',
      'Card',
    );
    await expect(page.locator('[data-share-open]')).toBeHidden();
    await expect(page.locator('[data-flip-toggle]')).toBeHidden();
    await expect(page.locator('.owner-chip')).toBeHidden();
    await page.locator('[data-flip]').click();
    await expect(page.locator('[data-flip]')).not.toHaveAttribute('data-flipped', '');
    const save = page.locator('a[href="/rodo-armas.vcf"]');
    await expect(save).toBeVisible();
    await expect(save).toHaveAttribute('download', /\.vcf$/);
    const res = await page.request.get('/rodo-armas.vcf');
    expect(res.ok()).toBe(true);
    expect(await res.text()).toContain('FN:Rodo Armas');
  });

  test('?me unlocks owner tools on this device only, and can be turned off', async ({ page }) => {
    await page.goto('/card/?me');
    await expect(page).toHaveURL(/\/card\/$/);
    await expect(page.locator('[data-share-open]')).toBeVisible();
    await expect(page.locator('[data-flip-toggle]')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-share-open]')).toBeVisible();
    await page.locator('[data-owner-exit]').click();
    await expect(page.locator('[data-share-open]')).toBeHidden();
  });

  test('owner share sheet: event greeting preview, no visible URL, copy, WhatsApp, event QR', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/card/?me');
    await page.locator('[data-share-open]').click();
    const sheet = page.locator('[data-share-sheet]');
    await expect(sheet).toBeVisible();
    await expect(page.locator('[data-share-preview]')).toHaveText('Your card, without a greeting');
    await page.getByLabel('Where did you meet? (optional)').fill('BCG Finals');
    await expect(page.locator('[data-share-preview]')).toHaveText('Great meeting you at BCG Finals');
    await expect(sheet.getByText('rarmas.cl/card', { exact: false })).toHaveCount(0);
    await expect(page.locator('[data-share-whatsapp]')).toHaveAttribute(
      'href',
      /wa\.me\/\?text=.*BCG%20Finals.*rarmas\.cl%2Fcard%2F%3Fmet%3DBCG%2BFinals/,
    );
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.locator('[data-share-status]')).toHaveText('Link copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      'https://rarmas.cl/card/?met=BCG+Finals',
    );
    await page.locator('[data-share-qr]').click();
    await expect(sheet).toBeHidden();
    await expect(page.locator('[data-flip]')).toHaveAttribute('data-flipped', '');
    await expect(page.locator('.qr-url')).toHaveText('rarmas.cl/card · BCG Finals');
    await page.reload();
    await page.locator('[data-share-open]').click();
    await expect(page.getByLabel('Where did you meet? (optional)')).toHaveValue('BCG Finals');
  });

  test('?admin=key shows stats from the private function and offers QR downloads', async ({ page }) => {
    let tracked = 0;
    await page.route('**/rest/v1/card_events', (r) => {
      tracked++;
      return r.fulfill({ status: 201, body: '' });
    });
    await page.route('**/rest/v1/rpc/card_stats', async (r) => {
      const body = r.request().postDataJSON();
      if (body.admin_key !== 'test-key') return r.fulfill({ status: 401, body: '{}' });
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          totals: { view: 12, save: 5, copy: 2, whatsapp: 1 },
          bySource: { qr: 7, link: 4, direct: 1 },
          byEvent: [{ event: '<b>BCG</b>', views: 9, saves: 4, shares: 3, last: '2026-10-01' }],
          byDay: [{ day: '2026-10-01', views: 12, saves: 5 }],
        }),
      });
    });
    await page.goto('/card/?admin=test-key');
    await expect(page).toHaveURL(/\/card\/$/);
    const panel = page.locator('[data-admin]');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.tile b').first()).toHaveText('12');
    await expect(panel.locator('.events td').first()).toHaveText('<b>BCG</b>'); // rendered as text, not HTML
    await page.locator('[data-share-open]').click();
    await page.getByLabel('Where did you meet? (optional)').fill('BCG Finals');
    const dl = page.waitForEvent('download');
    await page.locator('[data-qr-dl="svg"]').click();
    expect((await dl).suggestedFilename()).toBe('rarmas-card-qr-bcg-finals.svg');
    expect(tracked).toBe(0); // localhost never sends stats
  });

  test('a wrong admin key shows a clear message', async ({ page }) => {
    await page.route('**/rest/v1/rpc/card_stats', (r) => r.fulfill({ status: 401, body: '{}' }));
    await page.goto('/card/?admin=nope');
    await expect(page.locator('[data-admin] .admin-msg')).toContainText('not accepted');
  });

  test('has link-preview tags', async ({ page }) => {
    await page.goto('/card/');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://rarmas.cl/og/card.png',
    );
    expect((await page.request.get('/og/card.png')).ok()).toBe(true);
  });

  for (const path of ['/card/?met=BCG', '/card/?me'])
    test(`no serious accessibility violations on ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.waitForTimeout(800);
      const results = await new AxeBuilder({ page }).analyze();
      expect(
        results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id),
      ).toEqual([]);
    });
});

test('email links open a chooser with mail app, Gmail, Outlook and copy', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/card/');
  await page.locator('.links a[href^="mailto:"]').click();
  const menu = page.locator('[data-email-menu]');
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-email-opt="gmail"]')).toHaveAttribute(
    'href',
    /mail\.google\.com.*rodoarmas%40gmail\.com/,
  );
  await expect(menu.locator('[data-email-opt="outlook"]')).toHaveAttribute(
    'href',
    /outlook\.live\.com.*rodoarmas%40gmail\.com/,
  );
  await menu.getByRole('button', { name: 'Copy address' }).click();
  await expect(menu.locator('[data-email-status]')).toHaveText('Address copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('rodoarmas@gmail.com');
});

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

test.describe('card language', () => {
  test.use({ locale: 'es-CL' });
  test('a Spanish phone opening /card/ gets the Spanish card, keeping ?met=', async ({ page }) => {
    await page.goto('/card/?met=BCG');
    await expect(page).toHaveURL(/\/es\/card\/\?met=BCG$/);
    await expect(page.locator('[data-greeting]')).toHaveText('Un gusto conocerte en BCG');
    await expect(page.getByRole('link', { name: 'Guardar contacto' })).toBeVisible();
  });
  test('choosing English sticks', async ({ page }) => {
    await page.goto('/es/card/');
    await page.locator('.nav-inner [data-lang-switch="en"]').click();
    await expect(page).toHaveURL(/\/card\/$/);
    await page.goto('/card/');
    await expect(page).toHaveURL(/\/card\/$/);
    await expect(page.getByRole('link', { name: 'Save contact' })).toBeVisible();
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
