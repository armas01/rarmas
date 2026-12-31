// Is the site up and serving the right files? Used after each deploy and by the uptime check.
// Run: node scripts/smoke.mjs https://rarmas.cl
const base = process.argv[2]?.replace(/\/$/, '');
if (!base) {
  console.error('usage: node scripts/smoke.mjs <base url>');
  process.exit(2);
}

const html = /^text\/html/;
// [path, expected content type, text the body must contain]
const checks = [
  ['/', html, 'id="beyond"'],
  ['/es/', html, 'lang="es-CL"'],
  ['/card/', html, 'data-card'],
  ['/es/card/', html, 'Guardar contacto'],
  ['/ai-designing/', html, 'AI Designing'],
  ['/privacy/', html, 'Do Not Track'],
  // GitHub Pages says text/x-vcard and application/pdf. The local static server has no type for
  // either; the start of the body still proves which file it is.
  ['/rodo-armas.vcf', /^(text\/(x-)?vcard|application\/octet-stream)/, 'BEGIN:VCARD'],
  ['/cv/Rodo-Armas-CV.pdf', /^application\/(pdf|octet-stream)/, '%PDF-'],
  ['/robots.txt', /^text\/plain/, 'User-agent'],
  ['/sitemap-index.xml', /^(application|text)\/xml/, '<sitemapindex'],
  ['/og/pro.png', /^image\/png/, 'PNG'],
];

// Two retries. Worst case: 3 x 10 s + 2 s + 5 s, under a minute, as all paths run at once.
const waits = [2000, 5000];
const TIMEOUT = 10_000;

async function problem(path, type, text) {
  try {
    const res = await fetch(base + path, { signal: AbortSignal.timeout(TIMEOUT), cache: 'no-store' });
    const got = res.headers.get('content-type') ?? 'none';
    const body = await res.text();
    if (res.status !== 200) return `status ${res.status}`;
    if (!type.test(got)) return `content type ${got}`;
    if (!body.includes(text)) return `does not contain "${text}"`;
    return null;
  } catch (err) {
    return err.cause?.code ?? err.message;
  }
}

async function check([path, type, text]) {
  let why = await problem(path, type, text);
  for (const wait of waits) {
    if (!why) break;
    await new Promise((done) => setTimeout(done, wait));
    why = await problem(path, type, text);
  }
  console.log(why ? `FAIL ${path}: ${why}` : `ok   ${path}`);
  return !why;
}

const results = await Promise.all(checks.map(check));
const failed = results.filter((ok) => !ok).length;
console.log(failed ? `${failed} of ${checks.length} checks failed` : `All ${checks.length} checks passed`);
process.exitCode = failed ? 1 : 0;
