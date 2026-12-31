// Privacy page, footer link, preview images and the smoke test used by CI and uptime checks.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';

const pages = [
  { path: '/privacy/', home: '/', title: 'Privacy', optOut: 'Do Not Track', link: 'Privacy' },
  { path: '/es/privacy/', home: '/es/', title: 'Privacidad', optOut: 'Do Not Track', link: 'Privacidad' },
];

for (const p of pages) {
  test(`${p.path} says what is counted and how to opt out`, async ({ page }) => {
    await page.goto(p.path);
    await expect(page.locator('h1')).toHaveText(p.title);
    await expect(page.locator('main h2')).toHaveCount(5);
    await expect(page.locator('main')).toContainText(p.optOut);
    await expect(page.locator('header nav a[aria-current="page"]')).toHaveCount(0);
    await expect(page.locator('header .nav-links a').first()).toHaveAttribute('href', `${p.home}#work`);
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id),
    ).toEqual([]);
  });

  test(`the footer of ${p.home} links to ${p.path} with a 44px target`, async ({ page }) => {
    await page.goto(p.home);
    const link = page.locator('footer').getByRole('link', { name: p.link, exact: true });
    await link.scrollIntoViewIfNeeded();
    const box = await link.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`:\\d+${p.path}$`));
  });

  test(`${p.path} offers the contact address as a mail link`, async ({ page }) => {
    await page.goto(p.path);
    const link = page.locator('main a[href^="mailto:"]');
    const box = await link.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page.locator('[data-email-menu]')).toBeVisible();
  });

  test(`${p.path} fits a 320px phone`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(p.path);
    const wider = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(wider).toBeLessThanOrEqual(0);
  });
}

test('the local server names the type of the PDF and the contact file', async ({ request }) => {
  const pdf = await request.get('/cv/Rodo-Armas-CV.pdf');
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  const vcf = await request.get('/rodo-armas.vcf');
  expect(vcf.headers()['content-type']).toContain('text/vcard');
});

test('preview images exist for each space, and none for the old Personal page', async ({ request }) => {
  for (const name of ['pro', 'card', 'ai-designing'])
    for (const suffix of ['', '-es'])
      expect((await request.get(`/og/${name}${suffix}.png`)).ok(), `${name}${suffix}`).toBe(true);
  for (const suffix of ['', '-es'])
    expect(existsSync(`public/og/life${suffix}.png`), `life${suffix}`).toBe(false);
});

test('the public CV data states the current role and only allowed figures', () => {
  const cv = readFileSync('scripts/cv/cv.json', 'utf8');
  expect(cv).toContain('Strategy & Planning Analyst');
  expect(cv).not.toContain('Coordinator');
  // phone shapes: a country code, or a long run of digits
  expect(cv).not.toMatch(/\+\s?\d{1,3}[\s().-]*\d/);
  expect(cv).not.toMatch(/\d(?:[\s().-]?\d){7,}/);
  // percentages, multipliers and amounts
  expect((cv.match(/\d+(?:[.,]\d+)?\s?%/g) ?? []).filter((m) => m !== '1%')).toEqual([]);
  expect(cv).not.toMatch(/\d\s?[x×](?![a-z])/i);
  const amounts = cv.match(/\$\s?\d+(?:[.,]\d+)*(?:\s?[KMB]\b)?/g) ?? [];
  expect(amounts.filter((m) => m !== '$100')).toEqual([]);
});

// ---------------------------------------------------------------- smoke test

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.vcf': 'text/x-vcard', // what GitHub Pages sends
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.png': 'image/png',
};

const fixtures: Record<string, string> = {
  'index.html': '<section id="beyond"></section>',
  'es/index.html': '<html lang="es-CL"></html>',
  'card/index.html': '<main data-card></main>',
  'es/card/index.html': '<a>Guardar contacto</a>',
  'ai-designing/index.html': '<h1>AI Designing</h1>',
  'privacy/index.html': '<p>Do Not Track</p>',
  'rodo-armas.vcf': 'BEGIN:VCARD',
  'cv/Rodo-Armas-CV.pdf': '%PDF-1.4',
  'robots.txt': 'User-agent: *',
  'sitemap-index.xml': '<sitemapindex/>',
  'og/pro.png': 'PNG',
};

async function folder(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'smoke-'));
  for (const [name, body] of Object.entries(files)) {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), body);
  }
  return root;
}

async function serve(root: string, override: Record<string, string> = {}) {
  const server = createServer(async (req, res) => {
    try {
      let file = join(root, new URL(req.url!, 'http://localhost').pathname);
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': { ...types, ...override }[extname(file)] }).end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/html' }).end('Not found');
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { server: server as Server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

const smoke = (url: string) =>
  new Promise<{ code: number; out: string }>((done) =>
    execFile(process.execPath, ['scripts/smoke.mjs', url], (err, stdout, stderr) =>
      done({ code: err ? Number(err.code) : 0, out: stdout + stderr }),
    ),
  );

async function smokeFolder(root: string) {
  const { url, server } = await serve(root);
  try {
    return await smoke(url);
  } finally {
    server.close();
    await rm(root, { recursive: true, force: true });
  }
}

test.describe('smoke test', () => {
  test.describe.configure({ timeout: 90_000 });

  test('passes when every file is served', async () => {
    const run = await smokeFolder(await folder(fixtures));
    expect(run.out).toContain('All 11 checks passed');
    expect(run.code).toBe(0);
  });

  test('passes on the built site', async () => {
    const root = await folder({});
    await cp('dist', root, { recursive: true });
    // Another part of the site; stand in for it only when this build does not have it.
    if (!existsSync(join(root, 'ai-designing/index.html'))) {
      await mkdir(join(root, 'ai-designing'), { recursive: true });
      await writeFile(join(root, 'ai-designing/index.html'), fixtures['ai-designing/index.html']);
    }
    const run = await smokeFolder(root);
    expect(run.out).toContain('All 11 checks passed');
    expect(run.code).toBe(0);
  });

  test('fails when a file comes with the wrong type', async () => {
    // same bytes under a name the server has no type for
    const root = await folder(fixtures);
    const { url, server } = await serve(root, { '.pdf': 'application/octet-stream' });
    try {
      const run = await smoke(url);
      expect(run.out).toContain('/cv/Rodo-Armas-CV.pdf: content type');
      expect(run.code).toBe(1);
    } finally {
      server.close();
      await rm(root, { recursive: true, force: true });
    }
  });

  test('fails and names the page when one is missing', async () => {
    const rest = { ...fixtures };
    delete rest['privacy/index.html'];
    const run = await smokeFolder(await folder(rest));
    expect(run.out).toContain('/privacy/');
    expect(run.out).toContain('404');
    expect(run.code).toBe(1);
  });

  test('fails when a page is served but is not the expected one', async () => {
    const run = await smokeFolder(await folder({ ...fixtures, 'card/index.html': '<p>parked domain</p>' }));
    expect(run.out).toContain('/card/');
    expect(run.code).toBe(1);
  });
});
