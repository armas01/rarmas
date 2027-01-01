// One update: always these steps, in this order, whoever sent the statements. It knows nothing about the screen.
import { EMAILS_A_MINUTE } from './gmail.js';

export const STEPS = [
  'Connect Google',
  'Find statements',
  'Look in Drive',
  'Open them',
  'Read with Claude',
  'Work out accounts',
  'Save encrypted',
  'Find card pictures',
  'File in Drive',
];
const [CONNECT, FIND, DRIVE, OPEN, READ, ACCOUNTS, SAVE, PICTURES, FILE] = STEPS.keys();
const AT_ONCE = 4;
const READERS = 8; // statements Claude reads at the same time
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const bytesOf = (s) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/**
 * connect() -> token · gmail(path, token, signal, onWait) · engine: Python · stored(ref) -> bytes of a saved PDF
 * reader(original, plain, missed) -> what Claude read · pictures(accounts) -> how many were found
 * drive: list, download, file · canDrive() · hash(bytes) · known(ref): already kept on this device
 * toFile(book) -> [{ref, statement}] not in Drive yet · filed(refs)
 * save(book, files) · askId() -> whether there is now a number to open them with · waiting: PDFs still to read from before, as {ref, from, day}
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
  reader,
  pictures = async () => 0,
  askId = async () => false,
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
  let missing = 0;
  let asked = false;

  const run = {
    steps,
    notes: [],
    /** What is known so far, for showing it while it happens. */
    counts: { emails: 0, scanned: 0, forged: 0, payslips: 0, inDrive: 0, filing: 0, filed: 0 },
    papers: () =>
      [...files.values()].map(({ ref, from, name, state, how, kind }) => ({
        ref,
        name: name || from,
        state,
        how,
        kind,
      })),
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
    if (text)
      run.notes.push({
        ref: file.ref,
        name: file.name || file.title || file.from,
        day: file.day,
        text,
        locked,
      });
  };

  /** Runs `work` over `items`, a few at a time. Lets the ones under way finish before failing. */
  async function each(items, work, atOnce = AT_ONCE) {
    let failure;
    const queue = [...items];
    await Promise.all(
      Array.from({ length: atOnce }, async () => {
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
          for (const f of answer.files) {
            const ref = `${id}:${f.index}`;
            files.set(ref, {
              ref,
              id,
              attachment: f.attachment,
              from: answer.from,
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
    for (const { ref, from = '', day = 0 } of waiting) {
      await engine.know({ ref, from, day });
      if (!files.has(ref))
        files.set(ref, { ref, id: ref.split(':')[0], attachment: '', from, day, state: '' });
    }
    const rejected = forged ? `, ${forged} rejected as not genuine` : '';
    const gone = missing ? `, ${missing} no longer in Gmail` : '';
    show(FIND, {
      state: missing ? 'notes' : 'done',
      text: `${count(files.size, 'new PDF')} in ${count(ids.length, 'email')}${rejected}${gone}`,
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
        await engine.know({ ref, from: f.from, day: f.day });
        files.set(ref, {
          ref,
          id: ref.split(':')[0],
          attachment: '',
          from: f.from,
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
    const answer = await engine.file(file.ref, file.bytes, password);
    Object.assign(file, { state: answer.state, how: answer.how, plain: answer.plain });
    return answer.state;
  }

  async function open() {
    const text = () =>
      `${[...files.values()].filter((f) => f.state === 'opened').length} of ${files.size} opened`;
    if (files.size) show(OPEN, { text: text() });
    for (const file of [...files.values()]) {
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
      if (state === 'locked' && !asked) {
        asked = true;
        show(OPEN, { text: 'Your ID number opens most statements' });
        if (await askId()) state = await openOne(file);
      }
      alive();
      // Read before, or nothing to do with money.
      if (state === 'known' || state === 'other') files.delete(file.ref);
      else if (state === 'locked') note(file, 'Needs its password.', true);
      else if (state === 'unreadable') note(file, 'This PDF is damaged or too big.');
      show(OPEN, { text: text() });
    }
    show(OPEN, {
      state: run.notes.length ? 'notes' : 'done',
      text: files.size ? text() : 'Nothing new',
    });
  }

  /** Claude reads one, and looks again when it does not add up. The better of the two readings stays. */
  async function readOne(file) {
    let doc;
    try {
      doc = await reader(file.bytes, file.plain);
      alive();
      let told = await engine.told(file.ref, doc);
      if (told.missed) {
        const again = await reader(file.bytes, file.plain, told.missed);
        alive();
        const second = await engine.told(file.ref, again);
        // Still off: the first reading stands, with what is not itemised as a line of its own.
        told = second.missed ? await engine.told(file.ref, doc) : second;
      }
      file.plain = null;
      file.state = told.kind === 'other' ? 'other' : 'read';
      Object.assign(file, {
        name: told.name,
        kind: told.kind,
        missed: told.missed,
        day: told.day ?? file.day,
      });
      if (told.kind === 'other') files.delete(file.ref);
    } catch (error) {
      if (!error.one) throw error;
      file.state = 'unreadable';
      note(file, error.message);
    }
  }
  async function read() {
    const all = [...files.values()].filter((f) => f.plain);
    const total = all.length;
    let n = 0;
    if (total) show(READ, { text: `0 of ${total} read` });
    await each(
      all,
      async (file) => {
        await readOne(file);
        show(READ, { text: `${++n} of ${total} read` });
      },
      READERS,
    );
    const off = [...files.values()].filter((f) => f.missed).length;
    show(READ, {
      state: run.notes.length ? 'notes' : 'done',
      text: total
        ? `${total} read${off ? `, ${off} with an amount their bank does not itemise` : ', all add up'}`
        : 'Nothing new',
    });
  }

  async function accounts() {
    run.book = await engine.finish();
    alive();
    show(ACCOUNTS, {
      state: 'done',
      text: `${count(run.book.accounts.length, 'account')}, ${count(run.book.movements.length, 'movement')}`,
    });
  }

  async function store() {
    await save(run.book, [...files.values()]);
    show(SAVE, { state: 'done', text: 'Saved on this device' });
  }

  /** Nothing depends on the pictures, so a failure here never stops the update. */
  async function picture() {
    try {
      const found = await pictures(run.book.accounts, stop.signal);
      show(PICTURES, {
        state: 'done',
        text: found ? `${count(found, 'picture')} found` : 'Nothing to look for',
      });
    } catch (error) {
      if (run.cancelled) throw error;
      show(PICTURES, { state: 'notes', text: 'None found this time. Your cards are drawn instead.' });
    }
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

  const work = [null, find, look, open, read, accounts, store, picture, keep];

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
        forged = missing = 0;
        Object.assign(run.counts, { emails: 0, scanned: 0, forged: 0, payslips: 0, inDrive: 0 });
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
      if (state === 'locked' || state === 'missing') return false;
      note(file, '');
      const all = [...files.values()];
      show(OPEN, {
        text: `${all.filter((f) => f.state === 'opened' || f.state === 'read').length} of ${all.length} opened`,
        ...(run.complete && { state: run.notes.length ? 'notes' : 'done' }),
      });
      // Halfway there are statements still to read: saving now would leave them out for good.
      if (run.complete) for (const step of [read, accounts, store, picture, keep]) await step();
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
