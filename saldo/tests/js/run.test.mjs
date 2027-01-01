import assert from 'node:assert/strict';
import test from 'node:test';
import { createRun, STEPS } from '../../app/run.js';

const book = {
  accounts: [{ key: 'a' }],
  movements: [{}, {}],
  questions: [],
  review: [],
  joined: 1,
  waiting: [],
  links: {},
};
/** A run with every outside part replaced; `over` changes one of them. */
function setup(over = {}) {
  const log = [];
  const deps = {
    connect: async () => (log.push('connect'), 'token'),
    gmail: async (path) => {
      log.push(path.split('?')[0]);
      if (path.startsWith('messages?')) return { messages: [{ id: 'm1' }, { id: 'm2' }] };
      if (path.includes('/attachments/')) return { data: 'JVBERg' };
      return { id: path.split('/')[1].split('?')[0] };
    },
    engine: {
      start: async () => log.push('start'),
      know: async (f) => log.push(`know:${f.ref}`),
      query: async () => 'q',
      message: async (raw) =>
        raw.id === 'm1'
          ? { is: 'statement', from: 'Aurora', day: 1, files: [{ index: 0, attachment: 'x' }] }
          : { is: 'other', files: [] },
      file: async (ref, bytes, password) => (
        log.push(`file:${password ?? ''}`),
        { state: 'opened', how: 'yours', plain: new Uint8Array([7]) }
      ),
      told: async (ref, doc) => ({ kind: 'statement', name: 'Aurora', missed: '', ...doc }),
      finish: async () => book,
      stop: () => log.push('stop'),
    },
    stored: async () => null,
    save: async () => log.push('save'),
    reader: async (original, plain, missed) => (log.push(`read${missed ? ':again' : ''}`), {}),
    askId: async () => false,
    waiting: [],
    drive: {
      list: async () => (log.push('list'), { files: [] }),
      download: async (id) => (log.push(`download:${id}`), new Uint8Array([1])),
      file: async (f) => (log.push(`filed:${f.ref}`), 'filed'),
    },
    canDrive: () => true,
    hash: async () => 'f'.repeat(64),
    toFile: () => [{ ref: 'm1:0', statement: {} }],
    filed: async (refs) => log.push(`mark:${refs}`),
    ...over,
  };
  const run = createRun({ ...deps, gmail: (...a) => deps.gmail(...a) });
  return { run, log, deps, states: () => run.steps.map((s) => s.state) };
}

test('goes once through the nine steps, in order', async () => {
  const { run, log, states } = setup();
  assert.deepEqual(STEPS, [
    'Connect Google',
    'Find statements',
    'Look in Drive',
    'Open them',
    'Read with Claude',
    'Work out accounts',
    'Save encrypted',
    'Find card pictures',
    'File in Drive',
  ]);
  assert.equal(await run.go(), true);
  assert.deepEqual(states(), Array(9).fill('done'));
  assert.deepEqual(log, [
    'connect',
    'start',
    'messages',
    'messages/m1',
    'messages/m2',
    'list',
    'messages/m1/attachments/x',
    'file:',
    'read',
    'save',
    'filed:m1:0',
    'mark:m1:0',
  ]);
  assert.match(run.steps[1].text, /1 new PDF in 2 emails/);
  assert.match(run.steps[4].text, /1 read, all add up/);
  assert.match(run.steps[3].text, /1 of 1 opened/);
});

test('a failure stops there, saves nothing and continues from that step', async () => {
  let broken = true;
  const s = setup();
  const file = s.deps.engine.file;
  s.deps.engine.file = async (...a) => {
    if (broken) throw Object.assign(Error('Gmail is not answering. Try again in a moment.'), { retry: true });
    return file(...a);
  };
  assert.equal(await s.run.go(), false);
  assert.deepEqual(s.states(), [
    'done',
    'done',
    'done',
    'failed',
    'waiting',
    'waiting',
    'waiting',
    'waiting',
    'waiting',
  ]);
  assert.equal(s.run.steps[3].error, 'Gmail is not answering. Try again in a moment.');
  assert.ok(!s.log.includes('save'));
  broken = false;
  s.log.length = 0;
  assert.equal(await s.run.go(), true);
  assert.ok(!s.log.includes('messages') && !s.log.includes('connect'), 'what was done is not done again');
});

test('expired access halfway asks to reconnect and carries on', async () => {
  const s = setup();
  const gmail = s.deps.gmail;
  let expired = true;
  s.deps.gmail = async (path, token) => {
    if (path.startsWith('messages/m2') && expired)
      throw Object.assign(Error('Google access expired.'), { reconnect: true });
    return gmail(path, token);
  };
  assert.equal(await s.run.go(), false);
  assert.equal(s.run.steps[1].state, 'failed');
  expired = false;
  s.log.length = 0;
  assert.equal(await s.run.go(), true);
  assert.equal(s.log[0], 'connect');
  assert.ok(!s.log.includes('messages/m1'), 'the email already read is not read again');
});

test('one bad file becomes a note and the rest goes on', async () => {
  for (const [state, note] of [
    ['locked', /password/],
    ['unreadable', /damaged/],
  ]) {
    const s = setup();
    s.deps.engine.file = async () => ({ state });
    assert.equal(await s.run.go(), true);
    assert.equal(s.run.steps[3].state, 'notes');
    assert.equal(s.run.notes.length, 1);
    assert.match(s.run.notes[0].text, note);
    assert.equal(s.run.notes[0].locked, state === 'locked');
  }
});

test('an email that is gone does not stop the run', async () => {
  const s = setup();
  const gmail = s.deps.gmail;
  s.deps.gmail = async (p, t) => {
    if (p.startsWith('messages/m2')) throw Object.assign(Error('gone'), { gone: true });
    return gmail(p, t);
  };
  assert.equal(await s.run.go(), true);
  assert.equal(s.run.steps[1].state, 'notes');
});

test('a password typed in later opens the file and saves again', async () => {
  const s = setup({ stored: async () => new Uint8Array([1]) });
  s.deps.engine.file = async (ref, bytes, password) => ({
    state: password === 'right' ? 'opened' : 'locked',
    how: 'password',
    plain: new Uint8Array([7]),
  });
  await s.run.go();
  assert.equal(await s.run.unlock('m1:0', 'wrong'), false);
  s.log.length = 0;
  assert.equal(await s.run.unlock('m1:0', 'right'), true);
  assert.deepEqual([s.run.notes, s.log], [[], ['read', 'save', 'filed:m1:0', 'mark:m1:0']]);
});

test('statements still locked from before are tried again', async () => {
  const s = setup({
    waiting: [{ ref: 'old:0' }],
    stored: async (ref) => (ref === 'old:0' ? new Uint8Array([1]) : null),
  });
  await s.run.go();
  assert.match(s.run.steps[3].text, /2 of 2 opened/);
});

test('cancelling saves nothing and stops Python', async () => {
  const s = setup();
  s.deps.engine.finish = async () => (s.run.cancel(), book);
  assert.equal(await s.run.go(), false);
  assert.ok(!s.log.includes('save') && s.log.includes('stop'));
  assert.equal(s.run.cancelled, true);
});

test('if Python cannot start, trying again starts it', async () => {
  const s = setup();
  let broken = true;
  s.deps.engine.start = async () => {
    s.log.push('start');
    if (broken) throw Error('could not be downloaded');
  };
  assert.equal(await s.run.go(), false);
  assert.equal(s.run.steps[0].state, 'failed');
  broken = false;
  s.log.length = 0;
  assert.equal(await s.run.go(), true);
  assert.deepEqual(s.log.slice(0, 2), ['start', 'messages'], 'Google is not asked again');
});

test('a password typed after a failure does not save half a run', async () => {
  let broken = true;
  const s = setup({ stored: async () => null });
  s.deps.engine.message = async (raw) => ({
    is: 'statement',
    from: 'Aurora',
    day: 1,
    files: [{ index: 0, attachment: raw.id }],
  });
  const gmail = s.deps.gmail;
  s.deps.gmail = async (p, t) => {
    if (broken && p.includes('attachments/m2'))
      throw Object.assign(Error('Google access expired.'), { reconnect: true });
    return gmail(p, t);
  };
  s.deps.engine.file = async (ref, bytes, password) => ({
    state: ref === 'm1:0' && password !== 'right' ? 'locked' : 'opened',
    how: 'password',
    plain: new Uint8Array([7]),
  });
  assert.equal(await s.run.go(), false);
  assert.equal(await s.run.unlock('m1:0', 'right'), true);
  assert.ok(!s.log.includes('save'), 'the run is not finished yet');
  assert.equal(s.run.steps[3].state, 'failed');
  assert.equal(s.run.complete, false);
  broken = false;
  assert.equal(await s.run.go(), true);
  assert.match(s.run.steps[3].text, /2 of 2 opened/);
  assert.equal(s.run.complete, true);
});

test('if Python dies, trying again starts it and reads everything again', async () => {
  const s = setup();
  let dead = true;
  s.deps.engine.file = async () => {
    if (dead) throw Object.assign(Error('Saldo’s reader stopped. Try again.'), { restart: true });
    return { state: 'opened', plain: new Uint8Array([7]) };
  };
  assert.equal(await s.run.go(), false);
  dead = false;
  s.log.length = 0;
  assert.equal(await s.run.go(), true);
  assert.deepEqual(s.log.slice(0, 4), ['start', 'messages', 'messages/m1', 'messages/m2']);
});

test('a long mailbox says how long is left', async () => {
  const s = setup();
  const ids = Array.from({ length: 270 }, (_, i) => ({ id: `m${i}` }));
  const said = new Set();
  s.deps.gmail = async (path) => {
    said.add(s.run.steps[1].text);
    return path.startsWith('messages?') ? { messages: ids } : { id: path.split('/')[1] };
  };
  s.deps.engine.message = async () => ({ is: 'other', files: [] });
  await s.run.go();
  assert.ok(
    [...said].some((t) => /of 270 read, about 3 min left/.test(t)),
    [...said].slice(0, 5).join('|'),
  );
  assert.ok([...said].some((t) => /less than a minute left/.test(t)));
});

test('while Gmail makes it wait, the step says so', async () => {
  const s = setup();
  const gmail = s.deps.gmail;
  let seen = '';
  s.deps.gmail = async (path, token, signal, onWait) => {
    if (path.startsWith('messages/m2')) {
      onWait(20_000);
      seen = s.run.steps[1].text;
    }
    return gmail(path, token);
  };
  await s.run.go();
  assert.match(seen, /Gmail asked for a pause/);
  assert.doesNotMatch(s.run.steps[1].text, /pause/);
});

test('a payslip in Drive is read once, and your own filed copies are not', async () => {
  const s = setup({ known: async (ref) => ref.startsWith('b') });
  const f = (id, over) => ({
    id,
    name: `${id}.pdf`,
    from: '',
    hash: id.repeat(64),
    day: 1,
    mine: false,
    payslip: true,
    ...over,
  });
  s.deps.drive.list = async () => ({
    files: [f('a'), f('b'), f('c', { mine: true }), f('d', { payslip: false, from: 'Aurora' })],
  });
  assert.equal(await s.run.go(), true);
  assert.deepEqual(
    s.log.filter((l) => /download|know/.test(l)),
    ['download:a', `know:${'a'.repeat(24)}:0`, 'download:d', `know:${'d'.repeat(24)}:0`],
  );
  assert.deepEqual([s.run.counts.payslips, s.run.counts.inDrive, s.run.papers().length], [2, 1, 3]);
});

test('without Drive the update still finishes, and says so', async () => {
  const refused = Object.assign(Error('The Google Drive API is turned off in Saldo’s Google project.'), {
    without: true,
  });
  for (const over of [{ canDrive: () => false }, { drive: { list: async () => Promise.reject(refused) } }]) {
    const s = setup(over);
    assert.equal(await s.run.go(), true);
    assert.deepEqual(
      [s.run.steps[2].state, s.run.steps[6].state, s.run.steps[8].state],
      ['notes', 'done', 'notes'],
    );
    assert.ok(!s.log.some((l) => l.startsWith('filed')));
  }
});

test('if filing fails the accounts are saved, and trying again only files', async () => {
  const s = setup({
    toFile: () => [
      { ref: 'm1:0', statement: {} },
      { ref: 'x:0', statement: {} },
    ],
    stored: async () => new Uint8Array([1]),
  });
  const file = s.deps.drive.file;
  let broken = true;
  s.deps.drive.file = async (f) => {
    if (broken && f.ref === 'x:0') throw Error('Google Drive is not answering.');
    return file(f);
  };
  assert.equal(await s.run.go(), false);
  assert.match(s.run.steps[8].error, /already saved/);
  assert.ok(s.log.includes('save') && s.log.includes('mark:m1:0'));
  broken = false;
  s.log.length = 0;
  assert.equal(await s.run.go(), true);
  assert.ok(!s.log.includes('save'));
});

test('the counts grow while it works', async () => {
  const s = setup();
  const seen = [];
  const run = createRun({
    ...s.deps,
    changed: (r) =>
      seen.push(
        [r.counts.scanned, r.papers().length, r.papers().filter((p) => p.state === 'read').length].join(),
      ),
  });
  await run.go();
  assert.ok(seen.includes('1,1,0') && seen.includes('2,1,0') && seen.includes('2,1,1'), seen.join(' '));
});

test('your ID is asked for once, only when something is locked', async () => {
  let asked = 0;
  const s = setup({ askId: async () => (asked++, true) });
  s.deps.engine.file = async () =>
    asked ? { state: 'opened', plain: new Uint8Array([7]) } : { state: 'locked' };
  assert.equal(await s.run.go(), true);
  assert.deepEqual([asked, s.run.notes], [1, []]);
  assert.equal(await setup({ askId: async () => assert.fail('not needed') }).run.go(), true);
});

test('when a reading does not add up Claude looks again, and the better one stays', async () => {
  const told = [];
  const s = setup({
    reader: async (o, p, missed) => (missed ? { second: true, missed: '' } : { missed: 'off by 5' }),
  });
  s.deps.engine.told = async (ref, doc) => (
    told.push(!!doc.second),
    { kind: 'statement', name: 'Aurora', missed: doc.missed }
  );
  await s.run.go();
  assert.deepEqual([told, s.run.steps[4].text], [[false, true], '1 read, all add up']);
  // Neither adds up: the first one stands, and it is said.
  told.length = 0;
  const t = setup({ reader: async (o, p, missed) => ({ second: !!missed, missed: 'off by 5' }) });
  t.deps.engine.told = s.deps.engine.told;
  await t.run.go();
  assert.deepEqual(
    [told, t.run.steps[4].text],
    [[false, true, false], '1 read, 1 with an amount their bank does not itemise'],
  );
});

test('one document Claude cannot take does not stop the rest, but an empty account does', async () => {
  const one = setup({
    reader: async () =>
      Promise.reject(Object.assign(Error('Claude could not take this document.'), { one: true })),
  });
  assert.equal(await one.run.go(), true);
  assert.match(one.run.notes[0].text, /could not take/);
  let empty = true;
  const s = setup({ reader: async () => (empty ? Promise.reject(Error('no credit left')) : {}) });
  assert.equal(await s.run.go(), false);
  assert.deepEqual([s.run.steps[4].state, s.log.includes('save')], ['failed', false]);
  empty = false;
  assert.equal(await s.run.go(), true);
});

test('a letter that is not a statement leaves no trace', async () => {
  const s = setup();
  s.deps.engine.told = async () => ({ kind: 'other', missed: '' });
  await s.run.go();
  assert.deepEqual([s.run.papers(), s.run.notes], [[], []]);
});

test('a picture that cannot be found never stops the update', async () => {
  const s = setup({ pictures: async () => Promise.reject(Error('x')) });
  assert.equal(await s.run.go(), true);
  assert.equal(s.run.steps[7].state, 'notes');
});
