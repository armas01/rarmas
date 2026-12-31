// Builds Saldo into public/saldo/: the page, the Python pipeline and the Python that runs it.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'saldo');
const out = join(root, 'public/saldo');
const require = createRequire(import.meta.url);
const pyodide = dirname(require.resolve('pyodide/package.json'));
const version = JSON.parse(await readFile(join(pyodide, 'package.json'), 'utf8')).version;
const hash = (data) => createHash('sha256').update(data).digest('hex');
const named = async (name, ext, data) => {
  const file = `${name}-${hash(data).slice(0, 12)}.${ext}`;
  await writeFile(join(out, file), data);
  return file;
};

await rm(out, { recursive: true, force: true });
const py = join(out, 'py', version);
await mkdir(py, { recursive: true });

// Python itself, and its two libraries, checked against their known hashes.
for (const f of [
  'pyodide.mjs',
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
  'pyodide-lock.json',
])
  await cp(join(pyodide, f), join(py, f));
const wheels = [];
for (const [, sum, name] of (await readFile(join(src, 'vendor/SHA256SUMS'), 'utf8')).matchAll(
  /^(\w{64}) [ *](\S+)\s*$/gm,
)) {
  const data = await readFile(join(src, 'vendor', name));
  if (hash(data) !== sum) throw Error(`${name} does not match SHA256SUMS`);
  await writeFile(join(py, name), data);
  wheels.push(name);
}
if (wheels.length !== 2) throw Error('Expected two libraries in SHA256SUMS');

// The pipeline.
const sources = {};
async function collect(dir) {
  for (const e of (await readdir(join(src, 'pipeline', dir), { withFileTypes: true })).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    if (e.isDirectory() && e.name !== '__pycache__') await collect(`${dir}/${e.name}`);
    else if (e.name.endsWith('.py'))
      sources[`${dir}/${e.name}`] = await readFile(join(src, 'pipeline', dir, e.name), 'utf8');
  }
}
await collect('saldo');
const engine = {
  base: `/saldo/py/${version}/`,
  wheels,
  sources: `/saldo/${await named('pipeline', 'json', JSON.stringify(sources))}`,
  worker: `/saldo/${await named('worker', 'js', await bundle(join(src, 'app/worker.js')))}`,
};

async function bundle(entry, format = 'esm') {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    write: false,
    format,
    target: 'es2022',
  });
  return outputFiles[0].contents;
}

// The page. What is only needed later goes in its own file.
const app = await build({
  entryPoints: { door: join(src, 'app/door.js') },
  bundle: true,
  splitting: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  outdir: out,
  entryNames: '[name]-[hash]',
  chunkNames: '[name]-[hash]',
  define: { __ENGINE__: JSON.stringify(engine) },
  metafile: true,
});
const appFile = Object.entries(app.metafile.outputs)
  .find(([, o]) => o.entryPoint?.endsWith('app/door.js'))[0]
  .split('/')
  .pop();
await cp(
  join(root, 'node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'),
  join(out, 'manrope.woff2'),
);
const { outputFiles } = await build({
  entryPoints: [join(src, 'app/style.css')],
  bundle: true,
  minify: true,
  write: false,
  external: ['*.woff2'],
  target: 'es2022',
});
const css = await named('style', 'css', outputFiles[0].contents);
await cp(join(src, 'app/art'), join(out, 'art'), { recursive: true });

for (const page of ['index', 'oauth', 'confirm']) {
  let html = (await readFile(join(src, `app/${page}.html`), 'utf8')).replace(
    'href="style.css"',
    `href="/saldo/${css}"`,
  );
  if (page === 'index') html = html.replace('src="door.js"', `src="/saldo/${appFile}"`);
  else
    html = html.replace(
      `src="${page}.js"`,
      `src="/saldo/${await named(page, 'js', await bundle(join(src, `app/${page}.js`), 'iife'))}"`,
    );
  await writeFile(join(out, `${page}.html`), html);
}
console.log(`Saldo built: ${appFile}, Python ${version}`);
