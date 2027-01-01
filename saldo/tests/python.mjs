// Starts the same Python the page uses, with the pipeline and its tests ready to import.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPyodide } from 'pyodide';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const py = await loadPyodide();

const sums = await readFile(join(root, 'vendor/SHA256SUMS'), 'utf8');
for (const [, sum, name] of sums.matchAll(/^(\w{64}) [ *](\S+)\s*$/gm)) {
  const wheel = await readFile(join(root, 'vendor', name));
  if (createHash('sha256').update(wheel).digest('hex') !== sum)
    throw Error(`${name} does not match SHA256SUMS`);
  py.unpackArchive(new Uint8Array(wheel), 'wheel');
}
async function mount(from, to) {
  py.FS.mkdirTree(to);
  for (const e of await readdir(from, { withFileTypes: true })) {
    if (e.isDirectory() && e.name !== '__pycache__') await mount(join(from, e.name), `${to}/${e.name}`);
    else if (/\.(py|json)$/.test(e.name))
      py.FS.writeFile(`${to}/${e.name}`, new Uint8Array(await readFile(join(from, e.name))));
  }
}
await mount(join(root, 'pipeline'), '/work/pipeline');
await mount(join(root, 'tests/python'), '/work/tests');
py.runPython("import sys; sys.path[:0] = ['/work/pipeline', '/work/tests']");
