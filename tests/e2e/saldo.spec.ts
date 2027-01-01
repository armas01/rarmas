import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { asOwner, mockSupabase, seedSession } from './helpers/owner';

// Invented mailbox: node saldo/tests/make-mailbox.mjs
const box = JSON.parse(readFileSync('saldo/tests/mailbox.json', 'utf8')) as {
  rut: string;
  messages: { id: string }[];
  extra: { id: string }[];
  files: Record<string, string>;
};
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
    const json = !id
      ? { messages: messages.map((m) => ({ id: m.id })) }
      : attachment
        ? { data: box.files[id] }
        : messages.find((m) => m.id === id);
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

async function open(page: Page, today = '2026-12-28') {
  await asOwner(page);
  await page.clock.setFixedTime(new Date(`${today}T15:00:00Z`));
  await page.goto('/saldo/#accounts');
  await page.fill('#password', PASS);
  await page.fill('#repeat', PASS);
  await page.click('#enter');
  await expect(page.locator('#update')).toBeVisible();
}
const step = (page: Page, name: string) => page.locator('.steps li', { hasText: name });
async function giveRut(page: Page) {
  await page.fill('#rutInput', '12.345.678-5');
  await page.getByRole('button', { name: 'Open them' }).click();
}
async function fullRun(page: Page) {
  await page.click('#update');
  await giveRut(page);
  await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible();
}
/** Opens one of the questions in To do. */
const need = async (page: Page, title: string) => {
  await page.click('nav a[href="#todo"]');
  await page.locator('.queue button', { hasText: title }).click();
};
const WHICH = 'Which card or account was it?';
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
  await expect(page.locator('.steps')).toContainText('22 found, 1 rejected as not genuine');
  await expect(page.locator('.steps')).toContainText('11 of 12 opened');
  await expect(page.locator('.notes')).toContainText('One statement needs a look');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(tile(page, 'santander:card:0000')).toContainText('$800.000 left');
  await expect(tile(page, 'santander:card:0000')).toContainText('Statement, 20 Dec · Due 5 Jan');
  await expect(tile(page, 'santander:checking:3344')).toContainText('$60.000');
  await expect(tile(page, 'bice:checking:4567')).toContainText('$35.000');
  await expect(tile(page, 'tenpo:card:2222')).toContainText('$2.387.500 left');
  await expect(tile(page, 'bice:card:7070')).toContainText('No balance yet');
  await expect(tile(page, 'santander:checking:8877')).toContainText('US$1.250,75');
  await expect(tile(page, 'bice:investment:')).toContainText('$5.400.000');
  await expect(tile(page, 'fintual:investment:')).toContainText('No value yet');
  for (const left of ['copec', 'prex', 'mercado'])
    await expect(page.locator(`[data-account^="${left}"]`)).toHaveCount(0);
  const art = tile(page, 'santander:card:0000').locator('img');
  await expect.poll(() => art.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('it survives a lock, and a second update adds nothing', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  const before = await page.locator('.tile').allTextContents();
  await page.click('#lock');
  await page.fill('#password', PASS);
  await page.click('#enter');
  await expect(page.locator('.tile')).toHaveCount(before.length);
  await page.click('#update');
  await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible();
  await expect(page.locator('#rutInput')).toHaveCount(0);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  expect(await page.locator('.tile').allTextContents()).toEqual(before);
});

test('a password typed in opens a statement that stayed locked', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await fullRun(page);
  const form = page.locator('.notes form');
  await form.getByRole('textbox').fill('wrong');
  await form.getByRole('button').click();
  await expect(form).toContainText('did not open it');
  await form.getByRole('textbox').fill('otra-clave');
  await form.getByRole('button').click();
  await expect(page.locator('.notes li')).toHaveCount(0);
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
  await expect(step(page, 'Open statements')).toContainText('Google access expired');
  const read = gmail.asked.filter((p) => /^\/[^/]+$/.test(p)).length;
  expired = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await giveRut(page);
  await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible();
  expect(gmail.signins()).toBe(2);
  expect(gmail.asked.filter((p) => /^\/[^/]+$/.test(p)).length).toBe(read);
});

for (const [name, path] of [
  ['Find bank emails', ''],
  ['Open statements', '/attachments/'],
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
  await open(page);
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
  await expect(page.locator('#rutInput')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.update')).toHaveCount(0);
  await expect(page.locator('#update')).toBeFocused();
  expect(await stored(page)).toBe(before);
});

test('with no room left the old accounts stay and it says why', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await page.click('#update');
  await expect(page.locator('#rutInput')).toBeVisible();
  await page.fill('#rutInput', '12.345.678-5');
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
  await expect(page.locator('#rutInput')).toBeVisible();
  const other = await context.newPage();
  await asOwner(other);
  await other.goto('/saldo/#accounts');
  await other.fill('#password', PASS);
  await other.click('#enter');
  await other.click('#update');
  await expect(other.locator('#toast')).toContainText('already running in another tab');
  await expect(other.locator('dialog.update')).toHaveCount(0);
  await expect(page.locator('#rutInput')).toBeVisible();
});

test('a renewed card is asked about once', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await need(page, WHICH);
  await expect(page.locator('.ask').first()).toContainText('replace');
  await page.getByRole('button', { name: 'Yes, same card' }).click();
  await expect(page.locator('.queue')).not.toContainText(WHICH);
  await page.click('nav a[href="#accounts"]');
  await expect(tile(page, 'chile:card:9090')).toHaveCount(0);
  await expect(tile(page, 'chile:card:0000')).toBeVisible();
  await expect(page.getByText('replace')).toHaveCount(0);
});

test('code hidden in an email stays text, and the reader cannot reach other addresses', async ({
  page,
  context,
}) => {
  await fakeGmail(context);
  let dialogs = 0;
  page.on('dialog', (d) => (dialogs++, d.dismiss()));
  await open(page);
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
  await tile(page, 'santander:card:0000').click();
  await expect(page.locator('.sheet')).toContainText('<img src=x onerror=alert(1)>');
  await page.keyboard.press('Escape');
  await expect(tile(page, 'santander:card:0000')).toBeFocused();
  await page.click('nav a[href="#spending"]');
  await page.getByRole('button', { name: 'Search' }).click();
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
    await expect(page.locator('#rutInput')).toBeVisible();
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

test('a purchase that fits two cards is asked about, and Activity still opens', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await fakeGmail(context, undefined, [...box.messages, ...box.extra]);
  await open(page);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await need(page, WHICH);
  await page.locator('.ask', { hasText: '4444' }).getByRole('button', { name: 'No, two cards' }).click();
  await expect(
    page
      .locator('.ask')
      .filter({ hasText: '4444 replace' })
      .or(page.locator('.ask').filter({ hasText: 'replace •••• 4444' })),
  ).toHaveCount(0);
  await page.evaluate(() => (location.hash = 'activity'));
  await expect(page.locator('main')).toContainText('PANADERIA');
  await need(page, WHICH);
  const ask = page.locator('.ask', { hasText: 'PANADERIA' });
  await expect(ask).toContainText('purchase of $10.000 at PANADERIA, 27 Dec. It is not in any account yet.');
  await ask.getByRole('button', { name: /2222/ }).click();
  await expect(ask).toHaveCount(0);
  await page.click('nav a[href="#accounts"]');
  await tile(page, 'tenpo:card:2222').click();
  await expect(page.locator('dialog.sheet')).toContainText('PANADERIA');
  await page.keyboard.press('Escape');
  await need(page, WHICH);
  const limit = page.locator('.ask', { hasText: 'new limit of $2.500.000' });
  await limit.getByRole('button', { name: /2222/ }).click();
  await expect(limit).toHaveCount(0);
  await page.click('nav a[href="#accounts"]');
  await expect(tile(page, 'tenpo:card:2222')).toContainText('$2.387.500 left');
  expect(errors).toEqual([]);
});

test('joining two cards can be undone', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await need(page, WHICH);
  await page.getByRole('button', { name: 'Yes, same card' }).click();
  await expect(page.locator('.queue')).not.toContainText(WHICH);
  await page.click('nav a[href="#accounts"]');
  await expect(tile(page, 'chile:card:9090')).toHaveCount(0);
  await tile(page, 'chile:card:0000').click();
  await page.getByRole('button', { name: 'Separate' }).click();
  await expect(tile(page, 'chile:card:9090')).toBeVisible();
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
  await expect(step(page, 'Find bank emails')).toHaveAttribute('data-state', 'done', { timeout: 20_000 });
  await giveRut(page);
  await expect(page.getByRole('button', { name: 'See my accounts' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  expect(refusals).toBe(5);
});

test('you type what Fintual is worth, and later deposits are added', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await tile(page, 'fintual:investment:').click();
  await page.getByLabel('What it is worth today').fill('$ 1.250.000');
  await page.getByRole('button', { name: 'Save value' }).click();
  await expect(tile(page, 'fintual:investment:')).toContainText('$1.250.000');
  await expect(tile(page, 'fintual:investment:')).toContainText('Your entry, 28 Dec');
  await page.click('nav a[href="#home"]');
  // 6.755.000 in accounts and investments, less the 347.500 owed on cards.
  await expect(page.locator('.worth')).toHaveText('$6.407.500');
  await page.click('main a[href="#upcoming"]');
  await expect(page.locator('.assets')).toContainText('Assets$6.755.000Card debt$347.500');
});

const pdf = (name: string) => ({
  name: `${name}.pdf`,
  mimeType: 'application/pdf',
  buffer: Buffer.from(box.files[name], 'base64url'),
});
const month = (page: Page, name: string) => page.locator('.sums tbody tr', { hasText: name });
/** The invented mailbox holds too few statements to close a month by itself. */
async function closeMonths(page: Page) {
  await page.click('nav a[href="#home"]');
  await page.getByRole('button', { name: /^Close all \d+ as they are$/ }).click();
  await expect(page.locator('.openmonths')).toHaveCount(0);
}
const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test('a payslip gives the savings rate, and what you correct changes every figure', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await fakeGmail(context);
  await open(page, '2027-01-05'); // December is over, so it can be closed
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await expect(page.locator('.tile').first()).toBeVisible();
  await closeMonths(page);
  await need(page, 'Find your pay');
  await expect(page.getByText('Which of these deposits is your pay?')).toBeVisible();
  await page.click('nav a[href="#home"]');
  await expect(month(page, 'Nov 2026')).toContainText('$1.659.456');

  await page.click('nav a[href="#accounts"]');
  await page.click('#addPdf');
  await page.setInputFiles('#pdfs', pdf('payslip'));
  await expect(page.locator('.added')).toContainText('Payslip for 2026-11. Added.');
  await page.setInputFiles('#pdfs', pdf('payslip'));
  await expect(page.locator('.added li').nth(1)).toContainText('Already added.');
  await page.getByRole('button', { name: 'Done' }).click();

  // Net pay 1.250.000, plus 250.000 of ESPP, less 240.000 of wellbeing.
  await page.click('nav a[href="#home"]');
  await expect(month(page, 'Nov 2026')).toContainText('$1.260.000');
  await expect(month(page, 'Nov 2026')).toContainText('$265.000');
  await page.click('nav a[href="#todo"]');
  await expect(page.locator('.queue')).not.toContainText('Find your pay');

  await page.click('nav a[href="#spending"]');
  await page.locator('.purchase', { hasText: '23 Nov 2026' }).first().click();
  await page.getByRole('button', { name: 'This was not spending' }).click();
  await expect(page.locator('.purchase', { hasText: 'HOTEL LEJANO' })).toHaveCount(1);
  await page.click('nav a[href="#home"]');
  await expect(month(page, 'Nov 2026')).toContainText('$116.331');
  await expect(month(page, 'Nov 2026')).toContainText('90,8%');

  // It survives a new update, and can be taken back.
  await page.click('nav a[href="#accounts"]');
  await page.click('#update');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await page.click('nav a[href="#home"]');
  await expect(month(page, 'Nov 2026')).toContainText('$116.331');
  await expect(month(page, 'Nov 2026')).toContainText('$1.260.000');
  await page.click('nav a[href="#spending"]');
  await page.getByRole('button', { name: 'Sent to people' }).click();
  await page.getByText('Not counted, because you said so: 1').click();
  await page.getByRole('button', { name: 'Count it again' }).click();
  await page.getByRole('button', { name: 'Top spends' }).click();
  await expect(page.locator('.purchase', { hasText: 'HOTEL LEJANO' })).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('a shop gets its category once, and money paid back is taken out', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page, '2027-01-05'); // December is over, so it can be closed
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await closeMonths(page);
  await page.click('nav a[href="#spending"]');
  await page.locator('.purchase', { hasText: 'TIENDA EXTERIOR' }).first().click();
  await page.getByLabel('What was it?').selectOption('Shopping');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.purchase', { hasText: 'TIENDA EXTERIOR' }).last()).toContainText('Shopping');
  await page.locator('.purchase', { hasText: 'MUEBLERIA NORTE' }).click();
  const back = page.getByLabel('How much was paid back to you?');
  await back.fill('500.000');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('dialog.sheet')).toContainText('cannot be more than the purchase: $120.000');
  await back.fill('$ 100.000');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.purchase', { hasText: 'MUEBLERIA NORTE' })).toContainText('$20.000');
  await page.getByRole('button', { name: 'Categories' }).click();
  await expect(page.locator('.sums tfoot')).toContainText('$100.000');
  await expect(page.locator('.sums tfoot')).toContainText('$3.342.112');
});

test('a statement added by hand asks for its bank and fills its month', async ({ page, context }) => {
  await fakeGmail(context);
  await open(page);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  const row = page.locator('.coverage tbody tr', { hasText: '7070' });
  await expect(row.locator('.is-found')).toHaveCount(0);
  await page.click('#addPdf');
  await page.setInputFiles('#pdfs', pdf('nameless'));
  await page.locator('.added').getByRole('button', { name: 'BICE' }).click();
  await expect(page.locator('.added')).toContainText('BICE credit card');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(row.locator('.is-found')).toHaveCount(1);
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
    if (dark) await page.click('#theme');
    const check = async () => {
      await page.waitForTimeout(400);
      await fits(page);
      expect(
        (await new AxeBuilder({ page }).analyze()).violations.map((v) => [v.id, v.nodes[0].html]),
      ).toEqual([]);
    };
    await check();
    await page.click('nav a[href="#home"]');
    await check();
    await closeMonths(page);
    await check();
    await page.locator('.columns [data-month="2026-11"]').click();
    await check();
    await page.click('nav a[href="#spending"]');
    for (const tab of ['Top spends', 'By month', 'Categories', 'Paid back', 'Sent to people', 'Search']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await check();
    }
    await page.getByRole('button', { name: 'Top spends' }).click();
    await page.locator('.purchase').first().click();
    await check();
    await page.keyboard.press('Escape');
    await page.click('nav a[href="#todo"]');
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

test('Drive goes both ways: payslips come in, statements are filed once', async ({ page, context }) => {
  const files = [inDrive('payslip', 'november.pdf', 'payslips'), inDrive('nameless', 'visa.pdf', 'bice')];
  const { drive } = await fakeGmail(context, undefined, undefined, { files });
  await open(page);
  await fullRun(page);
  await expect(step(page, 'Look in Drive')).toContainText('1 payslip and 1 statement of yours, 2 new');
  await expect(step(page, 'File in Drive')).toContainText('11 statements filed in Personal/statements');
  await expect(page.locator('.tray')).toContainText('13 statements in 22 emails read, and 1 payslip');
  await expect(page.locator('.tray')).toContainText('11 opened with your RUT');
  await expect(page.locator('.tray')).toContainText('1 still locked');
  const filed = drive.all.filter((f) => f.appProperties?.saldo);
  expect(filed).toHaveLength(11);
  const folder = (name: string) => drive.all.find((f) => f.name === name)!.id;
  expect(filed.filter((f) => f.parents[0] === folder('Santander')).length).toBe(3);
  expect(filed.find((f) => f.parents[0] === folder('CMR Falabella'))?.name).toMatch(
    /^2026-10-24 .*credit card 0000\.pdf$/,
  );
  expect(drive.changed).toEqual([]);

  await page.getByRole('button', { name: 'See my accounts' }).click();
  await closeMonths(page);
  await expect(month(page, 'Nov 2026')).toContainText('$1.260.000');
  // Again: nothing new is read, and nothing is filed twice.
  await page.click('nav a[href="#accounts"]');
  await page.click('#update');
  await page.getByRole('button', { name: 'See my accounts' }).waitFor();
  expect(drive.all.filter((f) => f.appProperties?.saldo)).toHaveLength(11);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await page.click('nav a[href="#home"]');
  await expect(month(page, 'Nov 2026')).toContainText('$1.260.000');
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
  const paidBack = async () => {
    await page.click('nav a[href="#spending"]');
    await page.getByRole('button', { name: 'Paid back', exact: true }).click();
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
  await paidBack();
  await expect(total).toHaveText('$1.668.125');
  await expect(page.locator('article', { hasText: 'Who paid you back' })).toContainText('work, 2 purchases');
  // The same figure everywhere, and still there after another update.
  await page.click('nav a[href="#accounts"]');
  await page.click('#update');
  await page.getByRole('button', { name: 'See my accounts' }).click();
  await page.click('nav a[href="#home"]');
  await expect(page.locator('.line', { hasText: 'Paid back to you' })).toContainText('−$1.668.125');
  await paidBack();
  await page.locator('.period select').selectOption('2026-11');
  await expect(total).toHaveText('$0');
  await page.locator('.period select').selectOption('2026-12');
  await expect(total).toHaveText('$1.668.125');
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
  await expect(tray).toContainText('12 statements in 21 emails read');
  await expect(tray).toContainText('12 still to open');
  await expect(step(page, 'Find bank emails').locator('.bar')).toBeVisible();
  await expect(tray.locator('.pile .slip')).toHaveCount(12);
  release();
  await expect(page.locator('#rutInput')).toBeVisible();
  await expect(tray).toContainText('12 statements in 22 emails read');
  await giveRut(page);
  await expect(tray).toContainText('opened with your RUT');
  await expect(tray).toContainText('1 still locked');
  await expect(tray).not.toContainText('still to open');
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
  await expect(queue.locator('[aria-current]')).toContainText(WHICH);

  // Nothing is worked out from a month whose statements are not all in.
  await page.click('nav a[href="#home"]');
  await expect(page.getByRole('heading', { name: 'December 2026' })).toBeVisible();
  await expect(page.locator('.month')).toContainText('Still open');
  await expect(page.locator('.needs')).toContainText(
    'Visa Signature 7070: you use it, but Saldo has no statement of it',
  );
  await expect(queue).toHaveCount(0);
  await page.click('nav a[href="#todo"]');
  await expect(queue).not.toContainText('Find what was paid back');
  await need(page, 'Add missing statements');
  await expect(page.locator('.now')).toContainText('Visa Signature 7070');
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
  await page.click('nav a[href="#spending"]');
  await page.getByRole('button', { name: 'Paid back', exact: true }).click();
  await expect(page.locator('article', { hasText: 'Owed to you' })).toContainText('by Ana');
  await expect(page.locator('.headline .big')).toHaveText('$0');

  await page.click('nav a[href="#home"]');
  await expect(page.getByRole('heading', { name: 'December 2026' })).toBeVisible();
  await expect(page.locator('.pace .readout')).toContainText('By day 31');
  await page.getByRole('button', { name: 'Later month' }).click();
  await expect(page.locator('.month')).toContainText('Under way');
  await page.locator('.columns [data-month="2026-10"]').click();
  await expect(page.getByRole('heading', { name: 'October 2026' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('after an upgrade the accounts are worked out again without reading email', async ({
  page,
  context,
}) => {
  const gmail = await fakeGmail(context);
  await open(page);
  await fullRun(page);
  await page.getByRole('button', { name: 'See my accounts' }).click();
  const before = await page.locator('.tile').allTextContents();
  const asked = gmail.asked.length;
  // The next version of the page expects a book made in another way.
  await context.route(/\/saldo\/app-[^/]*\.js$/, async (route) => {
    const body = await (await route.fetch()).text();
    expect(body).toMatch(/\.made!==\w+/);
    await route.fulfill({ contentType: 'text/javascript', body: body.replace(/\.made!==\w+/, '.made!==3') });
  });
  await page.click('#lock');
  await page.fill('#password', PASS);
  await page.click('#enter');
  await expect(page.locator('#toast')).toContainText('Your accounts now use closed statements only');
  expect(await page.locator('.tile').allTextContents()).toEqual(before);
  expect(gmail.asked.length).toBe(asked);
});
