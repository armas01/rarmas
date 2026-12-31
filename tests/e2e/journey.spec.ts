import { test, expect, type Page } from '@playwright/test';

const backdrop = (page: Page) => page.locator('[data-backdrop]');
const jump = (page: Page, id: string) =>
  page.evaluate(
    (id) => document.getElementById(id)!.scrollIntoView({ block: 'center', behavior: 'instant' }),
    id,
  );

test.describe('backdrop', () => {
  test('takes the light of the section in view, also after a jump', async ({ page }) => {
    await page.goto('/');
    await expect(backdrop(page)).toHaveAttribute('data-ready', '');
    await expect(backdrop(page)).toHaveAttribute('data-at', 'night');
    for (const [id, scene] of [
      ['contact', 'dawn'],
      ['strategy', 'violet'],
      ['projects', 'green'],
    ]) {
      await jump(page, id);
      await expect(backdrop(page)).toHaveAttribute('data-at', scene);
      await expect(page.locator(`[data-light="${scene}"]`)).toBeVisible();
      // Never more than the two lights of a change.
      const shown = await page
        .locator('[data-light]')
        .evaluateAll((all) => all.filter((l) => getComputedStyle(l).visibility === 'visible').length);
      expect(shown).toBeLessThanOrEqual(2);
    }
  });

  test('is right again after the window changes size', async ({ page }) => {
    await page.goto('/');
    await expect(backdrop(page)).toHaveAttribute('data-ready', '');
    await page.setViewportSize({ width: 390, height: 844 });
    await jump(page, 'contact');
    await expect(backdrop(page)).toHaveAttribute('data-at', 'dawn');
    const covered = await backdrop(page).evaluate((el) => el.getBoundingClientRect().bottom >= innerHeight);
    expect(covered).toBe(true);
  });

  test('is hidden from screen readers and never takes a click', async ({ page }) => {
    await page.goto('/');
    await expect(backdrop(page)).toHaveAttribute('aria-hidden', 'true');
    await expect(backdrop(page)).toHaveCSS('pointer-events', 'none');
  });
});

for (const [path, headline, names] of [
  ['/', 'From a hard question to something that works.', ['Strategy', 'Agentic AI', 'Projects']],
  ['/es/', 'De una pregunta difícil a algo que funciona.', ['Estrategia', 'IA agéntica', 'Proyectos']],
] as const)
  test(`the opening says who I am and its stars lead to the work on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(headline);
    const stars = page.locator('.stars a');
    await expect(stars).toHaveText([...names]);
    for (const [i, id] of ['strategy', 'agents', 'projects'].entries())
      await expect(stars.nth(i)).toHaveAttribute('href', `#${id}`);
    await stars.nth(2).click();
    await expect(page.locator('#projects')).toBeInViewport();
  });

test.describe('strategy', () => {
  const step = (page: Page, i: number) => page.locator('[data-step]').nth(i);
  const ringX = async (page: Page) => {
    const panel = (await page.locator('#strategy .visual').boundingBox())!;
    const ring = (await page.locator('#strategy [data-ring]').boundingBox())!;
    return (ring.x + ring.width / 2 - panel.x) / panel.width;
  };

  for (const width of [390, 1280])
    test(`each step moves the lens to its subject at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/');
      await jump(page, 'strategy');
      await expect(page.locator('#strategy .visual')).toHaveAttribute('data-ready', '');
      await expect(step(page, 0)).toHaveAttribute('aria-pressed', 'true');
      let last = await ringX(page);
      for (const i of [1, 2]) {
        await step(page, i).click();
        await expect(step(page, i)).toHaveAttribute('aria-pressed', 'true');
        await expect(step(page, i - 1)).toHaveAttribute('aria-pressed', 'false');
        await expect.poll(() => ringX(page)).toBeGreaterThan(last + 0.1);
        await page.waitForTimeout(800);
        last = await ringX(page);
        // The whole lens stays inside the picture.
        const panel = (await page.locator('#strategy .visual').boundingBox())!;
        const ring = (await page.locator('#strategy [data-ring]').boundingBox())!;
        expect(ring.x).toBeGreaterThanOrEqual(panel.x - 2);
        expect(ring.x + ring.width).toBeLessThanOrEqual(panel.x + panel.width + 2);
      }
    });

  test('moving the lens by hand marks the step under it', async ({ page }) => {
    await page.goto('/');
    await jump(page, 'strategy');
    await expect(page.locator('#strategy .visual')).toHaveAttribute('data-ready', '');
    const box = (await page.locator('#strategy .visual').boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.54, { steps: 4 });
    await expect(step(page, 1)).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('no javascript', () => {
  test.use({ javaScriptEnabled: false });
  test('the opening and every step of Strategy can be read', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    for (const text of await page.locator('#strategy .steps p').all()) await expect(text).toBeVisible();
    await expect(page.locator('[data-light="night"]')).toBeVisible();
  });
});

/**
 * Lowest contrast between text and the pixels behind it, in the part of the page on screen. The
 * accessibility checker cannot tell: the backdrop is a stack of see-through layers.
 */
async function worstContrast(page: Page, scope: string) {
  const texts = await page.evaluate((scope) => {
    const out: { text: string; color: string; large: boolean; x: number; y: number; w: number; h: number }[] =
      [];
    const walker = document.createTreeWalker(document.querySelector(scope)!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement!;
      const style = getComputedStyle(el);
      // Pictures and gradient-filled titles are left out: they are not plain text on the backdrop.
      if (!node.textContent!.trim() || el.closest('svg, [aria-hidden="true"], .btn, .visually-hidden'))
        continue;
      if (style.color === 'rgba(0, 0, 0, 0)' || !el.checkVisibility({ opacityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        const x = Math.max(0, r.x);
        // Text sliding under the bar is on its way out, not being read.
        const y = Math.max(document.querySelector('header')!.getBoundingClientRect().bottom, r.y);
        const w = Math.min(innerWidth, r.right) - x;
        const h = Math.min(innerHeight, r.bottom) - y;
        const size = parseFloat(style.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
        if (w > 4 && h > 4)
          out.push({ text: node.textContent!.trim().slice(0, 40), color: style.color, large, x, y, w, h });
      }
    }
    return out;
  }, scope);
  const hide = await page.addStyleTag({
    content: '* { color: transparent !important; text-decoration-color: transparent !important; }',
  });
  const shot = (await page.screenshot({ scale: 'css', animations: 'disabled' })).toString('base64');
  await hide.evaluate((el) => (el as HTMLElement).remove());
  return page.evaluate(
    async ({ texts, shot }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${shot}`;
      await img.decode();
      const canvas = new OffscreenCanvas(img.width, img.height);
      const g = canvas.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      const lum = (rgb: number[]) => {
        const [r, gr, b] = rgb.map((v) =>
          v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
        );
        return 0.2126 * r + 0.7152 * gr + 0.0722 * b;
      };
      return texts.flatMap((t) => {
        const probe = new OffscreenCanvas(1, 1).getContext('2d')!;
        const { data } = g.getImageData(Math.floor(t.x), Math.floor(t.y), Math.ceil(t.w), Math.ceil(t.h));
        const pixels: number[][] = [];
        for (let i = 0; i < data.length; i += 4 * 7) pixels.push([data[i], data[i + 1], data[i + 2]]);
        // The 98th percentile of brightness: a lone star is not a background.
        pixels.sort((a, b) => lum(a) - lum(b));
        const back = pixels[Math.floor(pixels.length * 0.98)];
        probe.fillStyle = `rgb(${back.join(' ')})`;
        probe.fillRect(0, 0, 1, 1);
        probe.fillStyle = t.color;
        probe.fillRect(0, 0, 1, 1);
        const front = Array.from(probe.getImageData(0, 0, 1, 1).data).slice(0, 3);
        const [hi, lo] = [lum(front), lum(back)].sort((a, b) => b - a);
        const ratio = (hi + 0.05) / (lo + 0.05);
        return ratio < (t.large ? 3 : 4.5) ? [`${t.text}: ${ratio.toFixed(2)}`] : [];
      });
    },
    { texts, shot },
  );
}

for (const [width, height] of [
  [390, 844],
  [1360, 850],
])
  test(`text stands out from the landscape in every light at ${width}px`, async ({ page }) => {
    // Sixteen stops, each photographed: a slow machine needs longer than the usual limit.
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(backdrop(page)).toHaveAttribute('data-ready', '');
    for (const id of ['top', 'strategy', 'agents', 'robotics', 'path', 'projects', 'photos', 'contact']) {
      for (const block of ['start', 'end'] as const) {
        await page.evaluate(
          ([id, block]) =>
            document
              .getElementById(id)!
              .scrollIntoView({ block: block as ScrollLogicalPosition, behavior: 'instant' }),
          [id, block],
        );
        // Entrance animations have to be over.
        await page.waitForTimeout(1300);
        expect(await worstContrast(page, 'main'), `${id} ${block}`).toEqual([]);
      }
    }
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(600);
    expect(await worstContrast(page, 'footer')).toEqual([]);
  });
