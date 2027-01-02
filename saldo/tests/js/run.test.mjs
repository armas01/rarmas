import assert from 'node:assert/strict';
import test from 'node:test';
import { createRun, STEPS } from '../../app/run.js';
import { lookOf, tally } from '../../app/tray.js';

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
      begin: async () => {},
      message: async (raw) =>
        raw.id === 'm1'
          ? { is: 'statement', from: 'Aurora', day: 1, files: [{ index: 0, attachment: 'x' }] }
          : { is: 'other', files: [] },
      file: async (ref, bytes, password) => (
        log.push(`file:${password ?? ''}`),
        { state: 'opened', how: 'yours' }
      ),
      read: async () => (log.push('read'), { state: 'read', kind: 'statement', name: 'Aurora' }),
      finish: async () => book,
      stop: () => log.push('stop'),
    },
    stored: async () => null,
    save: async () => log.push('save'),
    askId: async () => false,
    waiting: [],
    plan: () => ({
      have: 3,
      missing: [{}],
      searches: [{ name: 'Aurora', domains: ['a.cl'], ranges: [[20600, 20680]] }],
    }),
    drive: {
      list: async () => (log.push('list'), { files: [] }),
      download: async (id) => (log.push(`download:${id}`), new Uint8Array([1])),
      has: () => false,
      file: async (f) => (log.push(`filed:${f.ref}`), 'filed'),
    },
    canDrive: () => true,
    hash: async () => 'f'.repeat(64),
    toFile: () => [{ ref: 'm1:0', statement: {} }],
    ...over,
  };
  const run = createRun({ ...deps, gmail: (...a) => deps.gmail(...a) });
  return { run, log, deps, states: () => run.steps.map((s) => s.state) };
}

test('goes once through the ten steps, in order', async () => {
  const { run, log, states } = setup();
  assert.deepEqual(STEPS, [
    'Connect Google',
    'Look in Drive',
    'Check what is missing',
    'Fetch from Gmail',
    'Open them',
    'Read them',
    'Work out accounts',
    'Save encrypted',
    'File in Drive',
    'Find receipts',
  ]);
  assert.equal(await run.go(), true);
  assert.deepEqual(states(), Array(10).fill('done'));
  assert.deepEqual(log, [
    'connect',
    'start',
    'list',
    'messages',
    'messages/m1',
    'messages/m2',
    'messages/m1/attachments/x',
    'file:',
    'read',
    'save',
    'filed:m1:0',
  ]);
  assert.match(run.steps[3].text, /1 new PDF from Aurora/);
  assert.match(run.steps[5].text, /1 read and adding up$/);
  assert.match(run.steps[4].text, /1 of 1 opened/);
  assert.match(run.steps[2].text, /^3 statements in place, 1 missing$/);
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
    'done',
    'failed',
    'waiting',
    'waiting',
    'waiting',
    'waiting',
    'waiting',
  ]);
  assert.equal(s.run.steps[4].error, 'Gmail is not answering. Try again in a moment.');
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
  assert.equal(s.run.steps[3].state, 'failed');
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
    assert.equal(s.run.steps[4].state, 'notes');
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
  assert.equal(s.run.steps[3].state, 'notes');
});

test('a password typed in later opens the file and saves again', async () => {
  const s = setup({ stored: async () => new Uint8Array([1]) });
  s.deps.engine.file = async (ref, bytes, password) => ({
    state: password === 'right' ? 'opened' : 'locked',
    how: 'password',
  });
  await s.run.go();
  assert.equal(await s.run.unlock('m1:0', 'wrong'), false);
  s.log.length = 0;
  assert.equal(await s.run.unlock('m1:0', 'right'), true);
  assert.deepEqual([s.run.notes, s.log], [[], ['read', 'save', 'filed:m1:0']]);
});

test('statements still locked from before are tried again', async () => {
  const s = setup({
    waiting: [{ ref: 'old:0' }],
    stored: async (ref) => (ref === 'old:0' ? new Uint8Array([1]) : null),
  });
  await s.run.go();
  assert.match(s.run.steps[4].text, /2 of 2 opened/);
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
  assert.deepEqual(s.log.slice(0, 2), ['start', 'list'], 'Google is not asked again');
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
  });
  assert.equal(await s.run.go(), false);
  assert.equal(await s.run.unlock('m1:0', 'right'), true);
  assert.ok(!s.log.includes('save'), 'the run is not finished yet');
  assert.equal(s.run.steps[4].state, 'failed');
  assert.equal(s.run.complete, false);
  broken = false;
  assert.equal(await s.run.go(), true);
  assert.match(s.run.steps[4].text, /2 of 2 opened/);
  assert.equal(s.run.complete, true);
});

test('if Python dies, trying again starts it and reads everything again', async () => {
  const s = setup();
  let dead = true;
  s.deps.engine.file = async () => {
    if (dead) throw Object.assign(Error('Saldo’s reader stopped. Try again.'), { restart: true });
    return { state: 'opened' };
  };
  assert.equal(await s.run.go(), false);
  dead = false;
  s.log.length = 0;
  assert.equal(await s.run.go(), true);
  assert.deepEqual(s.log.slice(0, 4), ['start', 'list', 'messages', 'messages/m1']);
});

test('a long mailbox says how long is left', async () => {
  const s = setup();
  const ids = Array.from({ length: 270 }, (_, i) => ({ id: `m${i}` }));
  const said = new Set();
  s.deps.gmail = async (path) => {
    said.add(s.run.steps[3].text);
    return path.startsWith('messages?') ? { messages: ids } : { id: path.split('/')[1] };
  };
  s.deps.engine.message = async () => ({ is: 'other', files: [] });
  await s.run.go();
  assert.ok(
    [...said].some((t) => /of 270 emails checked, about 3 min left/.test(t)),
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
      seen = s.run.steps[3].text;
    }
    return gmail(path, token);
  };
  await s.run.go();
  assert.match(seen, /Gmail asked for a pause/);
  assert.doesNotMatch(s.run.steps[3].text, /pause/);
});

test('a payslip in Drive is read once, and your own filed copies are not', async () => {
  const s = setup({ known: async (ref) => ref.startsWith('b') || ref === 'c:0' });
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
    files: [f('a'), f('b'), f('c', { mine: true, ref: 'c:0' }), f('d', { payslip: false, from: 'Aurora' })],
  });
  assert.equal(await s.run.go(), true);
  assert.deepEqual(
    s.log.filter((l) => /download|know/.test(l)),
    ['download:a', `know:${'a'.repeat(24)}:0`, 'download:d', `know:${'d'.repeat(24)}:0`],
  );
  assert.deepEqual([s.run.counts.payslips, s.run.counts.inDrive, s.run.papers().length], [2, 2, 3]);
});

test('without Drive the update still finishes, and says so', async () => {
  const refused = Object.assign(Error('The Google Drive API is turned off in Saldo’s Google project.'), {
    without: true,
  });
  for (const over of [{ canDrive: () => false }, { drive: { list: async () => Promise.reject(refused) } }]) {
    const s = setup(over);
    assert.equal(await s.run.go(), true);
    assert.deepEqual(
      [s.run.steps[1].state, s.run.steps[7].state, s.run.steps[8].state],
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
  assert.ok(s.log.includes('save') && s.log.includes('filed:m1:0'));
  broken = false;
  s.log.length = 0;
  assert.equal(await s.run.go(), true);
  assert.ok(!s.log.includes('save'));
});

test('the counts grow while it works', async () => {
  const s = setup({ known: async (ref) => ref === 'c:0' });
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
  s.deps.engine.file = async () => (asked ? { state: 'opened' } : { state: 'locked' });
  assert.equal(await s.run.go(), true);
  assert.deepEqual([asked, s.run.notes], [1, []]);
  assert.equal(await setup({ askId: async () => assert.fail('not needed') }).run.go(), true);
});

test('what has no template is kept for later, and what does not add up is said', async () => {
  for (const [state, text, notes] of [
    ['unsupported', /^0 read and adding up, 1 not supported yet$/, 0],
    ['mismatch', /^0 read and adding up$/, 1],
  ]) {
    const saved = [];
    const s = setup({ save: async (b, files) => saved.push(...files.map((f) => f.state)) });
    s.deps.engine.read = async () => ({ state });
    assert.equal(await s.run.go(), true);
    assert.match(s.run.steps[5].text, text);
    assert.match(s.run.steps[4].text, /1 of 1 opened/);
    assert.deepEqual([saved, s.run.notes.length], [[state], notes]);
  }
});

test('a letter that is not a statement stays in view, and is not saved', async () => {
  const saved = [];
  const s = setup({ save: async (b, files) => saved.push(...files) });
  s.deps.engine.read = async () => ({ state: 'other' });
  await s.run.go();
  assert.deepEqual([s.run.papers().map((p) => p.state), s.run.notes, saved], [['other'], [], []]);
});

test('each slip keeps its place and fills as it goes', () => {
  const papers = [
    { name: 'A', state: '' },
    { name: 'A', state: 'opened' },
    { name: 'A', state: 'read' },
    { name: 'B', state: 'unsupported' },
    { name: 'B', state: 'other' },
    { name: 'B', state: 'locked' },
  ];
  assert.deepEqual(papers.map(lookOf), ['new', 'half', 'open', 'later', 'left', 'locked']);
  const { found, sure, lines } = tally(papers);
  assert.deepEqual([found, sure], [5, false]);
  assert.deepEqual(
    lines.map(([, n, text]) => `${n} ${text}`),
    [
      '1 to open',
      '3 opened',
      '1 read',
      '1 not supported yet',
      '1 still locked',
      '1 not a statement, left out',
    ],
  );
});

test('Drive and this device come first, and Gmail is asked only for what they lack', async () => {
  const order = [];
  const s = setup({
    waiting: [{ ref: 'old:0', from: 'Aurora', day: 1 }],
    stored: async () => new Uint8Array([1]),
    knownMail: (id) => id === 'm2',
    plan: (b) => (
      order.push('plan', b === book),
      {
        have: 5,
        missing: [],
        searches: [{ name: 'Aurora', domains: ['a.cl', 'b.cl'], ranges: [[20665, 20720]] }],
      }
    ),
  });
  s.deps.drive.list = async () => ({
    files: [{ id: 'd1', name: 'x.pdf', from: 'Aurora', hash: 'h', day: 1, mine: true, ref: 'gone:0' }],
  });
  const gmail = s.deps.gmail;
  s.deps.gmail = async (path, ...a) => (order.push(path), gmail(path, ...a));
  const read = s.deps.engine.read;
  s.deps.engine.read = async (ref) => (order.push(`read ${ref}`), read(ref));
  assert.equal(await s.run.go(), true);
  // What Saldo filed and this device lost is read back from Drive, under the name its email gave it.
  assert.deepEqual(order.slice(0, 4), ['read gone:0', 'read old:0', 'plan', true]);
  const q = new URLSearchParams(order[4].split('?')[1]).get('q');
  assert.match(q, /^from:\(a\.cl OR b\.cl\) after:2026\/07\/30 before:2026\/09\/26 /);
  assert.ok(
    !order.some((p) => String(p).startsWith('messages/m2')),
    'an email seen before is not downloaded again',
  );
});

test('with nothing ticked nothing is asked of Gmail', async () => {
  const s = setup({ plan: () => ({ have: 0, missing: [], searches: [] }) });
  assert.equal(await s.run.go(), true);
  assert.ok(!s.log.some((l) => l.startsWith('messages')));
});

test('receipts are looked for last, by amount, and a fault there loses nothing', async () => {
  const purchases = () => [
    { key: 'a', day: 20600, amount: 45990, currency: 'CLP' },
    { key: 'b', day: 20601, amount: 9.99, currency: 'USD' },
  ];
  const kept = [];
  const queries = [];
  const receipt = { mail: 'r1', day: 20600, items: [{ name: 'Lamp', price: 45990 }], subject: 'Order' };
  const over = {
    purchases,
    keepReceipts: async (found, asked) => kept.push([found, asked.map((a) => a.key).sort()]),
  };
  const s = setup(over);
  const mail = s.deps.gmail;
  s.deps.gmail = async (path, ...rest) => {
    const q = new URLSearchParams(path.split('?')[1]).get('q') ?? '';
    if (!q.includes('"')) return mail(path, ...rest);
    queries.push(q);
    return q.includes('45.990') ? { messages: [{ id: 'r1' }] } : {};
  };
  s.deps.engine.receipt = async (raw, p) => (p.key === 'a' && raw.id === 'r1' ? receipt : null);
  assert.equal(await s.run.go(), true);
  assert.deepEqual(kept, [[{ a: receipt }, ['a', 'b']]]);
  assert.equal(s.run.steps[9].text, '1 receipt found for 2 purchases, 1 with what you bought');
  assert.match(queries[0], /^\{"45\.990" "45,990" "45990"\} after:/);
  assert.ok(s.log.includes('save'));

  const broken = setup(over);
  const fine = broken.deps.gmail;
  broken.deps.gmail = async (path, ...rest) => {
    if (path.includes('%22')) throw Error('Gmail is not answering.');
    return fine(path, ...rest);
  };
  assert.equal(await broken.run.go(), true);
  assert.equal(broken.run.steps[9].state, 'notes');
  assert.deepEqual(kept.at(-1), [{}, []]);
});
