import assert from 'node:assert/strict';
import test from 'node:test';
import { gmail } from '../../app/gmail.js';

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
  return { calls, fetch, wait: async (ms) => calls.push(ms) };
}

test('asks with the token and never follows a redirect', async () => {
  const n = net(ok({ messages: [] }));
  assert.deepEqual(await gmail('messages?q=x', { token: 't', ...n }), { messages: [] });
  assert.equal(n.calls[0].url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages?q=x');
  assert.equal(n.calls[0].options.headers.Authorization, 'Bearer t');
  assert.equal(n.calls[0].options.redirect, 'error');
});

test('a busy Gmail is retried with growing waits', async () => {
  const n = net(fail(429), fail(503), Error('offline'), ok({ id: 1 }));
  assert.deepEqual(await gmail('m', { token: 't', ...n }), { id: 1 });
  const waits = n.calls.filter((c) => typeof c === 'number');
  assert.equal(waits.length, 3);
  assert.ok(waits[0] < waits[1] && waits[1] < waits[2]);
});

test('after three retries it says what happened', async () => {
  await assert.rejects(gmail('m', { token: 't', ...net(fail(500), fail(500), fail(500), fail(500)) }), {
    retry: true,
    message: /Gmail is not answering/,
  });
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
