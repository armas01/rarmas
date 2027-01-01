// The one tool: sends a PDF without its lock to the private function where Claude reads it, and keeps each answer.
import { getClient } from '../../src/scripts/owner/client.ts';
import cfg from '../../src/data/privado.json';

const URL_ = `${cfg.url}/functions/v1/read-statements`;
const TRIES = 4;

const base64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const stop = (message) => Object.assign(Error(message), { final: true });

async function post(body, { signal, wait }) {
  for (let n = 0; ; n++) {
    let answer = { error: 'Claude could not be reached. Check your connection and try again.', retry: true };
    try {
      const { data } = await getClient().auth.getSession();
      if (!data.session) throw stop('Your sign-in ended. Reload Saldo and sign in again.');
      const res = await fetch(URL_, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${data.session.access_token}`,
          apikey: cfg.key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal,
        cache: 'no-store',
      });
      if (
        res.status === 404 &&
        !(
          await res
            .clone()
            .json()
            .catch(() => null)
        )?.error
      )
        throw stop('The reading service is not installed in Supabase yet.');
      answer = await res.json();
      // Refused before reaching the function: the sign-in, not the document.
      if (!res.ok && !answer.error)
        throw stop(
          res.status === 401
            ? 'Your sign-in was not accepted. Reload Saldo and sign in again.'
            : `The reading service answered ${res.status}. Try again in a few minutes.`,
        );
    } catch (error) {
      if (signal?.aborted || error.final) throw error;
    }
    if (!answer.error) return answer;
    if (!answer.retry || n + 1 >= TRIES) throw Object.assign(Error(answer.error), { one: !!answer.one });
    await wait(2000 * 2 ** n);
    signal?.throwIfAborted();
  }
}

/** hash(bytes) · recall(name) and remember(name, text): an encrypted place on this device, so no document is paid for twice. */
export function createReader({
  hash,
  recall,
  remember,
  signal,
  wait = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  /** `original` names the document: its bytes before the lock came off. `missed`: what did not add up the first time. */
  return async function read(original, plain, missed = '') {
    const name = `read-2-${await hash(original)}${missed ? '-again' : ''}`;
    const kept = await recall(name);
    if (kept) return kept;
    const note = missed
      ? `Your first reading did not add up: ${missed}. Look again for a missed line, a wrong sign, a misread digit or the wrong opening or closing figure.`
      : '';
    const { usage, ...doc } = await post(
      { pdf: base64(plain), ...(missed && { note, again: true }) },
      { signal, wait },
    );
    await remember(name, doc);
    return { ...doc, usage };
  };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** The picture of a card, found online: { image, type, page }. Null when there is none to trust. */
export async function findPicture(card, signal) {
  const { image = '', type, page } = await post({ card }, { signal, wait: pause });
  return image && /^image\/(png|jpeg|webp)$/.test(type) ? { image, type, page } : null;
}
