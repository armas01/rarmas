// Renders the 1200×630 link-preview images into public/og/. Run: npm run og
// Uses Playwright's Chromium (set PW_CHROMIUM to a custom executable if needed).
import { chromium } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const load = (f) => readFile(new URL(`../src/content/${f}`, import.meta.url), 'utf8').then(JSON.parse);
import { SPAN, ridge } from '../src/motion/visuals/backdrop.ts';

const langs = [
  [
    '',
    await load('content.json'),
    {
      pro: 'Strategy & Planning · Uber Eats · AI agents',
      ai: 'Principles, checks and habits for AI-built products',
    },
  ],
  [
    '-es',
    await load('content.es.json'),
    {
      pro: 'Strategy & Planning · Uber Eats · Agentes de IA',
      ai: 'Principios, controles y hábitos para productos hechos con IA',
    },
  ],
];
const font = await readFile(
  new URL(
    '../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
    import.meta.url,
  ),
);
const logo = await readFile(new URL('../public/logo.png', import.meta.url));
const fontUrl = `data:font/woff2;base64,${font.toString('base64')}`;
const logoUrl = `data:image/png;base64,${logo.toString('base64')}`;

const views = langs.flatMap(([suffix, content, subs]) => {
  const prefix = suffix ? 'rarmas.cl/es' : 'rarmas.cl';
  return [
    { file: `pro${suffix}`, eyebrow: prefix, title: content.hero.headline, sub: subs.pro },
    { file: `ai-designing${suffix}`, eyebrow: `${prefix}/ai-designing`, title: 'AI Designing', sub: subs.ai },
    {
      file: `card${suffix}`,
      eyebrow: `${prefix}/card`,
      title: content.card.name,
      sub: `${content.card.role} · ${content.card.org}`,
    },
  ];
});

// The landscape of the site: stars, three ridges, and the rider on the nearest one.
const W = 1200;
const H = 630;
const heights = [215, 145, 62];
const top = (layer, x) => H - ridge(layer, 0.08 + (x / W) * (SPAN - 0.3)) * heights[layer];
const ridges = heights
  .map((_, layer) => {
    const line = Array.from({ length: 121 }, (_, i) => `${i * 10} ${top(layer, i * 10).toFixed(1)}`).join(
      ' L',
    );
    return `<path d="M0 ${H} L${line} L${W} ${H} Z" fill="#08080d" opacity="${[0.4, 0.65, 1][layer]}"/><path d="M${line}" fill="none" stroke="#fff" stroke-opacity="${[0.12, 0.14, 0.32][layer]}" stroke-width="1.5"/>`;
  })
  .join('');
let seed = 11;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const stars = Array.from(
  { length: 150 },
  () =>
    `<circle cx="${(rand() * W).toFixed(0)}" cy="${(rand() ** 1.3 * 470).toFixed(0)}" r="${(0.6 + rand() * 1.1).toFixed(1)}" fill="#fff" opacity="${(0.2 + rand() * 0.55).toFixed(2)}"/>`,
).join('');
const three = [
  [905, 205],
  [1000, 92],
  [1092, 158],
];
const rider = 1010;
const landscape = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="position:absolute;inset:0">
<defs><radialGradient id="glow"><stop offset="0" stop-color="#fff"/><stop offset=".22" stop-color="#fff"/><stop offset=".3" stop-color="#7aa2ff" stop-opacity=".55"/><stop offset="1" stop-color="#7aa2ff" stop-opacity="0"/></radialGradient></defs>
${stars}<path d="M${three.map((p) => p.join(' ')).join(' L')}" fill="none" stroke="#9db8ff" stroke-opacity=".6" stroke-width="2"/>
${three.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="19" fill="url(#glow)"/>`).join('')}${ridges}
<g transform="translate(${rider - 32} ${(top(2, rider) - 44).toFixed(1)}) scale(1.35)" fill="none" stroke="#f5f5f7" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
<path d="M39 15 L92 6 V32 Z" fill="#ffecc4" fill-opacity=".16" stroke="none"/><circle cx="10" cy="26" r="6.5"/><circle cx="37" cy="26" r="6.5"/>
<path d="M10 26 L17 17 H30 L37 26 M30 17 L33 11 H37 M14 17 H7 V11 H14 Z M17 17 L24 25 L31 18 M20 16 L22 7 L31 12"/><circle cx="23" cy="4" r="3.6" fill="#f5f5f7" stroke="none"/></g></svg>`;

const html = (v) => `<!doctype html><html><head><style>
@font-face { font-family: M; src: url(${fontUrl}) format('woff2'); font-weight: 200 800; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; font-family: M; color: #f5f5f7; background: radial-gradient(760px 560px at 84% 16%, rgb(48 104 240 / .5), rgb(48 104 240 / .2) 38%, transparent), linear-gradient(#07080f, #0a0e1e 55%, #16234f); overflow: hidden; position: relative; }
.wrap { position: absolute; inset: 64px 80px; display: flex; flex-direction: column; gap: 44px; }
.top { display: flex; align-items: center; gap: 16px; font-size: 26px; font-weight: 600; color: rgb(245 245 247 / .82); }
.top img { width: 52px; height: 52px; padding: 7px; border-radius: 14px; background: #fff; }
h1 { font-size: ${v.title.length > 20 ? 88 : 120}px; font-weight: 800; letter-spacing: -0.045em; line-height: 1.02; max-width: 800px; text-wrap: balance; }
p { margin-top: 22px; font-size: 32px; font-weight: 600; color: #a9c1ff; }
</style></head><body>${landscape}
<div class="wrap"><div class="top"><img src="${logoUrl}">Rodo Armas · ${v.eyebrow}</div>
<div><h1>${v.title}</h1><p>${v.sub}</p></div></div></body></html>`;

await mkdir(new URL('../public/og/', import.meta.url), { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
);
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const v of views) {
  await page.setContent(html(v));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: fileURLToPath(new URL(`../public/og/${v.file}.png`, import.meta.url)) });
  console.log(`og/${v.file}.png`);
}
await browser.close();
