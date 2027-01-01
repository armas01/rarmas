const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me/';
// Google allows each person 6,000 units a minute, and one whole email costs 60: about 100 emails a minute.
// https://developers.google.com/workspace/gmail/api/guides/quotas
const UNITS_A_MINUTE = 5400;
const MINUTE = 60_000;
const LONGEST_WAIT = 32_000;
const FAULT_RETRIES = 6; // 1 + 2 + 4 + 8 + 16 + 32 seconds
const LIMIT_RETRIES = 12; // about five minutes

/** What a request costs, by Google's table. */
export function cost(path) {
  if (path.includes('/attachments/')) return 20;
  return path.startsWith('messages/') ? 60 : 5;
}

function sleep(ms, signal) {
  return new Promise((done, fail) => {
    const stop = () => (clearTimeout(timer), fail(new DOMException('Cancelled', 'AbortError')));
    if (signal?.aborted) return fail(new DOMException('Cancelled', 'AbortError'));
    const timer = setTimeout(() => (signal?.removeEventListener('abort', stop), done()), ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** Lets requests through only as fast as Gmail accepts them, one queue for the whole page. */
export function createPace({
  limit = UNITS_A_MINUTE,
  window = MINUTE,
  now = () => performance.now(),
  wait = sleep,
} = {}) {
  let spent = []; // [when, units] of the last minute
  let closedUntil = 0;
  let queue = Promise.resolve();

  function delay(units) {
    const t = now();
    spent = spent.filter(([when]) => when > t - window);
    let left = spent.reduce((n, [, u]) => n + u, 0) + units - limit;
    let until = closedUntil;
    for (const [when, u] of spent) {
      if (left <= 0) break;
      left -= u;
      until = Math.max(until, when + window);
    }
    return Math.max(0, until - t);
  }
  async function turn(units, { signal, onWait }) {
    for (let ms; (ms = delay(units)) > 0;) {
      onWait?.(ms);
      await wait(ms, signal);
    }
    spent.push([now(), units]);
  }
  return {
    take(units, options = {}) {
      const mine = queue.then(() => turn(units, options));
      queue = mine.catch(() => {});
      return mine;
    },
    /** Gmail said stop: nobody asks again before this. */
    pause: (ms) => void (closedUntil = Math.max(closedUntil, now() + ms)),
  };
}
const shared = createPace();
/** Emails read in a minute, for telling how long is left. */
export const EMAILS_A_MINUTE = UNITS_A_MINUTE / 60;

function problem(status, body) {
  const reason =
    body?.error?.errors?.[0]?.reason ?? body?.error?.details?.find((d) => d.reason)?.reason ?? '';
  const words = `${reason} ${body?.error?.message ?? ''}`;
  const today = /daily/i.test(words);
  const limit = status === 429 || (status === 403 && !today && /rate.?limit|quota|too many/i.test(words));
  const fault = !status || status >= 500;
  let message = 'Gmail is not answering. Check your connection and try again.';
  if (limit) message = 'Gmail asked to slow down and has not let go yet. Try again in a few minutes.';
  else if (status === 401) message = 'Google access expired. Try again to reconnect.';
  else if (status === 403 && today) message = 'Gmail’s limit for today was reached. Try again tomorrow.';
  else if (status === 403)
    message = /accessNotConfigured|SERVICE_DISABLED/.test(reason)
      ? 'The Gmail API is turned off in Saldo’s Google project.'
      : 'Google did not allow reading Gmail. Try again and accept read access.';
  else if (status === 404) message = 'That email is no longer in Gmail.';
  else if (!fault) message = `Gmail refused the request (${status}).`;
  return Object.assign(Error(message), {
    status,
    limit,
    retry: limit || fault,
    gone: status === 404,
    reconnect: status === 401 || (status === 403 && !limit && !today),
  });
}

/** Reads one address of the Gmail API. Never writes. Waits its turn, and waits out Gmail's limits by itself. */
export async function gmail(
  path,
  { token, signal, onWait, fetch = globalThis.fetch, wait = sleep, pace = shared },
) {
  for (let attempt = 0; ; attempt++) {
    await pace.take(cost(path), { signal, onWait: (ms) => ms > 1500 && onWait?.(ms, true) });
    let res;
    try {
      const limit = AbortSignal.timeout(30_000);
      res = await fetch(BASE + path, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, limit]) : limit,
      });
      if (res.ok) return await res.json();
    } catch (error) {
      if (signal?.aborted) throw error;
      res = null;
    }
    const error = problem(res?.status ?? 0, res ? await res.json().catch(() => null) : null);
    if (!error.retry || attempt >= (error.limit ? LIMIT_RETRIES : FAULT_RETRIES)) throw error;
    const ms = Math.min(1000 * 2 ** attempt, LONGEST_WAIT) + Math.random() * 500;
    if (error.limit) pace.pause(ms);
    if (ms > 1500) onWait?.(ms);
    await wait(ms, signal);
  }
}
