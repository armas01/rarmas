const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me/';
const RETRIES = 3;
const BUSY = ['rateLimitExceeded', 'userRateLimitExceeded', 'backendError'];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function problem(status, reason) {
  const busy = !status || status === 429 || status >= 500 || BUSY.includes(reason);
  let message = 'Gmail is not answering. Check your connection and try again.';
  if (status === 401) message = 'Google access expired. Try again to reconnect.';
  else if (status === 403 && !busy)
    message =
      reason === 'accessNotConfigured' || reason === 'SERVICE_DISABLED'
        ? 'The Gmail API is turned off in Saldo’s Google project.'
        : 'Google did not allow reading Gmail. Try again and accept read access.';
  else if (status === 404) message = 'That email is no longer in Gmail.';
  else if (!busy) message = `Gmail refused the request (${status}).`;
  return Object.assign(Error(message), {
    status,
    retry: busy,
    gone: status === 404,
    reconnect: status === 401 || (status === 403 && !busy),
  });
}

/** Reads one address of the Gmail API. Never writes. */
export async function gmail(path, { token, signal, fetch = globalThis.fetch, wait = sleep }) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      const limit = AbortSignal.timeout(20_000);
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
    const body = res?.status === 403 ? await res.json().catch(() => null) : null;
    const error = problem(
      res?.status ?? 0,
      body?.error?.errors?.[0]?.reason ?? body?.error?.details?.[0]?.reason,
    );
    if (!error.retry || attempt === RETRIES) throw error;
    await wait(800 * 2 ** attempt);
  }
}
