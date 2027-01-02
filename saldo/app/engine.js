// The page's side of the Python worker.
/* global __ENGINE__ */
import { INSTITUTIONS } from './institutions.js';

const { worker: WORKER, base: BASE, sources: SOURCES, wheels: WHEELS } = __ENGINE__;

export function createEngine({ previous, today, secrets, leftOut = () => [] }) {
  let worker;
  let n = 0;
  const waiting = new Map();

  function end(message) {
    worker?.terminate();
    worker = null;
    for (const { reject } of waiting.values()) reject(Object.assign(Error(message), { restart: true }));
    waiting.clear();
  }
  function call(name, args, transfer = []) {
    return new Promise((resolve, reject) => {
      if (!worker)
        return reject(Object.assign(Error('Saldo’s reader is not running. Try again.'), { restart: true }));
      waiting.set(++n, { resolve, reject });
      worker.postMessage({ n, name, args }, transfer);
    });
  }
  async function start() {
    const get = async (path) => {
      const res = await fetch(path).catch(() => null);
      if (!res?.ok)
        throw Error('Saldo’s reader could not be downloaded. Check your connection and try again.');
      return res;
    };
    const [code, sources] = await Promise.all([
      get(WORKER).then((r) => r.text()),
      get(SOURCES).then((r) => r.json()),
    ]);
    // From a blob the worker inherits this page's policy. Loaded as a file from GitHub Pages it would have none.
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    worker = new Worker(url, { type: 'module' });
    URL.revokeObjectURL(url);
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.n);
      waiting.delete(data.n);
      if (data.error) w?.reject(Error(data.error));
      else w?.resolve(data.value);
    };
    worker.onerror = () => end('Saldo’s reader stopped. Try again.');
    try {
      await call('start', {
        base: new URL(BASE, location.href).href,
        wheels: WHEELS,
        sources,
        previous: JSON.stringify(previous ?? {}),
        today,
        secrets: JSON.stringify(secrets()),
        leftOut: JSON.stringify(leftOut()),
        institutions: JSON.stringify(INSTITUTIONS),
      });
    } catch (error) {
      end(error.message);
      throw error;
    }
  }
  return {
    start,
    know: ({ ref, from = '', day }) => call('know', { ref, from, day }),
    begin: () => call('begin'),
    message: (raw) => call('message', { raw }),
    /** { state, how }: whether it opened, and with what. */
    async file(ref, bytes, password) {
      await call('secrets', { secrets: JSON.stringify(secrets()) });
      return call('file', { ref, bytes, password });
    },
    /** { state }: read, unsupported, mismatch (it does not add up) or other (not a statement). */
    read: (ref) => call('read', { ref }),
    /** What an email says was bought, or null when it is not the receipt of that purchase. */
    receipt: (raw, { amount, currency }) => call('receipt', { raw, amount, currency }),
    finish: () => call('finish'),
    stop: () => end('cancelled'),
  };
}
