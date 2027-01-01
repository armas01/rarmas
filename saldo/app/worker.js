// Python, away from the screen. Started from a blob, so it inherits the page's policy and cannot reach any other address.
// It is given emails and files, never the Google token or the vault.
let py;
let run;

const work = {
  async start({ base, wheels, sources, previous, today, secrets, leftOut }) {
    if (!py) {
      const { loadPyodide } = await import(`${base}pyodide.mjs`);
      py = await loadPyodide({ indexURL: base });
      for (const name of wheels) {
        const res = await fetch(base + name);
        if (!res.ok) throw Error('Saldo’s reader could not be downloaded.');
        py.unpackArchive(new Uint8Array(await res.arrayBuffer()), 'wheel');
      }
      py.FS.mkdirTree('/saldo/saldo');
      for (const [path, text] of Object.entries(sources)) py.FS.writeFile(`/saldo/${path}`, text);
      py.runPython('import sys; sys.path.insert(0, "/saldo")');
    }
    run?.destroy();
    run = py.pyimport('saldo.run').Run(previous, today, secrets, leftOut);
  },
  secrets: ({ secrets }) => void (run.secrets = py.pyimport('json').loads(secrets)),
  know: ({ ref, from, day }) => void run.know(ref, from, day),
  query: () => run.query(),
  message: ({ raw }) => JSON.parse(run.message(JSON.stringify(raw))),
  file({ ref, bytes, password }) {
    const answer = JSON.parse(run.file(ref, bytes, password ?? null));
    const plain = run.plain;
    if (plain) {
      answer.plain = plain.toJs();
      plain.destroy();
    }
    return answer;
  },
  told: ({ ref, doc }) => JSON.parse(run.told(ref, JSON.stringify(doc))),
  finish: () => JSON.parse(run.finish()),
};

self.onmessage = async ({ data: { n, name, args } }) => {
  try {
    self.postMessage({ n, value: await work[name](args ?? {}) });
  } catch (error) {
    // Python's errors can quote what it was reading, so only their kind is passed on.
    const kind = /(\w+(?:Error|Exception))\b/.exec(String(error?.message ?? error))?.[1] ?? 'Error';
    self.postMessage({
      n,
      error:
        name === 'start'
          ? 'Saldo’s reader could not start. Check your connection and try again.'
          : `Saldo’s reader stopped (${kind}). Try again.`,
    });
  }
};
