// One update: seven steps, always in this order. It knows nothing about the screen.
import { bankName } from './banks.js';
import { EMAILS_A_MINUTE } from './gmail.js';

export const STEPS = [
  'Connect Gmail',
  'Find bank emails',
  'Open statements',
  'Read movements',
  'Match accounts',
  'Check balances',
  'Save encrypted',
];
const AT_ONCE = 4;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const bytesOf = (s) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/**
 * connect() -> token · gmail(path, token, signal, onWait) · engine: Python · stored(ref) -> bytes of a saved PDF
 * save(book, files) · askRut() -> RUT or '' · rut() · waiting: statements still to read from before, as {ref, bank, day, unread, byHand}
 */
export function createRun({
  connect,
  gmail,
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
  let missing = 0;
  let asked = false;

  const run = {
    steps,
    notes: [],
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
        const answer = await gmail(`messages?${params}`, token, stop.signal, paused(1));
        alive();
        all.push(...(answer.messages ?? []).map((m) => m.id));
        page = answer.nextPageToken;
      } while (page);
      ids = [...new Set(all)];
    }
    await each(
      ids.filter((id) => !seen.has(id)),
      async (id) => {
        try {
          const raw = await gmail(
            `messages/${encodeURIComponent(id)}?format=full`,
            token,
            stop.signal,
            paused(1),
          );
          alive();
          const answer = await engine.message(raw);
          if (answer.is === 'forged') forged++;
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
        show(1, { text: `${seen.size} of ${ids.length} read${left(ids.length - seen.size)}` });
      },
    );
    for (const { ref, bank = '', day = 0, unread = false, byHand = false } of waiting) {
      const [id, index] = ref.split(':');
      if (unread) await engine.know({ ref, bank, day, byHand });
      if (!files.has(ref)) files.set(ref, { ref, id, index: +index, attachment: '', bank, day, state: '' });
      files.get(ref).old = unread; // already told about in an earlier update
    }
    const rejected = forged ? `, ${forged} rejected as not genuine` : '';
    const gone = missing ? `, ${missing} no longer in Gmail` : '';
    show(1, { state: missing ? 'notes' : 'done', text: `${ids.length} found${rejected}${gone}` });
  }

  async function openOne(file, password) {
    const answer = await engine.file(file.id, file.index, file.bytes, password);
    file.state = answer.state;
    file.bank = answer.bank || file.bank;
    return answer.state;
  }

  async function open() {
    let all = [...files.values()];
    const text = () => `${all.filter((f) => f.state === 'opened').length} of ${all.length} opened`;
    if (all.length) show(2, { text: text() });
    for (const file of all) {
      if (file.state) continue;
      file.bytes ??= await stored(file.ref);
      if (!file.bytes && file.attachment) {
        try {
          const path = `messages/${encodeURIComponent(file.id)}/attachments/${encodeURIComponent(file.attachment)}`;
          file.bytes = bytesOf((await gmail(path, token, stop.signal, paused(2))).data);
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
        show(2, { text: 'Your RUT opens these statements' });
        if (await askRut()) state = await openOne(file);
      } else if (state === 'rut' && rut()) state = await openOne(file);
      alive();
      if (state === 'rut') note(file, 'Needs your RUT to open.', true);
      else if (state === 'locked') note(file, 'Has another password.', true);
      else if (file.old) continue;
      else if (state === 'unreadable') note(file, 'This PDF could not be read.');
      else if (state === 'unknown') note(file, 'Saved, but this kind of statement is not read yet.');
      show(2, { text: text() });
    }
    show(2, { state: run.notes.length ? 'notes' : 'done', text: all.length ? text() : 'No new statements' });
  }

  async function read() {
    run.book = await engine.finish();
    alive();
    show(3, { state: 'done', text: count(run.book.movements.length, 'movement') });
  }

  async function match() {
    const { accounts, joined, review, questions } = run.book;
    const unsure = review.filter((r) => r.why === 'which').length + questions.length;
    const parts = [count(accounts.length, 'account')];
    if (joined) parts.push(`${joined} joined`);
    if (unsure) parts.push(`${unsure} to review`);
    show(4, { state: unsure ? 'notes' : 'done', text: parts.join(', ') });
  }

  async function check() {
    const known = run.book.accounts.filter((a) => a.basis && a.basis !== 'none');
    const unchecked = known.filter((a) => a.checked === null).length;
    const wrong = run.book.review.filter((r) => r.why === 'sum').length;
    show(5, {
      state: wrong ? 'notes' : 'done',
      text: `${count(known.length, 'balance')}${unchecked ? `, ${unchecked} could not be checked` : ''}${wrong ? `, ${wrong} to review` : ''}`,
    });
  }

  async function store() {
    await save(run.book, [...files.values()]);
    show(6, { state: 'done', text: 'Saved on this device' });
  }

  const work = [null, find, open, read, match, check, store];

  /** Starts, or continues where it stopped. The first call must come from a click: Google opens a window. */
  async function go() {
    if (run.running || run.cancelled) return false;
    run.running = true;
    try {
      if (!token || !started) {
        show(0, { state: 'working', error: '', text: '' });
        const connected = token || connect();
        const ready = started ? null : engine.start();
        ready?.catch(() => {});
        token = await connected;
        alive();
        show(0, { text: 'Getting ready' });
        await ready;
        started = true;
        alive();
        show(0, { state: 'done', text: 'Connected, read-only' });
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
        seen.clear();
        files.clear();
        run.notes = [];
        for (const s of steps.slice(1)) Object.assign(s, { state: 'waiting', text: '' });
      }
      show(error.restart ? 0 : token || started ? next : 0, {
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
      show(2, {
        text: `${all.filter((f) => f.state === 'opened').length} of ${all.length} opened`,
        ...(run.complete && { state: run.notes.length ? 'notes' : 'done' }),
      });
      // Halfway there are statements still to read: saving now would leave them out for good.
      if (run.complete) for (const step of [read, match, check, store]) await step();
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

export const fileLabel = (file) => bankName(file.bank);
