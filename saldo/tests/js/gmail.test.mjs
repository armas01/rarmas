import assert from 'node:assert/strict';
import test from 'node:test';
import { cost, createPace, gmail } from '../../app/gmail.js';

const ok = (body) => new Response(JSON.stringify(body), { status: 200 });
const fail = (status, reason) =>
  new Response(JSON.stringify({ error: { errors: [{ reason }] } }), { status });
function net(...answers) {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    const a = answers.shift();
    if (a instanceof Error) throw a;
    return a;
  };
  return { calls, fetch, pace: { take: async () => {}, pause() {} }, wait: async (ms) => calls.push(ms) };
}

test('asks with the token and never follows a redirect', async () => {
  const n = net(ok({ messages: [] }));
  assert.deepEqual(await gmail('messages?q=x', { token: 't', ...n }), { messages: [] });
  assert.equal(n.calls[0].url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages?q=x');
  assert.equal(n.calls[0].options.headers.Authorization, 'Bearer t');
  assert.equal(n.calls[0].options.redirect, 'error');
});

test('a server fault or a lost connection is retried for about a minute, with growing waits', async () => {
  const n = net(fail(503), Error('offline'), fail(500), ok({ id: 1 }));
  assert.deepEqual(await gmail('m', { token: 't', ...n }), { id: 1 });
  const waits = n.calls.filter((c) => typeof c === 'number');
  assert.equal(waits.length, 3);
  assert.ok(waits[0] >= 1000 && waits[0] < waits[1] && waits[1] < waits[2]);
  const down = net(...Array.from({ length: 20 }, () => Error('offline')));
  await assert.rejects(gmail('m', { token: 't', ...down }), {
    retry: true,
    message: /Gmail is not answering/,
  });
  const total = down.calls.filter((c) => typeof c === 'number').reduce((a, b) => a + b, 0);
  assert.ok(total >= 60_000 && total < 120_000, `${total}`);
});

test('Gmail’s limit is waited out, whatever words it uses', async () => {
  const words = [
    new Response('{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}', { status: 403 }),
    new Response('{"error":{"errors":[{"reason":"rateLimitExceeded"}]}}', { status: 403 }),
    new Response('{"error":{"details":[{"reason":"RATE_LIMIT_EXCEEDED"}]}}', { status: 403 }),
    new Response('{"error":{"message":"Quota exceeded for quota metric"}}', { status: 403 }),
    new Response('{"error":{"message":"Too many concurrent requests for user"}}', { status: 429 }),
  ];
  for (const first of words) {
    const n = net(first, ok({ id: 1 }));
    assert.deepEqual(await gmail('m', { token: 't', ...n }), { id: 1 });
  }
  // A limit that takes several minutes to clear is still not an error for the person.
  const long = net(...Array.from({ length: 8 }, () => fail(429)), ok({ id: 2 }));
  assert.deepEqual(await gmail('m', { token: 't', ...long }), { id: 2 });
});

test('a limit that never clears ends with its own message', async () => {
  await assert.rejects(gmail('m', { token: 't', ...net(...Array.from({ length: 40 }, () => fail(429))) }), {
    message: /Gmail asked to slow down/,
  });
  await assert.rejects(gmail('m', { token: 't', ...net(fail(403, 'dailyLimitExceeded')) }), {
    message: /limit for today/,
    retry: false,
    reconnect: false,
  });
});

/** Time that only moves when someone waits. */
function clock() {
  let t = 0;
  return { now: () => t, wait: async (ms) => void (t += ms), pass: (ms) => (t += ms) };
}

test('it stays under Gmail’s units per minute', async () => {
  const c = clock();
  const pace = createPace({ limit: 600, window: 60_000, ...c });
  const at = [];
  for (let i = 0; i < 25; i++) {
    await pace.take(60);
    at.push(c.now());
  }
  for (const t of at) assert.ok(at.filter((x) => x > t - 60_000 && x <= t).length <= 10);
  assert.equal(at[9], 0, 'the first ones go at once');
  assert.equal(at[24], 120_000);
});

test('requests made at the same time respect it too', async () => {
  const c = clock();
  const pace = createPace({ limit: 120, window: 60_000, ...c });
  const at = await Promise.all(Array.from({ length: 6 }, () => pace.take(60).then(() => c.now())));
  for (const t of at) assert.ok(at.filter((x) => x > t - 60_000 && x <= t).length <= 2);
});

test('when Gmail says stop, everything waits, and it says for how long', async () => {
  const c = clock();
  const told = [];
  const pace = createPace({ limit: 6000, window: 60_000, ...c });
  pace.pause(20_000);
  await pace.take(60, { onWait: (ms) => told.push(ms) });
  assert.equal(c.now(), 20_000);
  assert.equal(told[0], 20_000);
});

test('each request costs what Google says', () => {
  assert.equal(cost('messages?q=x'), 5);
  assert.equal(cost('messages/abc?format=full'), 60);
  assert.equal(cost('messages/abc/attachments/def'), 20);
});

test('expired access stops at once and asks to reconnect', async () => {
  const n = net(fail(401));
  await assert.rejects(gmail('m', { token: 't', ...n }), {
    status: 401,
    reconnect: true,
    message: /Google access expired/,
  });
  assert.equal(n.calls.length, 1);
});

test('a refused permission is not the same as a rate limit', async () => {
  await assert.rejects(gmail('m', { token: 't', ...net(fail(403, 'insufficientPermissions')) }), {
    reconnect: true,
  });
  assert.deepEqual(await gmail('m', { token: 't', ...net(fail(403, 'userRateLimitExceeded'), ok({})) }), {});
});

test('a message that is gone is marked as gone', async () => {
  await assert.rejects(gmail('m', { token: 't', ...net(fail(404)) }), { status: 404, gone: true });
});

test('cancelling is not an error to retry', async () => {
  const stop = new AbortController();
  stop.abort();
  const n = net(new DOMException('x', 'AbortError'));
  await assert.rejects(gmail('m', { token: 't', signal: stop.signal, ...n }), { name: 'AbortError' });
});
