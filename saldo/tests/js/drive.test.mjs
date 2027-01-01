import assert from 'node:assert/strict';
import test from 'node:test';
import { bankOfFolder, createDrive, fileName, folderOf } from '../../app/drive.js';

const FOLDER = 'application/vnd.google-apps.folder';
/** A Drive in memory. It answers the few questions Saldo asks, and refuses to change what Saldo did not make. */
function fakeDrive(files) {
  const all = files.map((f) => ({ mimeType: 'application/pdf', modifiedTime: '2026-12-01T10:00:00Z', ...f }));
  const log = [];
  let ids = 0;
  let trouble = [];
  const fetch = async (url, { method = 'GET', body, headers }) => {
    const u = new URL(url);
    log.push(`${method} ${u.pathname}`);
    assert.equal(headers.Authorization, 'Bearer t');
    const bad = trouble.shift();
    if (bad) return new Response(JSON.stringify(bad.body ?? {}), { status: bad.status });
    if (u.pathname.endsWith('/generateIds')) return Response.json({ ids: [`new${++ids}`] });
    if (method === 'POST') {
      const text = await body.text();
      const meta = JSON.parse(text.split('\r\n\r\n')[1].split('\r\n--')[0]);
      if (all.some((f) => f.id === meta.id)) return new Response('{}', { status: 409 });
      all.push({ mimeType: 'application/pdf', ...meta });
      return Response.json({ id: meta.id });
    }
    if (u.searchParams.get('alt') === 'media') return new Response('%PDF-1');
    const q = u.searchParams.get('q');
    const parent = /'([^']+)' in parents/.exec(q)[1];
    const folders = q.includes(FOLDER);
    return Response.json({
      files: all.filter((f) => f.parents.includes(parent) && (f.mimeType === FOLDER) === folders),
    });
  };
  const drive = createDrive({ token: () => 't', fetch, wait: async () => {} });
  return { drive, all, log, fail: (...list) => (trouble = list) };
}
const folder = (id, name, parent) => ({ id, name, parents: [parent], mimeType: FOLDER });
const tree = [
  folder('p', 'Personal', 'root'),
  folder('pay', 'Payslips', 'p'),
  folder('st', 'statements', 'p'),
  folder('bi', 'BICE', 'st'),
  folder('inv', 'BICE Inversiones', 'st'),
  { id: 'a', name: 'nov.pdf', parents: ['pay'], sha256Checksum: 'a'.repeat(64) },
  { id: 'b', name: 'visa.pdf', parents: ['bi'], sha256Checksum: 'b'.repeat(64) },
  {
    id: 'c',
    name: 'filed.pdf',
    parents: ['bi'],
    sha256Checksum: 'c'.repeat(64),
    appProperties: { saldo: 'x:0' },
  },
  { id: 'd', name: 'huge.pdf', parents: ['bi'], sha256Checksum: 'd'.repeat(64), size: '99000000' },
  { id: 'e', name: 'private.pdf', parents: ['p'], sha256Checksum: 'e'.repeat(64) },
];

test('reads payslips and the bank folders, and nothing else', async () => {
  const { drive } = fakeDrive(tree);
  const found = await drive.list();
  assert.deepEqual(
    found.files.map((f) => [f.id, f.bank, f.mine]),
    [
      ['a', '', false],
      ['b', 'bice', false],
      ['c', 'bice', true],
    ],
  );
  assert.equal(new TextDecoder().decode(await drive.download('a')), '%PDF-1');
});

test('files a statement in its bank’s folder, once', async () => {
  const { drive, all } = fakeDrive(tree);
  await drive.list();
  const s = { bank: 'bice', type: 'investment', last4: '', end: 20787 };
  assert.equal(
    await drive.file({ ref: 'm1:0', bytes: new Uint8Array([1]), hash: 'f'.repeat(64), statement: s }),
    'filed',
  );
  const made = all.at(-1);
  assert.deepEqual(
    [made.parents, made.name, made.appProperties],
    [['inv'], '2026-11-30 BICE investments.pdf', { saldo: 'm1:0' }],
  );
  assert.equal(
    await drive.file({ ref: 'm1:0', bytes: new Uint8Array([1]), hash: 'f'.repeat(64), statement: s }),
    'there',
  );
  assert.equal(
    await drive.file({ ref: 'zz:0', bytes: new Uint8Array([1]), hash: 'b'.repeat(64), statement: s }),
    'there',
  );
});

test('makes the folders that are missing, and only those', async () => {
  const { drive, all } = fakeDrive([folder('p', 'personal', 'root')]);
  await drive.list();
  for (const ref of ['1:0', '2:0'])
    await drive.file({
      ref,
      bytes: new Uint8Array(1),
      hash: ref.padEnd(64, '0'),
      statement: { bank: 'tenpo', type: 'card', last4: '2222', end: 20787 },
    });
  assert.deepEqual(
    all.filter((f) => f.mimeType === FOLDER).map((f) => f.name),
    ['personal', 'statements', 'Tenpo'],
  );
});

test('an upload that was cut off is not made twice', async () => {
  const { drive, all, fail } = fakeDrive(tree);
  await drive.list();
  const n = all.length;
  const s = {
    ref: 'm2:0',
    bytes: new Uint8Array(1),
    hash: '1'.repeat(64),
    statement: { bank: 'bice', type: 'card', last4: '7070', end: 20787 },
  };
  fail(null, { status: 503 });
  await drive.file(s);
  assert.equal(all.length, n + 1);
});

test('says what to do when Google refuses', async () => {
  const off = { status: 403, body: { error: { errors: [{ reason: 'accessNotConfigured' }] } } };
  for (const [answer, words, off_] of [
    [off, /Drive API is turned off/, true],
    [{ status: 403 }, /did not allow/, true],
    [{ status: 401 }, /expired/, false],
  ]) {
    const { drive, fail } = fakeDrive(tree);
    fail(answer);
    await assert.rejects(drive.list(), (e) => words.test(e.message) && !!e.without === off_);
  }
});

test('folders and names', () => {
  assert.deepEqual(
    ['Santander', 'banco de chile', 'BICE Inversiones', 'CMR Falabella', 'Other'].map(bankOfFolder),
    ['santander', 'chile', 'bice', 'falabella', ''],
  );
  assert.equal(folderOf({ bank: 'falabella', type: 'card' }), 'CMR Falabella');
  assert.equal(
    fileName({ bank: 'santander', type: 'card', last4: '0000', end: 20787 }),
    '2026-11-30 Santander credit card 0000.pdf',
  );
});
