import { test, expect, type Page } from '@playwright/test';

const lens = (page: Page) => page.locator('#photography .visual');
const road = (page: Page) => page.locator('#motorcycling .visual');

async function openLens(page: Page) {
  await page.goto('/');
  await lens(page).scrollIntoViewIfNeeded();
  await expect(lens(page)).toHaveAttribute('data-ready', '');
}

async function ringCentre(page: Page) {
  const panel = (await lens(page).boundingBox())!;
  const ring = (await lens(page).locator('[data-ring]').boundingBox())!;
  return {
    x: (ring.x + ring.width / 2 - panel.x) / panel.width,
    y: (ring.y + ring.height / 2 - panel.y) / panel.height,
  };
}

test('the lens follows the pointer and goes back to rest', async ({ page }) => {
  await openLens(page);
  const rest = await ringCentre(page);
  const box = (await lens(page).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.35, { steps: 4 });
  await expect.poll(async () => (await ringCentre(page)).x).toBeCloseTo(0.25, 1);
  await expect.poll(async () => (await ringCentre(page)).y).toBeCloseTo(0.35, 1);
  await page.mouse.move(2, 2);
  await expect.poll(async () => (await ringCentre(page)).x).toBeCloseTo(rest.x, 2);
});

test('the arrow keys move the lens and Home brings it back', async ({ page }) => {
  await openLens(page);
  const rest = await ringCentre(page);
  const steer = lens(page).getByRole('application', { name: /Move the lens/ });
  await steer.focus();
  await expect(steer).toHaveCSS('outline-style', 'solid');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await ringCentre(page)).x).toBeCloseTo(rest.x - 0.32, 1);
  const scrolled = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await ringCentre(page)).y).toBeLessThan(rest.y - 0.04);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  await page.keyboard.press('Home');
  await expect.poll(async () => (await ringCentre(page)).x).toBeCloseTo(rest.x, 2);
});

test('a vertical swipe leaves the lens alone, a sideways drag moves it', async ({ page }) => {
  await openLens(page);
  const rest = await ringCentre(page);
  const drag = (dx: number, dy: number) =>
    lens(page).evaluate(
      (el, [dx, dy]) => {
        const box = el.getBoundingClientRect();
        const fire = (type: string, k: number) =>
          el.dispatchEvent(
            new PointerEvent(type, {
              pointerType: 'touch',
              bubbles: true,
              clientX: box.x + box.width * 0.4 + dx * k,
              clientY: box.y + box.height * 0.4 + dy * k,
            }),
          );
        fire('pointerdown', 0);
        fire('pointermove', 0.3);
        fire('pointermove', 1);
        fire('pointercancel', 1);
      },
      [dx, dy],
    );
  await drag(4, 60);
  await page.waitForTimeout(900);
  expect((await ringCentre(page)).x).toBeCloseTo(rest.x, 2);
  await drag(-60, 8);
  await expect.poll(async () => (await ringCentre(page)).x).toBeLessThan(rest.x - 0.2);
});

for (const [width, height] of [
  [390, 844],
  [320, 568],
])
  test(`the ring stays whole and clear of the slider at f/16, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openLens(page);
    await lens(page).locator('input').fill('6');
    await page.waitForTimeout(900);
    const panel = (await lens(page).boundingBox())!;
    const control = (await lens(page).locator('[data-control]').boundingBox())!;
    const ring = (await lens(page).locator('[data-ring]').boundingBox())!;
    expect(ring.y).toBeGreaterThanOrEqual(panel.y - 1);
    expect(ring.y + ring.height).toBeLessThanOrEqual(control.y + 1);
  });

test('the aperture works with the arrow keys and announces the stop', async ({ page }) => {
  await openLens(page);
  const slider = page.getByRole('slider', { name: 'Aperture' });
  await expect(slider).toHaveAttribute('aria-valuetext', 'f/2.8');
  const clip = () =>
    lens(page)
      .locator('[data-sharp]')
      .evaluate((el) => (el as HTMLElement).style.clipPath);
  const blur = () =>
    lens(page)
      .locator('[data-blur]')
      .evaluate((el) => (el as HTMLElement).style.filter);
  const [clipBefore, blurBefore] = [await clip(), await blur()];
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', 'f/4');
  await expect.poll(clip).not.toBe(clipBefore);
  expect(await blur()).not.toBe(blurBefore);
  await page.keyboard.press('ArrowLeft');
  await expect(slider).toHaveAttribute('aria-valuetext', 'f/2.8');
  expect((await slider.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test('scrolling rides the bike from the start of the road to the end and back', async ({ page }) => {
  await page.goto('/');
  const to = (where: number) =>
    road(page).evaluate((el, where) => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      window.scrollTo(0, top - window.innerHeight * where);
    }, where);
  const t = async () => Number(await road(page).getAttribute('data-t'));
  await to(0.95);
  await expect(road(page)).toHaveAttribute('data-ready', '');
  await expect.poll(t).toBeLessThan(0.1);
  const bike = road(page).locator('[data-bike]');
  const start = await bike.getAttribute('transform');
  await to(-0.4);
  await expect.poll(t, { timeout: 8000 }).toBeGreaterThan(0.9);
  expect(await bike.getAttribute('transform')).not.toBe(start);
  await to(0.95);
  await expect.poll(t, { timeout: 8000 }).toBeLessThan(0.1);
});

test.describe('touch phone, 320 px', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true });
  test('a tap moves the lens, the page still scrolls, nothing overflows', async ({ page }) => {
    await openLens(page);
    const box = (await lens(page).boundingBox())!;
    await page.touchscreen.tap(box.x + box.width * 0.3, box.y + box.height * 0.35);
    await expect.poll(async () => (await ringCentre(page)).x).toBeCloseTo(0.3, 1);
    expect(await lens(page).evaluate((el) => getComputedStyle(el).touchAction)).toBe('pan-y');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});

test.describe('no javascript', () => {
  test.use({ javaScriptEnabled: false });
  test('both chapters show their finished static picture', async ({ page }) => {
    await page.goto('/');
    await expect(lens(page).locator('[data-ring]')).toBeVisible();
    await expect(lens(page).locator('[data-sharp]')).toHaveCSS('clip-path', /circle/);
    await expect(lens(page).locator('input')).toBeHidden();
    await expect(road(page).locator('[data-bike]')).toBeVisible();
  });
});
