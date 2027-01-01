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
          ? { is: 'statement', bank: 'santander', day: 1, files: [{ index: 0, attachment: 'x' }] }
          : { is: 'alert', files: [] },
      file: async (id, index, bytes, password) => (
        log.push(`file:${password ?? ''}`),
        { state: 'opened', bank: 'santander' }
      ),
      finish: async () => book,
      stop: () => log.push('stop'),
    },
    stored: async () => null,
    save: async () => log.push('save'),
    askRut: async () => '',
    rut: () => '123456785',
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
    'Find bank emails',
    'Look in Drive',
    'Open statements',
    'Read movements',
    'Match accounts',
    'Check balances',
    'Save encrypted',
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
    'save',
    'filed:m1:0',
    'mark:m1:0',
  ]);
  assert.match(run.steps[1].text, /2 found/);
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
    ['unreadable', /could not be read/],
    ['unknown', /not read yet/],
  ]) {
    const s = setup();
    s.deps.engine.file = async () => ({ state, bank: 'santander' });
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

test('the RUT is asked for once, only when a statement needs it', async () => {
  let asked = 0;
  let rut = '';
  const s = setup({ rut: () => rut, askRut: async () => (asked++, (rut = '123456785')) });
  s.deps.engine.file = async () => ({ state: rut ? 'opened' : 'rut', bank: 'santander' });
  assert.equal(await s.run.go(), true);
  assert.equal(asked, 1);
  const none = setup({ rut: () => '', askRut: async () => assert.fail('not needed') });
  none.deps.engine.message = async () => ({ is: 'alert', files: [] });
  assert.equal(await none.run.go(), true);
});

test('skipping the RUT leaves the statements waiting', async () => {
  const s = setup({ rut: () => '', askRut: async () => '' });
  s.deps.engine.file = async () => ({ state: 'rut', bank: 'santander' });
  assert.equal(await s.run.go(), true);
  assert.match(s.run.notes[0].text, /RUT/);
});

test('a password typed in later opens the file and saves again', async () => {
  const s = setup({ stored: async () => new Uint8Array([1]) });
  s.deps.engine.file = async (id, i, bytes, password) => ({
    state: password === 'right' ? 'opened' : 'locked',
    bank: 'santander',
  });
  await s.run.go();
  assert.equal(await s.run.unlock('m1:0', 'wrong'), false);
  s.log.length = 0;
  assert.equal(await s.run.unlock('m1:0', 'right'), true);
  assert.deepEqual([s.run.notes, s.log], [[], ['save', 'filed:m1:0', 'mark:m1:0']]);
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

test('what needs a look is said, not hidden', async () => {
  const s = setup();
  s.deps.engine.message = async () => ({ is: 'forged', files: [] });
  s.deps.engine.finish = async () => ({
    ...book,
    review: [{ why: 'sum' }, { why: 'which' }],
    questions: [{}],
  });
  await s.run.go();
  assert.match(s.run.steps[1].text, /2 rejected/);
  assert.equal(s.run.steps[5].state, 'notes');
  assert.equal(s.run.steps[6].state, 'notes');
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
    bank: 'santander',
    day: 1,
    files: [{ index: 0, attachment: raw.id }],
  });
  const gmail = s.deps.gmail;
  s.deps.gmail = async (p, t) => {
    if (broken && p.includes('attachments/m2'))
      throw Object.assign(Error('Google access expired.'), { reconnect: true });
    return gmail(p, t);
  };
  s.deps.engine.file = async (id, i, bytes, password) => ({
    state: id === 'm1' && password !== 'right' ? 'locked' : 'opened',
    bank: 'santander',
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
    return { state: 'opened', bank: 'santander' };
  };
  assert.equal(await s.run.go(), false);
  dead = false;
  s.log.length = 0;
  assert.equal(await s.run.go(), true);
  assert.deepEqual(s.log.slice(0, 4), ['start', 'messages', 'messages/m1', 'messages/m2']);
});

test('statements that could not be checked are not called right', async () => {
  const s = setup();
  s.deps.engine.finish = async () => ({
    ...book,
    accounts: [
      { basis: 'statement', checked: true },
      { basis: 'statement', checked: null },
    ],
  });
  await s.run.go();
  assert.equal(s.run.steps[6].text, '2 balances, 1 could not be checked');
});

test('a long mailbox says how long is left', async () => {
  const s = setup();
  const ids = Array.from({ length: 270 }, (_, i) => ({ id: `m${i}` }));
  const said = new Set();
  s.deps.gmail = async (path) => {
    said.add(s.run.steps[1].text);
    return path.startsWith('messages?') ? { messages: ids } : { id: path.split('/')[1] };
  };
  s.deps.engine.message = async () => ({ is: 'alert', files: [] });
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

test('saved statements it could not read before are tried again, without repeating the news', async () => {
  let reads = false;
  const waiting = [{ ref: 'old:0', bank: 'santander', day: 5, unread: true }];
  const make = () => {
    const s = setup({ waiting, stored: async () => new Uint8Array([1]) });
    s.deps.engine.message = async () => ({ is: 'alert', files: [] });
    s.deps.engine.file = async () => ({ state: reads ? 'opened' : 'unknown', bank: 'santander' });
    return s;
  };
  const still = make();
  await still.run.go();
  assert.ok(still.log.includes('know:old:0'));
  assert.deepEqual(still.run.notes, []);
  assert.equal(still.run.steps[3].state, 'done');
  reads = true;
  const now = make();
  await now.run.go();
  assert.match(now.run.steps[3].text, /1 of 1 opened/);
});

test('a saved statement of an account left out is not counted or mentioned', async () => {
  const s = setup({
    waiting: [{ ref: 'old:0', bank: 'prex', day: 5, unread: true }],
    stored: async () => new Uint8Array([1]),
  });
  s.deps.engine.file = async (id) =>
    id === 'old' ? { state: 'skipped' } : { state: 'opened', bank: 'santander' };
  await s.run.go();
  assert.match(s.run.steps[3].text, /1 of 1 opened/);
  assert.deepEqual(s.run.notes, []);
});

test('a payslip in Drive is read once, and your own filed copies are not', async () => {
  const s = setup({ known: async (ref) => ref.startsWith('b') });
  const f = (id, over) => ({
    id,
    name: `${id}.pdf`,
    bank: '',
    hash: id.repeat(64),
    day: 1,
    mine: false,
    payslip: true,
    ...over,
  });
  s.deps.drive.list = async () => ({
    files: [f('a'), f('b'), f('c', { mine: true }), f('d', { payslip: false, bank: 'bice' })],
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
      [s.run.steps[2].state, s.run.steps[7].state, s.run.steps[8].state],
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
        [r.counts.scanned, r.papers().length, r.papers().filter((p) => p.state === 'opened').length].join(),
      ),
  });
  await run.go();
  assert.ok(seen.includes('1,1,0') && seen.includes('2,1,0') && seen.includes('2,1,1'), seen.join(' '));
});
