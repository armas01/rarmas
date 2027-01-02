import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { asOwner, mockSupabase, seedSession } from './helpers/owner';

// Invented mailbox: node saldo/tests/make-mailbox.mjs
const box = JSON.parse(readFileSync('saldo/tests/mailbox.json', 'utf8')) as {
  rut: string;
  messages: { id: string }[];
  receipts: { id: string }[];
  extra: { id: string }[];
  pension: { id: string }[];
  told: Record<string, unknown>;
  files: Record<string, string>;
};
/** Everything an invented email says, as Gmail's search sees it. */
const textOf = (m: object) =>
  [...JSON.stringify(m).matchAll(/"data":"([^"]+)"/g)]
    .map((x) => Buffer.from(x[1]!, 'base64url').toString())
    .join(' ');
const PASS = 'an invented passphrase';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

interface DriveFile {
  id: string;
  name: string;
  parents: string[];
  mimeType?: string;
  sha256Checksum?: string;
  modifiedTime?: string;
  appProperties?: Record<string, string>;
  content?: string;
}
const FOLDER = 'application/vnd.google-apps.folder';
/** A Drive in memory, with Personal, payslips and one bank folder. */
async function fakeDrive(context: BrowserContext, files: DriveFile[]) {
  const all: DriveFile[] = [
    { id: 'personal', name: 'Personal', parents: ['root'], mimeType: FOLDER },
    { id: 'payslips', name: 'payslips', parents: ['personal'], mimeType: FOLDER },
    { id: 'statements', name: 'statements', parents: ['personal'], mimeType: FOLDER },
    { id: 'bice', name: 'BICE', parents: ['statements'], mimeType: FOLDER },
    ...files,
  ];
  const changed: string[] = [];
  let ids = 0;
  await context.route('https://www.googleapis.com/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const url = new URL(request.url());
    if (!['GET', 'POST'].includes(request.method())) changed.push(`${request.method()} ${url.pathname}`);
    if (url.pathname.endsWith('/generateIds'))
      return route.fulfill({ json: { ids: [`made${++ids}`] }, headers: cors });
    if (request.method() === 'POST') {
      const meta = JSON.parse(/\{.*?\}(?=\r\n--)/s.exec(request.postDataBuffer()!.toString('latin1'))![0]);
      all.push(meta);
      return route.fulfill({ json: { id: meta.id }, headers: cors });
    }
    if (url.searchParams.get('alt') === 'media') {
      const file = all.find((f) => url.pathname.endsWith(`/${f.id}`));
      return route.fulfill({ body: Buffer.from(file!.content!, 'base64url'), headers: cors });
    }
    const q = url.searchParams.get('q')!;
    const parent = /'([^']+)' in parents/.exec(q)![1];
    return route.fulfill({
      json: {
        files: all
          .filter((f) => f.parents.includes(parent) && (f.mimeType === FOLDER) === q.includes(FOLDER))
          .map((f) => ({ modifiedTime: '2026-12-20T10:00:00Z', ...f, content: undefined })),
      },
      headers: cors,
    });
  });
  return { all, changed };
}
const inDrive = (id: string, name: string, parent: string): DriveFile => ({
  id,
  name,
  parents: [parent],
  sha256Checksum: createHash('sha256').update(Buffer.from(box.files[id], 'base64url')).digest('hex'),
  content: box.files[id],
});

/** A Gmail that never leaves this machine. `answer` can replace the reply to any address. */
async function fakeGmail(
  context: BrowserContext,
  answer: (path: string) => number | undefined = () => undefined,
  messages = box.messages,
  { files = [], noDrive = false }: { files?: DriveFile[]; noDrive?: boolean } = {},
) {
  const asked: string[] = [];
  await context.route('https://gmail.googleapis.com/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(route.request().url()).pathname.split('/messages')[1] ?? '';
    asked.push(path);
    const status = answer(path);
    if (status) return route.fulfill({ status, json: {}, headers: cors });
    const [, id, attachment] = path.split('/');
    // As Gmail does: it goes by the name of the file, and not by what it is.
    const amounts = [
      ...(new URL(route.request().url()).searchParams.get('q') ?? '').matchAll(/"([\d.,]+)"/g),
    ].map((x) => x[1]!);
    const everything = [...messages, ...box.receipts];
    const named = /filename:pdf/.test(new URL(route.request().url()).searchParams.get('q') ?? '');
    const found = (
      amounts.length ? everything.filter((m) => amounts.some((a) => textOf(m).includes(a))) : messages
    ).filter((m) => !named || /"filename":"[^"]*\.pdf"/.test(JSON.stringify(m)));
    const json = !id
      ? { messages: found.map((m) => ({ id: m.id })) }
      : attachment
        ? { data: box.files[id] }
        : everything.find((m) => m.id === id);
    return route.fulfill({ json, headers: cors });
  });
  const drive = await fakeDrive(context, files);
  let signins = 0;
  await context.route('**/saldo/oauth.html*', (route) => {
    signins++;
    return route.fulfill({
      contentType: 'text/html',
      body: `<script>new BroadcastChannel("saldo-"+location.hash.slice(1)).postMessage({token:"fake",seconds:3600,drive:${!noDrive}});setTimeout(close,200)</script>`,
    });
  });
  return { asked, drive, signins: () => signins };
}

interface Told {
  institution: string;
  accounts: { ending: string; movements: { name: string; amount: number }[] }[];
}
/** Stands in for templates still to be written: each invented document answers by the mark printed on it. */
async function withEveryTemplate(page: Page, told: Record<string, unknown> = box.told) {
  const source = `import json, re
TOLD = json.loads(${JSON.stringify(JSON.stringify(told))})
BANKS = {'banco'}
def find(lines, sender, day):
    mark = re.search('zq[a-z0-9]+qz', ' '.join(lines))
    return TOLD.get(mark[0]) if mark else None
`;
  await page.route('**/saldo/pipeline-*.json', async (route) => {
    const sources = await (await route.fetch()).json();
    return route.fulfill({ json: { ...sources, 'saldo/templates.py': source } });
  });
}
async function open(page: Page, today = '2026-12-28', real = false) {
  await asOwner(page);
  if (!real) await withEveryTemplate(page);
  await page.clock.setFixedTime(new Date(`${today}T15:00:00Z`));
  await page.goto('/saldo/#accounts');
  await page.fill('#password', PASS);
  await page.fill('#repeat', PASS);
  await page.click('#enter');
  await expect(page.locator('#update')).toBeVisible();
}
const step = (page: Page, name: string) => page.locator('.steps li', { hasText: name });
async function giveRut(page: Page) {
  await page.fill('#idInput', '12.345.678-5');
  await page.getByRole('button', { name: 'Open them' }).click();
}
async function fullRun(page: Page) {
  await page.click('#update');
  await giveRut(page);
  await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible();
}
/** Opens one of the questions in To do. */
const need = async (page: Page, title: string) => {
  await page.click('header a[href="#todo"]');
  await page.locator('.queue button', { hasText: title }).click();
};
const tile = (page: Page, key: string) => page.locator(`[data-account="${key}"]`);
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('saldo.v2'));

test.describe('only the owner gets in', () => {
  /** Everything Saldo is made of, except the door itself. */
  const inside = (page: Page) => {
    const asked: string[] = [];
    page.on(
      'request',
      (r) => /\/saldo\/(app-|client-|pipeline-|worker-|py\/)/.test(r.url()) && asked.push(r.url()),
    );
    return asked;
  };
  const shut = async (page: Page) => {
    await expect(page.getByRole('heading', { name: 'This page is private' })).toBeVisible();
    await expect(page.locator('#password')).toBeHidden();
    await expect(page.locator('#update')).toHaveCount(0);
  };

  test('a stranger sees a closed door, and nothing of Saldo is downloaded', async ({ page }) => {
    const asked = inside(page);
    await mockSupabase(page, false);
    await page.goto('/saldo/#accounts');
    await shut(page);
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    expect(asked).toEqual([]);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test('the owner gets the app only once confirmed', async ({ page }) => {
    const asked = inside(page);
    await asOwner(page);
    await page.goto('/saldo/');
    await expect(page.locator('#password')).toBeVisible();
    expect(asked.some((url) => url.includes('/app-'))).toBe(true);
  });

  test('another account is turned away, and this device’s vault stays', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('saldo.v2', 'an encrypted vault'));
    await asOwner(page, { verdict: false });
    await page.goto('/saldo/');
    await shut(page);
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    expect(await stored(page)).toBe('an encrypted vault');
  });

  test('when the check cannot be made, only a device already confirmed opens', async ({ page }) => {
    await seedSession(page);
    await mockSupabase(page, 500);
    await page.goto('/saldo/');
    await shut(page);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await page.evaluate(() => localStorage.setItem('card:owner:2', '1'));
    await page.reload();
    await expect(page.locator('#password')).toBeVisible();
  });

  test('signing out in another tab closes it', async ({ page, context }) => {
    await open(page);
    const other = await context.newPage();
    await other.goto('/saldo/oauth.html');
    await other.evaluate(() => localStorage.removeItem('sb-jkdtfvknsfnteyyvksts-auth-token'));
    await shut(page);
  });
});

test('one button goes from Gmail to accounts, cards and balances', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await fakeGmail(context);
  await open(page);
  await fullRun(page);
  await expect(page.locator('.steps')).toContainText('1 rejected as not genuine');
  await expect(step(page, 'Read them')).toContainText('12 read and adding up');
  await expect(page.locator('.notes')).toContainText('3 statements need a look');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(tile(page, 'santander:card:0000')).toContainText('$800.000 left');
  await expect(tile(page, 'santander:card:0000')).toContainText('to pay by 5 Jan');
  await expect(tile(page, 'santander:checking:3344')).toContainText('$60.000');
  await expect(tile(page, 'bice:checking:')).toContainText('$35.000');
  await expect(tile(page, 'tenpo:card:2222')).toContainText('left');
  await expect(tile(page, 'santander:checking:8877')).toContainText('US$1.250,75');
  await expect(tile(page, 'bice:investment:')).toContainText('$5.390.000');
  await expect(tile(page, 'aurora:sight:8765')).toContainText('$185.012');
  await expect(tile(page, 'aurora:sight:8765')).toContainText('Banco Aurora');
  const art = tile(page, 'santander:card:0000').locator('img');
  await expect.poll(() => art.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('receipts that shops email say what was bought, and add no spending', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { asked } = await fakeGmail(context);
  await open(page);
  await fullRun(page);
  await expect(step(page, 'Find receipts')).toContainText('1 receipt found for');
  await expect(step(page, 'Find receipts')).toContainText('1 with what you bought');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await page.keyboard.press('/');
  await page.fill('#search', 'ampolleta');
  await expect(page.locator('.entry')).toHaveCount(1);
  await expect(page.locator('.entry')).toContainText('Lámpara de mesa and 1 more');
  await money(page, '2026-12');
  await expect(say(page)).toBeVisible();
  await page.evaluate(() => (location.hash = '#money/2026-12/M/spend/Unclear'));
  await page.locator('.entry', { hasText: 'Lámpara de mesa' }).first().click();
  const receipt = page.getByRole('region', { name: 'What you bought' });
  await expect(receipt).toContainText('Ampolleta cálida');
  await expect(receipt).toContainText('$12.000');
  await expect(receipt).toContainText('Envío');
  await expect(receipt.getByRole('link', { name: 'Open the email' })).toHaveAttribute(
    'href',
    /^https:\/\/mail\.google\.com\//,
  );
  await clean(page);
  await page.keyboard.press('Escape');
  // Found once: the next update does not read that email again.
  const before = asked.filter((p) => p === '/e0000000').length;
  expect(before).toBe(1);
  await page.click('nav a[href="#accounts"]');
  await page.click('#update');
  await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible();
  expect(asked.filter((p) => p === '/e0000000').length).toBe(1);
  expect(errors).toEqual([]);
});

test('it survives a lock, and a second update adds nothing', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  const before = await page.locator('.tile').allTextContents();
  await page.locator('.menu summary').click();
  await page.click('#lock');
  await page.fill('#password', PASS);
  await page.click('#enter');
  await expect(page.locator('.tile')).toHaveCount(before.length);
  await page.click('#update');
  await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible();
  await expect(page.locator('#idInput')).toHaveCount(0);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  expect(await page.locator('.tile').allTextContents()).toEqual(before);
});

test('a password typed in opens a statement that stayed locked', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await fullRun(page);
  const form = page.locator('.notes li', { hasText: 'Tenpo' }).locator('form');
  await form.getByRole('textbox').fill('wrong');
  await form.getByRole('button').click();
  await expect(form).toContainText('did not open it');
  await form.getByRole('textbox').fill('otra-clave');
  await form.getByRole('button').click();
  await expect(page.locator('.notes')).not.toContainText('Needs its password');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(tile(page, 'tenpo:prepaid:4321')).toContainText('$7.100');
});

test('when Google access expires halfway it reconnects and carries on', async ({ page, context }) => {
  let expired = true;
  const gmail = await fakeGmail(context, (path) =>
    expired && path.includes('/attachments/') ? 401 : undefined,
  );
  await open(page);
  await page.click('#update');
  await expect(step(page, 'Open them')).toContainText('Google access expired');
  const statements = () => gmail.asked.filter((p) => box.messages.some((m) => p === `/${m.id}`));
  const read = new Set(statements()).size;
  expect(statements()).toHaveLength(read);
  expired = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await giveRut(page);
  await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible();
  expect(gmail.signins()).toBe(2);
  // Each once, before and after. One more is a payment notice that a receipt's search finds too.
  expect(statements().length - read).toBeLessThanOrEqual(1);
});

for (const [name, path] of [
  ['Fetch from Gmail', ''],
  ['Open them', '/attachments/'],
] as const)
  test(`a refusal at “${name}” says so, saves nothing and can be retried`, async ({ page, context }) => {
    let broken = true;
    await fakeGmail(context, (p) => (broken && (path ? p.includes(path) : p === '') ? 400 : undefined));
    await open(page);
    const before = await stored(page);
    await page.click('#update');
    await expect(step(page, name)).toHaveAttribute('data-state', 'failed');
    await expect(step(page, name)).toContainText('Gmail refused the request');
    expect(await stored(page)).toBe(before);
    broken = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await giveRut(page);
    await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible();
  });

test('if the reader cannot be downloaded it says so and can be retried', async ({ page, context }) => {
  await fakeGmail(context);
  let broken = true;
  await context.route('**/saldo/pipeline-*.json', (route) => (broken ? route.abort() : route.continue()));
  await open(page, undefined, true);
  await page.click('#update');
  await expect(step(page, 'Connect Google')).toContainText('could not be downloaded');
  broken = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await giveRut(page);
  await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible();
});

test('cancelling leaves everything as it was', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  const before = await stored(page);
  await page.click('#update');
  await expect(page.locator('#idInput')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.update')).toHaveCount(0);
  await expect(page.locator('#update')).toBeFocused();
  expect(await stored(page)).toBe(before);
});

test('with no room left the old accounts stay and it says why', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await page.click('#update');
  await expect(page.locator('#idInput')).toBeVisible();
  await page.fill('#idInput', '12.345.678-5');
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (v.length > 20_000) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, k, v);
    };
  });
  await page.getByRole('button', { name: 'Open them' }).click();
  await expect(step(page, 'Save encrypted')).toContainText('no room left');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.empty')).toBeVisible();
  await expect(page.locator('#warning')).toBeEmpty();
});

test('only one update at a time, across tabs', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await page.click('#update');
  await expect(page.locator('#idInput')).toBeVisible();
  const other = await context.newPage();
  await asOwner(other);
  await other.goto('/saldo/#accounts');
  await other.fill('#password', PASS);
  await other.click('#enter');
  await other.click('#update');
  await expect(other.locator('#toast')).toContainText('already running in another tab');
  await expect(other.locator('dialog.update')).toHaveCount(0);
  await expect(page.locator('#idInput')).toBeVisible();
});

test('code hidden in a statement stays text, and the reader cannot reach other addresses', async ({
  page,
  context,
}) => {
  await fakeGmail(context);
  let dialogs = 0;
  page.on('dialog', (d) => (dialogs++, d.dismiss()));
  const told = structuredClone(box.told) as Record<string, Told>;
  const doc = Object.values(told).find(
    (d) => d.institution === 'Santander' && d.accounts[0].ending === '0000',
  )!;
  doc.accounts[0].movements[0].name = '<img src=x onerror=alert(1)>';
  await withEveryTemplate(page, told);
  await open(page, undefined, true);
  const reached = await page.evaluate(async () => {
    const code =
      'fetch("https://example.com/",{mode:"no-cors"}).then(()=>postMessage("open"),()=>postMessage("blocked"))';
    const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), {
      type: 'module',
    });
    return new Promise((done) => (worker.onmessage = (e) => done(e.data)));
  });
  expect(reached).toBe('blocked');
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await page.keyboard.press('/');
  await page.fill('#search', 'onerror');
  await expect(page.locator('main')).toContainText('1 movement');
  await expect(page.locator('main')).toContainText('<img src=x onerror=alert(1)>');
  expect(dialogs).toBe(0);
});

for (const [width, dark] of [
  [320, false],
  [390, true],
  [768, false],
  [1280, true],
] as const)
  test(`readable and usable at ${width} px${dark ? ', dark' : ''}`, async ({ page, context }) => {
    await fakeGmail(context);
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    await page.click('#update');
    await expect(page.locator('#idInput')).toBeVisible();
    const check = async () => {
      const { violations } = await new AxeBuilder({ page }).disableRules(['region']).analyze();
      expect(
        violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)} ${v.nodes[0].failureSummary}`),
      ).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0);
    };
    await check();
    await giveRut(page);
    await page.getByRole('button', { name: 'See my accounts' }).click();
    await check();
    const small = await page
      .locator('.accounts button')
      .evaluateAll((all) =>
        all
          .filter((b) => b.getBoundingClientRect().height < 43.5 && b.getClientRects().length)
          .map((b) => b.textContent),
      );
    expect(small).toEqual([]);
    await tile(page, 'santander:card:0000').click();
    await page.waitForTimeout(400);
    await check();
  });

test('Gmail’s limit is waited out without asking you anything', async ({ page, context }) => {
  let refusals = 0;
  await fakeGmail(context, (path) => {
    const attachment = path.includes('/attachments/');
    if ((!attachment && path && refusals < 3) || (attachment && refusals < 5)) return (refusals++, 429);
    return undefined;
  });
  await open(page);
  await page.click('#update');
  await expect(step(page, 'Fetch from Gmail')).toHaveAttribute('data-state', 'done', { timeout: 20_000 });
  await giveRut(page);
  await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  expect(refusals).toBe(5);
});

const pdf = (name: string) => ({
  name: `${name}.pdf`,
  mimeType: 'application/pdf',
  buffer: Buffer.from(box.files[name], 'base64url'),
});
const say = (page: Page) => page.locator('.say');
const column = (page: Page, flow: string) => page.locator(`.cols [data-flow="${flow}"]`);
const list = (page: Page) => page.locator('.two > section').first();
/** The Money page of one month. */
async function money(page: Page, month: string) {
  await page.click('nav a[href="#money"]');
  await page.locator(`.strip [data-month="${month}"]`).click();
  await expect(page.locator(`.strip [data-month="${month}"]`)).toHaveClass(/on/);
}
const unit = async (page: Page, name: string) => {
  await page.getByRole('radio', { name }).click();
  await expect(page.getByRole('radio', { name })).toHaveAttribute('aria-checked', 'true');
};
/** The invented mailbox holds too few statements to close a month by itself. */
async function closeMonths(page: Page) {
  await page.click('nav a[href="#money"]');
  await unit(page, 'Quarter');
  await page.getByText('What keeps them open').click();
  await page.getByRole('button', { name: /^Close all \d+ as they are$/ }).click();
  await expect(page.locator('.openmonths')).toHaveCount(0);
  await unit(page, 'Month');
}
const clean = async (page: Page) => {
  await page.waitForTimeout(450); // once nothing moves
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => [v.id, v.nodes[0].html])).toEqual(
    [],
  );
};
const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test('what you correct changes every figure, survives an update and can be taken back', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await fakeGmail(context);
  await open(page, '2027-01-05'); // December is over, so it can be closed
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await closeMonths(page);
  await money(page, '2026-11');
  await expect(say(page).locator('.spend')).toHaveText('$1.704.756');
  await expect(column(page, 'in')).toContainText('Juan Rojas Diaz');
  await need(page, 'Find your pay');
  await page.getByRole('button', { name: /JUAN ROJAS .*1\.250\.000/ }).click();
  await expect(page.locator('.queue')).not.toContainText('Find your pay');

  await money(page, '2026-11');
  await expect(column(page, 'in').locator('.rw').first()).toContainText('Juan Rojas Diaz');
  await column(page, 'spend').locator('.rw', { hasText: 'Travel' }).click();
  await page.locator('.entry', { hasText: 'HOTEL LEJANO' }).first().click();
  await page.getByRole('button', { name: 'This was not spending' }).click();
  await expect(page.locator('.hero .big')).toHaveText('$0');
  await money(page, '2026-11');
  await expect(say(page).locator('.spend')).toHaveText('$161.631');

  // It survives a new update, and can be taken back.
  await page.click('nav a[href="#accounts"]');
  await page.click('#update');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await money(page, '2026-11');
  await expect(say(page).locator('.spend')).toHaveText('$161.631');
  await say(page).locator('.spend').click();
  await page.getByText('Not counted as spending, because you said so (1)').click();
  await page.locator('.aside').getByRole('button', { name: 'Change' }).click();
  await expect(page.locator('.hero .big')).toHaveText('$1.704.756');
  expect(errors).toEqual([]);
});

test('a shop gets its category once, and money paid back is taken out', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page, '2027-01-05');
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await closeMonths(page);
  await money(page, '2026-12');
  await column(page, 'spend').locator('.rw', { hasText: 'Unclear' }).click();
  await page.getByLabel(/What is MUEBLERIA NORTE/).selectOption('Shopping');
  await expect(page.locator('.note')).not.toContainText('MUEBLERIA NORTE');
  await money(page, '2026-12');
  await column(page, 'spend').locator('.rw', { hasText: 'Shopping' }).click();
  await page.locator('.largest .entry', { hasText: 'MUEBLERIA NORTE' }).click();
  const back = page.getByLabel('How much was paid back to you?');
  await back.fill('500.000');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('dialog.sheet')).toContainText('cannot be more than the purchase: $120.000');
  await back.fill('$ 100.000');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.largest .entry', { hasText: 'MUEBLERIA NORTE' })).toContainText('$20.000');
  await expect(page.locator('.largest .entry', { hasText: 'MUEBLERIA NORTE' })).toContainText(
    '$100.000 paid back',
  );
  await money(page, '2026-12');
  await say(page).locator('.spend').click();
  await page.getByRole('button', { name: '$100.000 was paid back to you' }).click();
  await expect(page.locator('main')).toContainText('MUEBLERIA NORTE');
});

test('a statement added by hand needs no bank chosen, and fills its month', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await page.click('#addPdf');
  await page.setInputFiles('#pdfs', pdf('byhand'));
  await expect(page.locator('.added')).toContainText('Banco Lejano credit card, 20 Dec 2026. Added.');
  await page.setInputFiles('#pdfs', pdf('byhand'));
  await expect(page.locator('.added li').nth(1)).toContainText('Already added.');
  await page.getByRole('button', { name: 'Done' }).click();
  const row = page.locator('.coverage tbody tr', { hasText: '7070' });
  await expect(row.locator('.is-found')).toHaveCount(1);
});

test('today it reads Santander, BICE and Tenpo, and says the rest is not supported yet', async ({
  page,
  context,
}) => {
  const files = [inDrive('payslip', 'november.pdf', 'payslips')];
  await fakeGmail(context, undefined, undefined, { files });
  await open(page, undefined, true);
  await page.click('#update');
  await page.getByText('What Saldo reads').click();
  await expect(page.locator('.scope')).toContainText(
    'Santander: credit card and checking accounts in pesos and dollars.',
  );
  await expect(page.locator('.scope')).toContainText('BICE: checking account, credit card and investments');
  await giveRut(page);
  await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible();
  await expect(step(page, 'Read them')).toContainText('7 read and adding up, 6 not supported yet');
  const row = (name: string) => page.locator('.bank', { has: page.getByText(name, { exact: true }) });
  await expect(row('Santander')).toContainText('3 of 3');
  await expect(row('BICE')).toContainText('2 of 2');
  await expect(row('Tenpo')).toContainText('1 of 3'); // one is locked and another has no template
  await expect(row('Falabella')).toContainText('Not yet');
  await expect(row('Payslips')).toContainText('1 of 1');
  await expect(row('BICE').locator('[data-look="left"]')).toHaveCount(1); // the market report
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(page.locator('.tile')).toHaveCount(6);
  await expect(tile(page, 'tenpo:card:2222')).toContainText('$1.387.500 left');
  await expect(tile(page, 'santander:card:0000')).toContainText('$800.000 left');
  await expect(tile(page, 'santander:checking:3344')).toContainText('$60.000');
  await expect(tile(page, 'santander:checking:8877')).toContainText('US$1.250,75');
  const supported = page.locator('#supported');
  await expect(supported.locator('.canRead li')).toHaveText([
    /Fintual\s*Investments/,
    /BICE\s*Checking account/,
    /BICE\s*Credit card/,
    /BICE\s*Investments/,
    /Santander\s*Credit card/,
    /Santander\s*Checking accounts in pesos and dollars/,
    /Tenpo\s*Credit card/,
    /Tenpo\s*Account/,
    /AFP UNO\s*Pension savings/,
  ]);
  await expect(supported.locator('.toCome li')).toHaveCount(4);
  await expect(supported.locator('.canRead img')).toHaveCount(8); // the cards themselves, and the banks' logos
  await page.click('#addPdf');
  await page.setInputFiles('#pdfs', pdf('5a000008'));
  await expect(page.locator('.added')).toContainText('It is kept, for when Saldo learns to read it');
  await page.getByRole('button', { name: 'Done' }).click();
});

test('however many statements a bank sends, its row never runs into the count', async ({ page, context }) => {
  const one = box.messages.find((m) => m.id === '5a000000')!;
  const many = Array.from({ length: 60 }, (_, i) => ({ ...one, id: `c${i}` }));
  await fakeGmail(context, undefined, [...box.messages, ...many]);
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page, undefined, true);
  await page.click('#update');
  await expect(page.locator('#idInput')).toBeVisible();
  const clear = await page.locator('.bank').evaluateAll((rows) =>
    rows.every((r) => {
      const [name, pile, n] = [...r.children].map((c) => c.getBoundingClientRect());
      const last = r.querySelector('.slip:last-child')!.getBoundingClientRect();
      return name.right <= pile.left && last.right <= n.left && last.width >= 0.5;
    }),
  );
  expect(clear).toBe(true);
  const slips = page.locator('.slips');
  expect(await slips.evaluate((s) => s.clientHeight)).toBeLessThanOrEqual(152);
});

test('once a template is written, what was kept is read without Gmail', async ({ page, context }) => {
  const gmail = await fakeGmail(context);
  await open(page, undefined, true);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(page.locator('.tile')).toHaveCount(6);
  await withEveryTemplate(page);
  const before = gmail.asked.filter((p) => p.includes('/attachments/')).length;
  await page.click('#update');
  await expect(step(page, 'Read them')).toContainText('6 read and adding up');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(tile(page, 'tenpo:card:2222')).toContainText('left');
  expect(gmail.asked.filter((p) => p.includes('/attachments/')).length - before).toBeLessThan(2);
});

test('what does not add up is left out, and it says so', async ({ page, context }) => {
  await fakeGmail(context);
  const told = structuredClone(box.told) as Record<string, Told>;
  const wrong = Object.values(told).find((d) => d.institution === 'Banco Aurora')!;
  wrong.accounts[0].movements.pop();
  await withEveryTemplate(page, told);
  await open(page, undefined, true);
  await fullRun(page);
  await expect(page.locator('.notes')).toContainText('Saldo misread it, so its figures were left out.');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(tile(page, 'santander:card:0000')).toBeVisible();
  await expect(tile(page, 'aurora:sight:8765')).toHaveCount(0);
});

test('an account you leave out is gone, and can come back', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  page.on('dialog', (d) => d.accept());
  await tile(page, 'aurora:sight:8765').click();
  await page.getByText(/statements? of this period/).click();
  await page.getByRole('button', { name: 'Leave Banco Aurora out of Saldo' }).click();
  await expect(tile(page, 'aurora:sight:8765')).toHaveCount(0);
  await page.getByText('Statements and private copy').click();
  await page.getByRole('button', { name: 'Bring them back' }).click();
  await page.click('#update');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(tile(page, 'aurora:sight:8765')).toBeVisible();
});

for (const [name, width, dark] of [
  ['phone', 375, false],
  ['dark phone', 375, true],
  ['desktop', 1280, false],
] as const)
  test(`the new pages are accessible and fit: ${name}`, async ({ page, context }) => {
    test.slow(); // every page and tab, each checked
    await page.setViewportSize({ width, height: 812 });
    await fakeGmail(context);
    await open(page, '2027-01-05');
    await fullRun(page);
    await page.getByRole('button', { name: 'See my accounts' }).click();
    if (dark) {
      await page.locator('.menu summary').click();
      await page.click('#theme');
      await page.locator('.menu summary').click();
    }
    const check = async () => {
      await fits(page);
      await clean(page);
    };
    await check();
    await page.click('nav a[href="#money"]');
    await check();
    await page.getByText('What keeps it open').click();
    await check();
    await closeMonths(page);
    await check();
    await unit(page, 'Year');
    await check();
    // Every level, and where what was kept is.
    await money(page, '2026-12');
    await unit(page, 'Month');
    for (const path of ['spend', 'spend/Unclear', 'spend/Travel/HOTEL LEJANO', 'in', 'inv', 'kept', 'back']) {
      await page.evaluate((p) => (location.hash = `#money/2026-12/M/${encodeURI(p)}`), path);
      await check();
    }
    await page.evaluate(() => (location.hash = '#money/2026-12/M/spend/Travel/HOTEL%20LEJANO'));
    await page.locator('.entry').first().click();
    await check();
    await page.keyboard.press('Escape');
    for (const key of [
      'santander:card:0000',
      'santander:checking:3344',
      'bice:investment:',
      'santander:checking:8877',
    ]) {
      await page.evaluate((k) => (location.hash = `#accounts/${encodeURIComponent(k)}/2026-12/H`), key);
      await check();
    }
    await page.evaluate(() => (location.hash = '#search'));
    await check();
    await page.waitForTimeout(100);
    await page.click('header a[href="#todo"]');
    const steps = page.locator('.queue button');
    for (let i = 0; i < (await steps.count()); i++) {
      await steps.nth(i).click();
      await check();
    }
    await need(page, 'Find what was paid back');
    await page.fill('#answer', '1,2 reimbursed by work; 3: 50k owed by Ana');
    await page.keyboard.press('Enter');
    await expect(page.locator('.said')).toBeVisible();
    await check();
  });

test('Drive goes both ways: what you left there is read, statements are filed once', async ({
  page,
  context,
}) => {
  const files = [inDrive('payslip', 'november.pdf', 'payslips'), inDrive('byhand', 'visa.pdf', 'bice')];
  const { drive } = await fakeGmail(context, undefined, undefined, { files });
  await open(page);
  await fullRun(page);
  await expect(step(page, 'Look in Drive')).toContainText('1 statement and 1 payslip, 2 new here');
  await expect(step(page, 'File in Drive')).toContainText('12 statements filed in Personal/statements');
  await expect(page.locator('.tray')).toContainText('and 1 payslip');
  await expect(page.locator('.tray')).toContainText('1 still locked');
  const filed = drive.all.filter((f) => f.appProperties?.saldo);
  expect(filed).toHaveLength(12);
  const folder = (name: string) => drive.all.find((f) => f.name === name)!.id;
  expect(filed.filter((f) => f.parents[0] === folder('Santander')).length).toBe(3);
  expect(filed.find((f) => f.parents[0] === folder('Banco Falabella'))?.name).toMatch(
    /^2026-10-24 .*credit card 0000\.pdf$/,
  );
  expect(drive.changed).toEqual([]);

  await page.getByRole('button', { name: 'See my accounts' }).click();
  // You empty the folder: the next update puts everything back.
  for (let i = drive.all.length - 1; i >= 0; i--)
    if (drive.all[i].appProperties?.saldo || drive.all[i].name === 'Santander') drive.all.splice(i, 1);
  await page.click('#update');
  await expect(step(page, 'File in Drive')).toContainText('12 statements filed in Personal/statements');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  // Again: nothing new is read, and nothing is filed twice.
  await page.click('nav a[href="#accounts"]');
  await page.click('#update');
  await page.getByRole('button', { name: 'See my accounts' }).waitFor();
  expect(drive.all.filter((f) => f.appProperties?.saldo)).toHaveLength(12);
});

test('without Drive the accounts are still updated', async ({ page, context }) => {
  const { drive } = await fakeGmail(context, undefined, undefined, { noDrive: true });
  await open(page);
  await fullRun(page);
  await expect(step(page, 'Look in Drive')).toContainText('Drive was not allowed');
  await expect(step(page, 'Save encrypted')).toContainText('Saved on this device');
  expect(drive.all.some((f) => f.appProperties)).toBe(false);
});

test('the review finds what was reimbursed, by whom, and can be undone', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await fakeGmail(context);
  await open(page, '2027-01-05'); // December is over, so it can be closed
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await closeMonths(page);
  await need(page, 'Find what was paid back');
  const said = page.locator('.said');
  const paidBack = async (month: string) => {
    await money(page, month);
    await say(page).locator('.spend').click();
    await page.getByRole('button', { name: /was paid back to you$/ }).click();
  };
  const total = page.locator('.headline .big');
  const answer = async (text: string) => {
    await page.fill('#answer', text);
    await page.keyboard.press('Enter');
  };
  const first = page.locator('.review .purchase');
  await expect(first.first()).toContainText('HOTEL LEJANO');
  await expect(first).toHaveCount(5);

  await answer('44 reimbursed');
  await expect(page.locator('#answerError')).toHaveText('There is no number 44 in this list.');
  await expect(said).toHaveCount(0);

  await answer('1,2 reimbursed by work; 4: 5k from friends');
  await expect(said).toContainText('Paid back in all: $1.668.125');
  await expect(page.locator('.said')).toContainText('1 and 2: paid back in full by work, $1.663.125');
  await expect(page.locator('#answer')).toBeFocused();

  await answer('fuel is always reimbursed');
  await expect(page.locator('.said')).toContainText('Rule saved: it covers 1 purchase so far');
  await expect(said).toContainText('Paid back in all: $1.780.625');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(first.first()).toContainText('COPEC');

  // One month at a time, the latest first.
  for (const name of ['December', 'November', 'October']) {
    await expect(
      page.getByRole('heading', { name: `Were any of these paid back, in ${name} 2026?` }),
    ).toBeVisible();
    await page.getByRole('button', { name: /All \d+ were mine|It was mine/ }).click();
  }
  await expect(page.locator('.queue')).not.toContainText('Find what was paid back');
  await money(page, '2026-12');
  await unit(page, 'Quarter');
  await say(page).locator('.spend').click();
  await page.getByRole('button', { name: /was paid back to you$/ }).click();
  await expect(total).toHaveText('$1.668.125');
  await expect(page.locator('article', { hasText: 'Who paid you back' })).toContainText('work, 2 purchases');
  // The same figure after another update, and only in the month of the purchase.
  await page.click('nav a[href="#accounts"]');
  await page.click('#update');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await page.click('nav a[href="#money"]');
  await unit(page, 'Month');
  await paidBack('2026-12');
  await expect(total).toHaveText('$1.668.125');
  await money(page, '2026-11');
  await say(page).locator('.spend').click();
  await expect(page.locator('.hero')).toContainText('Spent');
  await expect(page.locator('main')).not.toContainText('was paid back to you');
  expect(errors).toEqual([]);
});

test('the update shows what it has found while it is still reading', async ({ page, context }) => {
  let release = () => {};
  const gate = new Promise<void>((done) => (release = done));
  await fakeGmail(context);
  const last = box.messages.at(-1)!.id;
  await context.route(`**/messages/${last}?**`, async (route) => {
    await gate;
    await route.fallback();
  });
  await open(page);
  await page.click('#update');
  const tray = page.locator('.tray');
  await expect(tray).toContainText('14 PDFs found from 5 institutions');
  await expect(tray).toContainText('14 to open');
  await expect(step(page, 'Fetch from Gmail').locator('.bar')).toBeVisible();
  await expect(tray.locator('.pile .slip')).toHaveCount(14);
  release();
  await expect(page.locator('#idInput')).toBeVisible();
  await giveRut(page);
  await expect(tray).toContainText('13 statements');
  await expect(tray).toContainText('12 read');
  await expect(tray).toContainText('1 still locked');
  await expect(tray).toContainText('1 not a statement, left out');
  await expect(tray).not.toContainText('to open');
  // Nothing disappears: each slip stays and fills.
  await expect(tray.locator('.pile .slip')).toHaveCount(14);
});

test('after an update, To do leads to a closed month', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await fakeGmail(context);
  await open(page, '2027-01-05'); // December is over, so it can be closed
  await fullRun(page);
  await page.getByRole('button', { name: 'Answer what is left' }).click();
  await expect(page.getByRole('heading', { name: 'To do', exact: true })).toBeVisible();
  const queue = page.locator('.queue');
  await expect(queue.locator('[aria-current]')).toContainText('Open locked statements');
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(queue.locator('[aria-current]')).toContainText('Find your pay');

  // Nothing is worked out from a month whose statements are not all in.
  await page.click('nav a[href="#money"]');
  await expect(page.locator('.when .title')).toHaveText('December 2026');
  await expect(page.locator('.status')).toContainText('Still open.');
  await expect(say(page)).toContainText('The rest is not known yet.');
  await page.getByText('What keeps it open').click();
  await expect(page.locator('.openmonths')).toContainText('its next statement has not arrived yet');
  await expect(queue).toHaveCount(0);
  await page.click('header a[href="#todo"]');
  await expect(queue).not.toContainText('Find what was paid back');
  await need(page, 'Add missing statements');
  await expect(page.locator('.now')).toContainText('CMR Mastercard Premium');
  await expect(page.locator('main')).not.toContainText('[object');
  await closeMonths(page);

  await need(page, 'Find your pay');
  await page.getByRole('button', { name: /JUAN ROJAS .*1\.250\.000/ }).click();
  await expect(queue).not.toContainText('Find your pay');

  await need(page, 'Name unclear shops');
  await page.getByLabel(/What is MUEBLERIA NORTE/).selectOption('Shopping');
  await expect(page.locator('.shops')).not.toContainText('MUEBLERIA');

  // Someone owes you part of one: it stays your spend, and is listed.
  await need(page, 'Find what was paid back');
  await page.fill('#answer', '3: 50k owed by Ana; rest mine');
  await page.keyboard.press('Enter');
  for (const name of ['November', 'October']) {
    await expect(queue).toContainText(`Find what was paid back in ${name} 2026`);
    await page.getByRole('button', { name: /All \d+ were mine|It was mine/ }).click();
  }
  await expect(queue).not.toContainText('Find what was paid back');
  await expect(queue).not.toContainText('A month you closed has changed');
  await page.click('nav a[href="#money"]');
  await page.getByRole('button', { name: '$50.000 is owed to you' }).click();
  await expect(page.locator('article', { hasText: 'Owed to you' })).toContainText('by Ana');
  await expect(page.locator('.headline .big')).toHaveText('$0');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.when .title')).toHaveText('December 2026');
  await page.getByRole('button', { name: 'Later' }).click();
  await expect(say(page)).toHaveText('Nothing has been read for January 2027 yet.');
  expect(errors).toEqual([]);
});

test('a book from an older Saldo waits for one update, which reads everything again', async ({
  page,
  context,
}) => {
  await fakeGmail(context);
  let old = true;
  await context.route('**/saldo/pipeline-*.json', async (route) => {
    const body = await (await route.fetch()).text();
    return route.fulfill({
      contentType: 'application/json',
      body: old ? body.replace(/VERSION = \d+/, 'VERSION = 1') : body,
    });
  });
  await open(page, undefined, true);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(
    page.getByRole('heading', { name: 'Saldo now reads each statement with its own template' }),
  ).toBeVisible();
  await page.click('header a[href="#todo"]');
  await expect(page.locator('main')).toContainText('Update once to work everything out again');
  old = false;
  await page.click('nav a[href="#accounts"]');
  await page.click('#update');
  await expect(step(page, 'Read them')).toContainText('6 read and adding up');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(tile(page, 'santander:checking:3344')).toContainText('$60.000');
});

test('any figure opens down to one purchase and back, by one click or two', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await fakeGmail(context);
  await open(page, '2027-01-05');
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await closeMonths(page);
  await expect(page.locator('nav a')).toHaveText(['Money', 'Accounts']);
  await money(page, '2026-12');
  const title = page.locator('.hero h1');
  const big = page.locator('.hero .big');
  // A double click opens one level: its second click chooses nothing in what has just opened.
  await page.locator('.seg[data-k="spend"]').dblclick();
  await expect(title).toHaveText('Spent');
  await list(page).locator('.rw', { hasText: 'Travel' }).dblclick();
  await expect(title).toHaveText('Travel');
  await expect(big).toHaveText('$1.543.125');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  // The same thing in another month, and down to the purchase.
  await page.getByRole('button', { name: 'November 2026: $1.543.125' }).click();
  await expect(page.locator('.when .title')).toHaveText('November 2026');
  await list(page).locator('.rw').first().click();
  await expect(title).toHaveText('HOTEL LEJANO');
  await page.locator('.entry').first().click();
  await expect(page.getByLabel('What was it?')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // The button goes up to the bigger picture of the month you are looking at; so does Escape; a reload stays in place.
  const back = page.getByRole('button', { name: 'Back' });
  await back.click();
  await expect(title).toHaveText('Travel');
  await expect(page.locator('.when .title')).toHaveText('November 2026');
  await page.getByRole('button', { name: 'Later' }).click();
  await page.getByRole('button', { name: 'Earlier' }).click();
  await expect(back).toHaveText('‹ Back to Spent');
  await back.click();
  await expect(title).toHaveText('Spent');
  await expect(back).toHaveText('‹ Back to Money');
  await back.click();
  await expect(say(page)).toContainText('In November');
  await expect(back).toHaveCount(0);
  // The arrows stay in one place, whatever the period is called.
  const later = page.getByRole('button', { name: 'Later' });
  const place = async () => (await later.boundingBox())!.x;
  const before = await place();
  for (const name of ['Quarter', 'Half', 'Year', 'Month']) {
    await page.getByRole('radio', { name }).click();
    expect(await place()).toBe(before);
  }
  await page.getByRole('button', { name: 'Earlier' }).click();
  expect(await place()).toBe(before);
  await money(page, '2026-12');
  await say(page).locator('.spend').click();
  await page.locator('.rw', { hasText: 'Unclear' }).first().click();
  await page.keyboard.press('Escape');
  await expect(title).toHaveText('Spent');
  expect(decodeURIComponent(page.url())).toContain('#money/2026-12/M/spend');

  // A transfer that turns out to be to yourself.
  await list(page).locator('.rw', { hasText: 'Sent to people' }).click();
  await page.locator('.entry').first().click();
  await page.getByRole('button', { name: 'It went to my own account' }).click();
  await expect(big).toHaveText('$0');
  await money(page, '2026-12');
  await expect(column(page, 'spend')).not.toContainText('Sent to people');
  await expect(say(page).locator('.spend')).toHaveText('$1.860.156');
  expect(errors).toEqual([]);
});

test('an account opens into what is happening in it, for any period', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await fakeGmail(context);
  await open(page, '2027-01-05');
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(say(page)).toContainText('on cards.');
  await tile(page, 'santander:card:0000').dblclick();
  await expect(page.locator('.hero h1')).toHaveText('WorldMember Visa');
  await expect(page.locator('.hero .now')).toContainText('$110.000to pay by 5 Jan');
  const plot = page.locator('.plot svg');
  await plot.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.read')).toContainText('since the last closing');
  await expect(page.locator('main')).toContainText('What each statement billed');
  await expect(page.locator('main')).toContainText('closes 20 Dec');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(tile(page, 'santander:checking:3344')).toBeVisible();

  await tile(page, 'santander:checking:3344').click();
  await unit(page, 'Year');
  await expect(page.locator('.lead')).toContainText('and ended with $60.000');
  await expect(page.locator('.eq')).toContainText('$60.000');
  await page.locator('.plot svg').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.read')).toContainText('Balance $');
  await expect(page.locator('.entry').first()).toBeVisible();
  // Search finds a movement and leads to its account.
  await page.keyboard.press('/');
  await page.fill('#search', 'hotel');
  await page.locator('.entry', { hasText: 'Hotel Lejano' }).first().click();
  await expect(page.locator('.hero')).toBeVisible();
  expect(errors).toEqual([]);
});

test('what a person sent you is what you say it is, once for all', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page, '2027-01-05');
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await closeMonths(page);
  await need(page, 'Find your pay');
  await page.getByRole('button', { name: /JUAN ROJAS .*1\.250\.000/ }).click();
  await need(page, 'Say what people sent you money for');
  const first = page.locator('.shops li').first();
  const name = (await first.locator('strong').textContent())!;
  await first.locator('select').selectOption('It pays me back');
  await expect(page.locator('.shops')).not.toContainText(name);
  await page.click('nav a[href="#money"]');
  await unit(page, 'Quarter');
  await expect(column(page, 'in')).not.toContainText(name);
  await column(page, 'in').locator('h2 button').click();
  await page.getByText(/^Not counted: it pays you back/).click();
  await page.locator('.aside').getByRole('button', { name: 'Change' }).first().click();
  await page.getByRole('button', { name: 'Money for me' }).click();
  await expect(page.locator('.two')).toContainText('From people');
});

test('a payslip proves the pay, and its ESPP counts as pay and as invested', async ({ page, context }) => {
  await fakeGmail(context, undefined, undefined, { files: [inDrive('payslip', 'november.pdf', 'payslips')] });
  await open(page, '2027-01-05');
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await closeMonths(page);
  await money(page, '2026-11');
  await expect(column(page, 'in')).toContainText('Empresa Inventada SpA');
  await expect(column(page, 'in').locator('.rw', { hasText: 'ESPP shares' })).toContainText('$250.000');
  await expect(column(page, 'inv').locator('.rw', { hasText: 'ESPP shares' })).toContainText('$250.000');
});

test('Gmail is asked only for the accounts you tick, and only around the dates that are missing', async ({
  page,
  context,
}) => {
  const queries: string[] = [];
  page.on('request', (r) => {
    const q = new URL(r.url()).searchParams.get('q');
    // Receipts are looked for by amount, in quotes.
    if (r.method() === 'GET' && r.url().includes('gmail') && q && !q.includes('"')) queries.push(q);
  });
  const gmail = await fakeGmail(context);
  await open(page, '2027-01-05', true);
  const use = (name: RegExp) => page.locator('#supported').getByRole('checkbox', { name });
  await expect(use(/./)).toHaveCount(9);
  for (const name of [
    /Fintual/,
    /BICE Checking/,
    /BICE Credit/,
    /BICE Investments/,
    /Tenpo Credit/,
    /Tenpo Account/,
    /AFP UNO/,
  ])
    await use(name).uncheck();
  await fullRun(page);
  expect(queries).toHaveLength(1);
  expect(queries[0]).toContain('from:(santander.cl) after:2025/12/31 before:2027/01/08');
  await page.getByRole('button', { name: 'See my accounts' }).click();

  // Everything here: only what may have just arrived is looked for, and no email is downloaded twice.
  const before = gmail.asked.filter((p) => /^\/[^/]+$/.test(p)).length;
  queries.length = 0;
  await page.click('#update');
  await expect(step(page, 'Check what is missing')).toContainText(/3 statements in place/);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  expect(queries.every((q) => /after:2026\/1[01]/.test(q))).toBe(true);
  expect(gmail.asked.filter((p) => /^\/[^/]+$/.test(p)).length).toBe(before);
  // Ticks survive, and can be taken back.
  await expect(use(/BICE Checking/)).not.toBeChecked();
  await use(/BICE Checking/).check();
  await expect(page.locator('#toast')).toContainText('The next update looks for it');
});

test('on a new device the statements come back from Drive, not from the email', async ({
  page,
  context,
  browser,
}) => {
  const { drive } = await fakeGmail(context);
  await open(page, undefined, true);
  await fullRun(page);
  const filed = drive.all.filter((f) => f.appProperties?.saldo);
  expect(filed).toHaveLength(6);
  const ids: Record<string, string> = Object.fromEntries(
    filed.map((f) => [f.id, box.files[f.appProperties!.saldo.split(':')[0]]]),
  );
  const other = await browser.newContext();
  const gmail = await fakeGmail(other, undefined, undefined, {
    files: [
      { id: 'santander', name: 'Santander', parents: ['statements'], mimeType: FOLDER },
      { id: 'tenpo', name: 'Tenpo', parents: ['statements'], mimeType: FOLDER },
      ...filed.map((f) => ({
        ...f,
        parents: [/BICE/.test(f.name) ? 'bice' : /Tenpo/.test(f.name) ? 'tenpo' : 'santander'],
        mimeType: undefined,
        content: ids[f.id],
      })),
    ],
  });
  const fresh = await other.newPage();
  await open(fresh, undefined, true);
  await fullRun(fresh);
  await expect(step(fresh, 'Check what is missing')).toContainText('6 statements in place');
  await expect(step(fresh, 'File in Drive')).toContainText('Everything was already there');
  const again = gmail.asked.filter((p) => p.includes('/attachments/')).map((p) => p.split('/')[1]);
  expect(
    again.filter((id) => Object.keys(ids).length && filed.some((f) => f.appProperties!.saldo.startsWith(id))),
  ).toEqual([]);
  await fresh.getByRole('button', { name: 'See my accounts' }).click();
  await expect(fresh.locator('.tile')).toHaveCount(6);
  await other.close();
});

test('Fintual’s certificates tell what it is worth, and December is not closed by itself', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await fakeGmail(context, undefined, [...box.messages, ...box.extra]);
  await open(page, '2027-01-05', true);
  await fullRun(page);
  await expect(step(page, 'Read them')).toContainText('8 read and adding up');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  // 1.260.600 today, of which 910.000 were put in.
  await expect(tile(page, 'fintual:investment:')).toContainText('$1.260.600');
  await expect(tile(page, 'fintual:investment:')).toContainText('+$350.600');
  await tile(page, 'fintual:investment:').click();
  await expect(page.locator('main')).toContainText('There is one value so far.');
  await expect(page.locator('.lead')).toContainText(
    'You put in $910.000, and it earned $350.600 since 11 Aug 2024.',
  );
  await clean(page);
  await page.click('nav a[href="#money"]');
  // The deposits go back to 2024, but the accounts are only known from here.
  await expect(page.locator('.when .title')).toHaveText('December 2026');
  await expect(page.locator('.status')).toContainText('Still open.');
  expect(errors).toEqual([]);
});

test('a pension shows what it is worth, apart from what you save and what you have', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await fakeGmail(context, undefined, [...box.messages, ...box.pension]);
  await open(page, '2027-01-05', true);
  await fullRun(page);
  await expect(step(page, 'Read them')).toContainText('8 read and adding up');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  const pension = tile(page, 'afp-uno:pension:');
  await expect(pension).toContainText('$1.300.000');
  await expect(pension).toContainText('$870.000 put in · +$30.000 from 1 May 2026 to 31 Aug 2026');
  await expect(page.getByRole('heading', { name: 'Pension', exact: true })).toBeVisible();
  await pension.click();
  await expect(page.locator('.lead')).toContainText(
    'It is not counted in what you have or in what you save.',
  );
  await clean(page);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.sits')).not.toContainText('AFP UNO');
  expect(errors).toEqual([]);
});
