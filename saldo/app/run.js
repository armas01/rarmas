// One update: nine steps, always in this order. It knows nothing about the screen.
import { bankName } from './banks.js';
import { EMAILS_A_MINUTE } from './gmail.js';

export const STEPS = [
  'Connect Google',
  'Find bank emails',
  'Look in Drive',
  'Open statements',
  'Read movements',
  'Match accounts',
  'Check balances',
  'Save encrypted',
  'File in Drive',
];
const [CONNECT, FIND, DRIVE, OPEN, READ, MATCH, CHECK, SAVE, FILE] = STEPS.keys();
const AT_ONCE = 4;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const bytesOf = (s) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/**
 * connect() -> token · gmail(path, token, signal, onWait) · engine: Python · stored(ref) -> bytes of a saved PDF
 * drive: list, download, file · canDrive() · hash(bytes) · known(ref): already kept on this device
 * toFile(book) -> [{ref, statement}] not in Drive yet · filed(refs)
 * save(book, files) · askRut() -> RUT or '' · rut() · waiting: statements still to read from before, as {ref, bank, day, unread, byHand}
 */
export function createRun({
  connect,
  gmail,
  drive,
  canDrive = () => false,
  hash,
  known = async () => false,
  toFile = () => [],
  filed = async () => {},
  engine,
  stored,
  save,
  askRut,
  rut,
  waiting = [],
  changed = () => {},
}) {
  const steps = STEPS.map((name) => ({ name, state: 'waiting', text: '', error: '' }));
  const stop = new AbortController();
  const files = new Map();
  const seen = new Set();
  let token = '';
  let started = false;
  let query = '';
  let ids = null;
  let next = 0;
  let forged = 0;
  let strange = 0;
  let missing = 0;
  let asked = false;

  const run = {
    steps,
    notes: [],
    /** What is known so far, for showing it while it happens. */
    counts: { emails: 0, scanned: 0, notices: 0, forged: 0, payslips: 0, inDrive: 0, filing: 0, filed: 0 },
    papers: () =>
      [...files.values()].map(({ ref, bank, state, how, kind }) => ({ ref, bank, state, how, kind })),
    book: null,
    running: false,
    cancelled: false,
    complete: false,
    go,
    unlock,
    cancel,
  };
  const show = (i, over) => (Object.assign(steps[i], over), changed(run));
  const alive = () => {
    if (run.cancelled) throw Error('cancelled');
  };
  const note = (file, text, locked = false) => {
    run.notes = run.notes.filter((n) => n.ref !== file.ref);
    if (text) run.notes.push({ ref: file.ref, bank: file.bank, day: file.day, text, locked });
  };

  /** Runs `work` over `items`, a few at a time. Lets the ones under way finish before failing. */
  async function each(items, work) {
    let failure;
    const queue = [...items];
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        while (queue.length && !failure && !run.cancelled) {
          try {
            await work(queue.shift());
          } catch (error) {
            failure ??= error;
          }
        }
      }),
    );
    alive();
    if (failure) throw failure;
  }

  /** Google lets through about 90 emails a minute, so a first run takes a few. */
  function left(emails) {
    if (ids.length <= EMAILS_A_MINUTE || !emails) return '';
    const minutes = Math.round(emails / EMAILS_A_MINUTE);
    return minutes < 1 ? ', less than a minute left' : `, about ${minutes} min left`;
  }
  const paused = (i) => () => {
    if (!steps[i].text.includes('pause'))
      show(i, {
        text: `${steps[i].text ? `${steps[i].text}. ` : ''}Gmail asked for a pause, continuing soon`,
      });
  };

  async function find() {
    query ||= await engine.query();
    if (!ids) {
      const all = [];
      let page = '';
      do {
        const params = new URLSearchParams({ q: query, maxResults: 100, ...(page && { pageToken: page }) });
        const answer = await gmail(`messages?${params}`, token, stop.signal, paused(FIND));
        alive();
        all.push(...(answer.messages ?? []).map((m) => m.id));
        page = answer.nextPageToken;
      } while (page);
      ids = [...new Set(all)];
      run.counts.emails = ids.length;
    }
    await each(
      ids.filter((id) => !seen.has(id)),
      async (id) => {
        try {
          const raw = await gmail(
            `messages/${encodeURIComponent(id)}?format=full`,
            token,
            stop.signal,
            paused(FIND),
          );
          alive();
          const answer = await engine.message(raw);
          if (answer.is === 'forged') run.counts.forged = ++forged;
          if (answer.is === 'alert') run.counts.notices++;
          if (answer.is === 'new') strange++;
          for (const f of answer.files) {
            const ref = `${id}:${f.index}`;
            files.set(ref, {
              ref,
              id,
              index: f.index,
              attachment: f.attachment,
              bank: answer.bank,
              day: answer.day,
              state: '',
            });
          }
        } catch (error) {
          if (!error.gone) throw error;
          missing++;
        }
        seen.add(id);
        run.counts.scanned = seen.size;
        show(FIND, { text: `${seen.size} of ${ids.length} read${left(ids.length - seen.size)}` });
      },
    );
    for (const { ref, bank = '', day = 0, unread = false, byHand = false } of waiting) {
      const [id, index] = ref.split(':');
      if (unread) await engine.know({ ref, bank, day, byHand });
      if (!files.has(ref)) files.set(ref, { ref, id, index: +index, attachment: '', bank, day, state: '' });
      Object.assign(files.get(ref), { old: unread, byHand }); // `old`: already told about in an earlier update
    }
    const rejected = forged ? `, ${forged} rejected as not genuine` : '';
    const gone = missing ? `, ${missing} no longer in Gmail` : '';
    show(FIND, {
      state: missing || strange ? 'notes' : 'done',
      text: `${ids.length} found${rejected}${gone}${strange ? `, ${strange} from Fintual that Saldo cannot read yet` : ''}`,
    });
  }

  /** Payslips, and statements you left in Drive. Without Drive the update goes on with Gmail alone. */
  async function look() {
    if (!drive || !canDrive())
      return show(DRIVE, { state: 'notes', text: 'Drive was not allowed, so only Gmail is used' });
    show(DRIVE, { text: 'Looking in Personal' });
    let found;
    try {
      found = await drive.list();
    } catch (error) {
      if (!error.without) throw error;
      return show(DRIVE, { state: 'notes', text: `${error.message} Only Gmail is used.` });
    }
    alive();
    const fresh = [];
    for (const f of found.files) {
      if (f.mine) continue;
      run.counts[f.payslip ? 'payslips' : 'inDrive']++;
      if (!f.hash || !(files.has(refOf(f.hash)) || (await known(refOf(f.hash))))) fresh.push(f);
    }
    let n = 0;
    for (const f of fresh) {
      const bytes = await drive.download(f.id);
      alive();
      const ref = refOf(f.hash || (await hash(bytes)));
      if (!files.has(ref) && !(await known(ref))) {
        await engine.know({ ref, bank: f.bank, day: f.day, byHand: true });
        files.set(ref, {
          ref,
          id: ref.split(':')[0],
          index: 0,
          attachment: '',
          bank: f.bank,
          day: f.day,
          state: '',
          bytes,
          title: f.name,
          kind: f.payslip ? 'payslip' : '',
          byHand: true,
        });
      }
      show(DRIVE, { text: `${++n} of ${fresh.length} new PDFs read` });
    }
    const { payslips, inDrive } = run.counts;
    show(DRIVE, {
      state: 'done',
      text: `${count(payslips, 'payslip')} and ${count(inDrive, 'statement')} of yours, ${fresh.length} new`,
    });
  }

  async function openOne(file, password) {
    const answer = await engine.file(file.id, file.index, file.bytes, password);
    file.state = answer.state;
    file.bank = answer.bank || file.bank;
    file.how = answer.with;
    file.kind = answer.type ?? file.kind;
    return answer.state;
  }

  async function open() {
    let all = [...files.values()];
    const text = () => `${all.filter((f) => f.state === 'opened').length} of ${all.length} opened`;
    if (all.length) show(OPEN, { text: text() });
    for (const file of all) {
      if (file.state) continue;
      file.bytes ??= await stored(file.ref);
      if (!file.bytes && file.attachment) {
        try {
          const path = `messages/${encodeURIComponent(file.id)}/attachments/${encodeURIComponent(file.attachment)}`;
          file.bytes = bytesOf((await gmail(path, token, stop.signal, paused(OPEN))).data);
        } catch (error) {
          if (!error.gone) throw error;
        }
      }
      alive();
      if (!file.bytes) {
        file.state = 'missing';
        note(file, 'This statement is no longer available.');
        continue;
      }
      let state = await openOne(file);
      if (state === 'skipped') {
        // It belongs to an account you left out.
        files.delete(file.ref);
        all = [...files.values()];
        continue;
      }
      if (state === 'rut' && !asked) {
        asked = true;
        show(OPEN, { text: 'Your RUT opens these statements' });
        if (await askRut()) state = await openOne(file);
      } else if (state === 'rut' && rut()) state = await openOne(file);
      alive();
      if (state === 'rut') note(file, 'Needs your RUT to open.', true);
      else if (state === 'locked') note(file, 'Has another password.', true);
      else if (file.old) continue;
      else if (state === 'unreadable') note(file, 'This PDF could not be read.');
      else if (state === 'bank')
        note(file, `Which bank is ${file.title || 'this one'} from? Move it to that bank’s folder in Drive.`);
      else if (state === 'unknown') note(file, 'Saved, but this kind of statement is not read yet.');
      show(OPEN, { text: text() });
    }
    show(OPEN, {
      state: run.notes.length ? 'notes' : 'done',
      text: all.length ? text() : 'No new statements',
    });
  }

  async function read() {
    run.book = await engine.finish();
    alive();
    show(READ, { state: 'done', text: count(run.book.movements.length, 'movement') });
  }

  async function match() {
    const { accounts, joined, review, questions } = run.book;
    const unsure = review.filter((r) => r.why === 'which').length + questions.length;
    const parts = [count(accounts.length, 'account')];
    if (joined) parts.push(`${joined} joined`);
    if (unsure) parts.push(`${unsure} to review`);
    show(MATCH, { state: unsure ? 'notes' : 'done', text: parts.join(', ') });
  }

  async function check() {
    const known = run.book.accounts.filter((a) => a.basis && a.basis !== 'none');
    const unchecked = known.filter((a) => a.checked === null).length;
    const wrong = run.book.review.filter((r) => r.why === 'sum').length;
    show(CHECK, {
      state: wrong ? 'notes' : 'done',
      text: `${count(known.length, 'balance')}${unchecked ? `, ${unchecked} could not be checked` : ''}${wrong ? `, ${wrong} to review` : ''}`,
    });
  }

  async function store() {
    await save(run.book, [...files.values()]);
    show(SAVE, { state: 'done', text: 'Saved on this device' });
  }

  /** Puts in Drive what the banks emailed. The accounts are already saved by now. */
  async function keep() {
    if (!drive || !canDrive())
      return show(FILE, { state: 'notes', text: 'Skipped, because Drive was not allowed' });
    if (steps[DRIVE].state === 'notes')
      return show(FILE, { state: 'notes', text: 'Skipped, because Drive could not be read' });
    const list = toFile(run.book);
    const done = [];
    Object.assign(run.counts, { filing: list.length, filed: 0 });
    let added = 0;
    try {
      for (const { ref, statement } of list) {
        const bytes = files.get(ref)?.bytes ?? (await stored(ref));
        alive();
        if (bytes) {
          if ((await drive.file({ ref, bytes, hash: await hash(bytes), statement })) === 'filed') added++;
          done.push(ref);
        }
        run.counts.filed++;
        show(FILE, { text: `${run.counts.filed} of ${list.length} checked, ${added} filed` });
      }
    } catch (error) {
      if (run.cancelled) throw error;
      if (!error.without)
        throw Object.assign(error, { message: `${error.message} Your accounts are already saved.` });
      return show(FILE, { state: 'notes', text: `${error.message} Your accounts are already saved.` });
    } finally {
      if (done.length) await filed(done);
    }
    show(FILE, {
      state: 'done',
      text: added
        ? `${count(added, 'statement')} filed in Personal/statements`
        : 'Everything was already there',
    });
  }

  const work = [null, find, look, open, read, match, check, store, keep];

  /** Starts, or continues where it stopped. The first call must come from a click: Google opens a window. */
  async function go() {
    if (run.running || run.cancelled) return false;
    run.running = true;
    try {
      if (!token || !started) {
        show(CONNECT, { state: 'working', error: '', text: '' });
        const connected = token || connect();
        const ready = started ? null : engine.start();
        ready?.catch(() => {});
        token = await connected;
        alive();
        show(CONNECT, { text: 'Getting ready' });
        await ready;
        started = true;
        alive();
        show(CONNECT, { state: 'done', text: canDrive() ? 'Gmail and Drive' : 'Gmail only' });
      }
      next = Math.max(next, 1);
      for (; next < work.length; next++) {
        show(next, { state: 'working', error: '' });
        await work[next]();
        alive();
      }
      run.complete = true;
      return true;
    } catch (error) {
      if (run.cancelled) return false;
      if (error.reconnect) token = '';
      if (error.restart) {
        // Python lost what it had read. The emails are read again, in a new one.
        started = false;
        next = 1;
        ids = null;
        forged = missing = strange = 0;
        Object.assign(run.counts, { emails: 0, scanned: 0, notices: 0, forged: 0, payslips: 0, inDrive: 0 });
        seen.clear();
        files.clear();
        run.notes = [];
        for (const s of steps.slice(1)) Object.assign(s, { state: 'waiting', text: '' });
      }
      show(error.restart ? CONNECT : token || started ? next : CONNECT, {
        state: 'failed',
        error: error.message || 'Something went wrong. Try again.',
      });
      return false;
    } finally {
      run.running = false;
      changed(run);
    }
  }

  /** A password typed in for one statement. Once the update is complete, it works everything out again and saves. */
  async function unlock(ref, password) {
    const file = files.get(ref);
    if (run.running || !file) return false;
    run.running = true;
    try {
      file.bytes ??= await stored(ref);
      const state = file.bytes ? await openOne(file, password) : 'missing';
      if (state === 'locked' || state === 'rut' || state === 'missing') return false;
      note(file, state === 'opened' ? '' : 'Opened, but this kind of statement is not read yet.');
      const all = [...files.values()];
      show(OPEN, {
        text: `${all.filter((f) => f.state === 'opened').length} of ${all.length} opened`,
        ...(run.complete && { state: run.notes.length ? 'notes' : 'done' }),
      });
      // Halfway there are statements still to read: saving now would leave them out for good.
      if (run.complete) for (const step of [read, match, check, store, keep]) await step();
      return true;
    } finally {
      run.running = false;
      changed(run);
    }
  }

  function cancel() {
    run.cancelled = true;
    stop.abort();
    engine.stop();
  }

  return run;
}

const refOf = (hash) => `${hash.slice(0, 24)}:0`;
export const fileLabel = (file) => bankName(file.bank);
