import { test, expect, type Locator, type Page } from '@playwright/test';

async function open(page: Page, path = '/') {
  await page.goto(path);
  const panel = page.locator('#robotics .visual');
  await panel.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  // The button is there before its code: the arm is ready once it says how its gripper is.
  await expect(panel).toHaveAttribute('data-grip', /open|closed/, { timeout: 15_000 });
  return panel;
}

/** A point of the panel, in the drawing's own 400 x 300 coordinates. */
async function at(panel: Locator, x: number, y: number) {
  const box = (await panel.locator('svg').boundingBox())!;
  return { x: (x / 400) * box.width, y: (y / 300) * box.height };
}

async function wrist(panel: Locator) {
  return panel.locator('[data-part="wrist"]').evaluate((el) => {
    const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(el.getAttribute('transform') ?? '')!;
    return { x: Number(m[1]), y: Number(m[2]) };
  });
}

/**
 * Holds the idle loop still, by keyboard focus, with the jaws open. On a slow machine the loop may
 * have shut them by now, and a tap on the drawing would open them instead.
 */
async function heldOpen(panel: Locator) {
  await panel.getByRole('button').focus();
  if ((await panel.getAttribute('data-grip')) === 'closed') await panel.locator('svg').dispatchEvent('click');
  await expect(panel).toHaveAttribute('data-grip', 'open');
}

test('the gripper follows the pointer', async ({ page }) => {
  const panel = await open(page);
  // The wrist sits 30 units above the gripping point.
  for (const [x, y] of [
    [260, 120],
    [180, 200],
  ]) {
    await panel.hover({ position: await at(panel, x, y) });
    await expect
      .poll(async () => {
        const w = await wrist(panel);
        return Math.hypot(w.x - x, w.y - (y - 30));
      })
      .toBeLessThan(2);
  }
});

test('Enter and a click on the panel toggle the gripper, arrows move the arm', async ({ page }) => {
  const panel = await open(page);
  const button = panel.getByRole('button');
  await button.focus();
  const name = await button.textContent();
  const other = name === 'Close gripper' ? 'Open gripper' : 'Close gripper';
  await page.keyboard.press('Enter');
  await expect(button).toHaveText(other);
  await panel.click({ position: await at(panel, 250, 150) });
  await expect(button).toHaveText(name!);
  const box = (await button.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);

  await button.focus();
  await page.waitForTimeout(800);
  const before = await wrist(panel);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => before.x - (await wrist(panel)).x).toBeGreaterThan(30);
});

test('a closed gripper carries the page with the star', async ({ page }) => {
  const panel = await open(page);
  const button = panel.getByRole('button');
  const part = panel.locator('[data-part="piece"]');
  const spot = () => part.getAttribute('transform');
  // Let the pointer take over, then go to wherever the part is.
  await panel.hover({ position: await at(panel, 300, 100) });
  if ((await button.textContent()) === 'Open gripper') await button.click();
  await page.waitForTimeout(900);
  const [x, y] = (await spot())!.match(/[-\d.]+/g)!.map(Number);
  await panel.click({ position: await at(panel, x, y) });
  await expect(panel).toHaveAttribute('data-holding', 'true');
  await panel.hover({ position: await at(panel, 220, 130) });
  await expect.poll(async () => Number((await spot())!.match(/[-\d.]+/g)![1])).toBeLessThan(150);
});

test('a part carried to the top right stays in the gripper', async ({ page }) => {
  const panel = await open(page);
  const button = panel.getByRole('button');
  const spot = async () => {
    const t = await panel.locator('[data-part="piece"]').getAttribute('transform');
    const [x, y] = t!.match(/[-\d.]+/g)!.map(Number);
    return { x, y };
  };
  await panel.hover({ position: await at(panel, 300, 150) });
  if ((await button.textContent()) === 'Open gripper') await button.click();
  await page.waitForTimeout(900);
  const part = await spot();
  await panel.click({ position: await at(panel, part.x, part.y) });
  await expect(panel).toHaveAttribute('data-holding', 'true');
  await panel.hover({ position: await at(panel, 398, 90) });
  await page.waitForTimeout(1500);
  const [p, w] = [await spot(), await wrist(panel)];
  expect(Math.hypot(p.x - w.x, p.y - (w.y + 30))).toBeLessThan(1);
});

test('the arm never acts while its button has focus', async ({ page }) => {
  const panel = await open(page);
  const button = panel.getByRole('button');
  await button.focus();
  const name = await button.textContent();
  const grip = await panel.getAttribute('data-grip');
  await page.waitForTimeout(1000);
  const before = await wrist(panel);
  await page.waitForTimeout(5000);
  expect(await button.textContent()).toBe(name);
  expect(await panel.getAttribute('data-grip')).toBe(grip);
  const after = await wrist(panel);
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(1);
});

for (const end of ['pointercancel', 'blur'])
  test(`a press that ends in ${end} does not decide a later click`, async ({ page }) => {
    const panel = await open(page);
    const button = panel.getByRole('button');
    await heldOpen(panel);
    // A press that gets no click, then the jaws close by a tap on the drawing.
    await button.dispatchEvent('pointerdown');
    await button.dispatchEvent(end);
    await panel.locator('svg').dispatchEvent('click');
    await expect(button).toHaveText('Open gripper');
    await button.dispatchEvent('click');
    await expect(button).toHaveText('Close gripper');
  });

test('a tap counts where the finger lifts, though the browser places its click further off', async ({
  page,
}) => {
  const panel = await open(page);
  await heldOpen(panel);
  await panel.locator('svg').evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    const spot = (off: number) => ({
      bubbles: true,
      detail: 1,
      clientX: box.x + box.width * 0.6 - off,
      clientY: box.y + box.height * 0.5 - off,
    });
    for (const type of ['pointerdown', 'pointerup'])
      svg.dispatchEvent(new PointerEvent(type, { ...spot(0), pointerType: 'touch' }));
    svg.dispatchEvent(new MouseEvent('click', spot(11)));
  });
  await expect(panel.getByRole('button')).toHaveText('Open gripper');
});

test('the idle loop leaves the button name alone', async ({ page }) => {
  const panel = await open(page);
  await expect(panel).toHaveAttribute('data-grip', 'closed', { timeout: 20_000 });
  expect(await panel.getByRole('button').textContent()).toBe('Close gripper');
});

test('releasing a drag does not toggle the gripper', async ({ page }) => {
  const panel = await open(page);
  const box = (await panel.locator('svg').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6);
  const name = await panel.getByRole('button').textContent();
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5, { steps: 5 });
  await page.mouse.up();
  expect(await panel.getByRole('button').textContent()).toBe(name);
});

test('the arm moves on its own when nobody is pointing at it', async ({ page }) => {
  const panel = await open(page);
  const first = await wrist(panel);
  await expect
    .poll(async () => Math.hypot((await wrist(panel)).x - first.x, (await wrist(panel)).y - first.y))
    .toBeGreaterThan(20);
});

test.describe('touch, 320 px', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true });

  test('the arm responds to a tap and nothing overflows', async ({ page }) => {
    const arm = await open(page, '/es/');
    const button = arm.getByRole('button');
    await heldOpen(arm);
    await arm.tap({ position: await at(arm, 250, 160) });
    await expect(button).toHaveText('Abrir pinza');
    expect(await arm.evaluate((el) => getComputedStyle(el).touchAction)).toBe('pan-y');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});

test.describe('touch scroll and small screens', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

  test('a swipe that scrolls the page leaves the arm alone', async ({ page }) => {
    const panel = await open(page);
    await panel.getByRole('button').focus(); // holds the idle loop still
    await page.waitForTimeout(900);
    const before = await wrist(panel);
    const scroll = await page.evaluate(() => scrollY);
    const box = (await panel.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const x = box.x + box.width * 0.8;
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: y === undefined ? [] : [{ x, y }],
      });
    await touch('touchStart', box.y + box.height * 0.8);
    for (let i = 1; i <= 10; i++) await touch('touchMove', box.y + box.height * 0.8 - i * 15);
    await touch('touchEnd');
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scroll);
    await page.waitForTimeout(700);
    const after = await wrist(panel);
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(1);
  });

  test('the Spanish button stays clear of the arm', async ({ page }) => {
    const panel = await open(page, '/es/');
    await panel.hover({ position: await at(panel, 230, 1) });
    await page.waitForTimeout(1500);
    const button = (await panel.getByRole('button').boundingBox())!;
    const joint = (await panel.locator('[data-part="wrist"] circle').first().boundingBox())!;
    expect(joint.y).toBeGreaterThanOrEqual(button.y + button.height);
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the drawing is complete and no dead button shows', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#robotics [data-part="wrist"]')).toHaveAttribute('transform', /translate/);
    await expect(page.locator('#robotics .visual button')).toBeHidden();
    await expect(page.locator('#robotics .hint')).toBeHidden();
  });
});

/** Waits until the idle loop has shut the jaws, while the button still offers to close them. */
async function loopHasClosed(panel: Locator) {
  await expect(panel).toHaveAttribute('data-grip', 'closed', { timeout: 20_000 });
  expect(await panel.getByRole('button').textContent()).toBe('Close gripper');
}

async function expectStillClosed(panel: Locator) {
  await expect(panel.getByRole('button')).toHaveText('Open gripper');
  expect(await panel.getAttribute('data-grip')).toBe('closed');
}

test('a mouse click does what the button said', async ({ page }) => {
  const panel = await open(page);
  await loopHasClosed(panel);
  await panel.getByRole('button').click();
  await expectStillClosed(panel);
});

test.describe('tapping the gripper button', () => {
  test.use({ hasTouch: true });
  test('does what the button said', async ({ page }) => {
    const panel = await open(page);
    await loopHasClosed(panel);
    await panel.getByRole('button').tap();
    await expectStillClosed(panel);
  });
});

test('after a click the idle loop resumes, and Enter does what the button said', async ({ page }) => {
  const panel = await open(page);
  const button = panel.getByRole('button');
  await button.click();
  await button.click();
  await expect(button).toHaveText('Close gripper');
  await expect(button).toBeFocused();
  await expect(panel).toHaveAttribute('data-grip', 'open');
  await loopHasClosed(panel);
  await page.keyboard.press('Enter');
  await expectStillClosed(panel);
});
