// One update: always these steps, in this order, whoever sent the statements. It knows nothing about the screen, nor how any statement is read.
import { EMAILS_A_MINUTE } from './gmail.js';
import { pair, queryFor } from './receipts.js';

export const STEPS = [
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
];
const [CONNECT, DRIVE, CHECK, FIND, OPEN, READ, ACCOUNTS, SAVE, FILE, RECEIPTS] = STEPS.keys();
const AT_ONCE = 4;
const MAILS_FOR_ONE = 5; // emails looked at for one purchase
/** It opened, whatever became of it. */
export const isOpen = (f) => ['opened', 'read', 'unsupported', 'mismatch'].includes(f.state);
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const slashed = (day) => new Date(day * 86400000).toISOString().slice(0, 10).replaceAll('-', '/');
const bytesOf = (s) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/**
 * connect() -> token · gmail(path, token, signal, onWait) · engine: Python · stored(ref) -> bytes of a saved PDF
 * drive: list, download, file · canDrive() · hash(bytes) · known(ref): already kept on this device
 * plan(book) -> { have, missing, searches: [{ name, domains, ranges }] } · knownMail(id): nothing new in that email
 * toFile(book) -> [{ref, statement}], every statement read
 * purchases(book) -> [{key, day, amount, currency}] to look for receipts of · keepReceipts(found, asked)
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
  purchases = () => [],
  keepReceipts = async () => {},
  engine,
  stored,
  save,
  askId = async () => false,
  waiting = [],
  plan: planFor = () => ({ have: 0, missing: [], searches: [] }),
  knownMail = () => false,
  changed = () => {},
}) {
  const steps = STEPS.map((name) => ({ name, state: 'waiting', text: '', error: '' }));
  const stop = new AbortController();
  const files = new Map();
  const seen = new Set();
  const inHand = new Set(); // emails whose PDFs are already here
  let token = '';
  let started = false;
  let plan = null;
  let ids = null;
  let next = 0;
  let forged = 0;
  let missing = 0;
  let fetched = 0;
  let asked = false;

  const run = {
    steps,
    notes: [],
    /** What is known so far, for showing it while it happens. */
    counts: { emails: 0, scanned: 0, forged: 0, payslips: 0, inDrive: 0, filing: 0, filed: 0 },
    papers: () =>
      [...files.values()].map(({ ref, from, name, state, how, kind }) => ({
        ref,
        name: from || name,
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
  /** `ours`: Saldo slowing down by itself. While emails are read, the time left already says it. */
  const paused = (i) => (ms, ours) => {
    if (ours && i === FIND) return;
    if (!steps[i].text.includes('pause'))
      show(i, {
        text: `${steps[i].text ? `${steps[i].text}. ` : ''}${ours ? `Gmail’s limit for this minute, a pause of about ${Math.ceil(ms / 1000)} s` : 'Gmail asked for a pause, continuing soon'}`,
      });
  };

  async function find() {
    if (!plan.searches.length)
      return show(FIND, {
        state: 'done',
        text: 'Nothing to look for. Tick the accounts you use, in Accounts',
      });
    if (!ids) {
      const all = [];
      for (const { domains, ranges } of plan.searches)
        for (const [from, to] of ranges) {
          // Not `filename:pdf`: Gmail goes by the name, and some send their PDF without an extension.
          // Gmail leaves out the day after `before`, and counts days where you are.
          const q = `from:(${domains.join(' OR ')}) after:${slashed(from - 1)} before:${slashed(to + 2)} has:attachment -in:spam -in:trash -in:sent`;
          let page = '';
          do {
            const params = new URLSearchParams({ q, maxResults: 100, ...(page && { pageToken: page }) });
            const answer = await gmail(`messages?${params}`, token, stop.signal, paused(FIND));
            alive();
            all.push(...(answer.messages ?? []).map((m) => m.id));
            page = answer.nextPageToken;
          } while (page);
        }
      ids = [...new Set(all)].filter((id) => !knownMail(id) && !inHand.has(id));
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
            fetched++;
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
        show(FIND, { text: `${seen.size} of ${ids.length} emails checked${left(ids.length - seen.size)}` });
      },
    );
    const rejected = forged ? `, ${forged} rejected as not genuine` : '';
    const gone = missing ? `, ${missing} no longer in Gmail` : '';
    show(FIND, {
      state: missing ? 'notes' : 'done',
      text: `${fetched ? count(fetched, 'new PDF') : 'Nothing new'} from ${plan.searches.map((x) => x.name).join(' and ')}${rejected}${gone}`,
    });
  }

  /** What is already in Drive: your statements, those Saldo filed, and payslips. The update can go on without it. */
  async function look() {
    if (!drive || !canDrive())
      return show(DRIVE, {
        state: 'notes',
        text: 'Drive was not allowed, so only Gmail and this device are used',
      });
    show(DRIVE, { text: 'Looking in Personal' });
    let found;
    try {
      found = await drive.list();
    } catch (error) {
      if (!error.without) throw error;
      return show(DRIVE, { state: 'notes', text: `${error.message} Only Gmail and this device are used.` });
    }
    alive();
    const fresh = [];
    for (const f of found.files) {
      if (f.mine) {
        // Filed by Saldo and unknown to this device: read from here, and not from the email again.
        if (!files.has(f.ref) && !(await known(f.ref))) fresh.push(f);
        run.counts.inDrive++;
        continue;
      }
      run.counts[f.payslip ? 'payslips' : 'inDrive']++;
      if (!f.hash || !(files.has(refOf(f.hash)) || (await known(refOf(f.hash))))) fresh.push(f);
    }
    let n = 0;
    for (const f of fresh) {
      const bytes = await drive.download(f.id);
      alive();
      const ref = f.mine ? f.ref : refOf(f.hash || (await hash(bytes)));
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
          ...(!f.mine && { byHand: true }),
        });
      }
      show(DRIVE, { text: `${++n} of ${fresh.length} new PDFs read` });
    }
    const { payslips, inDrive } = run.counts;
    show(DRIVE, {
      state: 'done',
      text: `${count(inDrive, 'statement')} and ${count(payslips, 'payslip')}, ${fresh.length ? `${fresh.length} new here` : 'none new'}`,
    });
  }

  /** Reads what is here, and works out which statements the accounts you use still lack. */
  async function check() {
    for (const { ref, from = '', day = 0 } of waiting) {
      await engine.know({ ref, from, day });
      if (!files.has(ref))
        files.set(ref, { ref, id: ref.split(':')[0], attachment: '', from, day, state: '' });
    }
    await open(CHECK);
    await read(CHECK);
    for (const ref of files.keys()) inHand.add(ref.split(':')[0]);
    plan = planFor(await engine.finish());
    alive();
    const { have, missing: lacking } = plan;
    show(CHECK, {
      state: 'done',
      text: `${have ? `${count(have, 'statement')} in place` : 'None in place yet'}${lacking.length ? `, ${lacking.length} missing` : have ? ', none missing' : ''}`,
    });
  }

  async function openOne(file, password) {
    const answer = await engine.file(file.ref, file.bytes, password);
    Object.assign(file, { state: answer.state, how: answer.how });
    return answer.state;
  }

  async function open(at = OPEN) {
    const text = () => {
      const all = [...files.values()];
      const others = all.filter((f) => f.state === 'other').length;
      const opened = all.filter((f) => isOpen(f)).length;
      return `${opened} of ${files.size - others} opened${others ? `, ${others} not a statement` : ''}`;
    };
    if (files.size) show(at, { text: text() });
    for (const file of [...files.values()]) {
      if (file.state) continue;
      file.bytes ??= await stored(file.ref);
      if (!file.bytes && file.attachment) {
        try {
          const path = `messages/${encodeURIComponent(file.id)}/attachments/${encodeURIComponent(file.attachment)}`;
          file.bytes = bytesOf((await gmail(path, token, stop.signal, paused(at))).data);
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
        show(at, { text: 'Your ID number opens most statements' });
        if (await askId()) state = await openOne(file);
      }
      alive();
      if (state === 'known') files.delete(file.ref);
      else if (state === 'other') file.bytes = null;
      else if (state === 'locked') note(file, 'Needs its password.', true);
      else if (state === 'unreadable') note(file, 'This PDF is damaged or too big.');
      show(at, { text: text() });
    }
    show(at, {
      state: run.notes.length ? 'notes' : 'done',
      text: files.size ? text() : 'Nothing new',
    });
  }

  /** Each one with the template of its format. Without one it is kept, for when Saldo learns to read it. */
  async function read(at = READ) {
    const all = [...files.values()].filter((f) => f.state === 'opened');
    let n = 0;
    for (const file of all) {
      const { state, name, kind = file.kind, day = file.day, dollars } = await engine.read(file.ref);
      alive();
      Object.assign(file, { state, kind, day, name: name || file.name });
      if (state === 'other') file.bytes = null;
      else if (state === 'mismatch')
        note(file, 'Saldo misread it, so its figures were left out. Nothing is wrong with the statement.');
      else if (dollars) note(file, 'Read in pesos. Its pages in dollars are not supported yet.');
      show(at, { text: `${++n} of ${all.length} looked at` });
    }
    const has = (state) => [...files.values()].filter((f) => f.state === state).length;
    const later = has('unsupported');
    show(at, {
      state: run.notes.length ? 'notes' : 'done',
      text: [...files.values()].some(isOpen)
        ? `${has('read')} read and adding up${later ? `, ${later} not supported yet` : ''}`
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
    await save(
      run.book,
      [...files.values()].filter((f) => f.state !== 'other'),
    );
    show(SAVE, { state: 'done', text: 'Saved on this device' });
  }

  /** Puts in Drive what the banks emailed. The accounts are already saved by now. */
  async function keep() {
    if (!drive || !canDrive())
      return show(FILE, { state: 'notes', text: 'Skipped, because Drive was not allowed' });
    if (steps[DRIVE].state === 'notes')
      return show(FILE, { state: 'notes', text: 'Skipped, because Drive could not be read' });
    const list = toFile(run.book);
    Object.assign(run.counts, { filing: list.length, filed: 0 });
    let added = 0;
    try {
      for (const { ref, statement } of list) {
        const bytes = drive.has(ref) ? null : (files.get(ref)?.bytes ?? (await stored(ref)));
        alive();
        if (bytes && (await drive.file({ ref, bytes, hash: await hash(bytes), statement })) === 'filed')
          added++;
        run.counts.filed++;
        show(FILE, { text: `${run.counts.filed} of ${list.length} checked, ${added} filed` });
      }
    } catch (error) {
      if (run.cancelled) throw error;
      if (!error.without)
        throw Object.assign(error, { message: `${error.message} Your accounts are already saved.` });
      return show(FILE, { state: 'notes', text: `${error.message} Your accounts are already saved.` });
    }
    show(FILE, {
      state: 'done',
      text: added
        ? `${count(added, 'statement')} filed in Personal/statements`
        : 'Everything was already there',
    });
  }

  /** What shops emailed about your purchases, found by the amount. The accounts are already saved, so a fault here stops nothing. */
  async function receipts() {
    const all = purchases(run.book);
    if (!all.length) return show(RECEIPTS, { state: 'done', text: 'No new purchases to look for' });
    const mails = new Map();
    const candidates = [];
    const asked = [];
    const text = () => `${asked.length} of ${count(all.length, 'purchase')} looked for`;
    let failure = null;
    try {
      await each(all, async (p) => {
        const params = new URLSearchParams({ q: queryFor(p), maxResults: MAILS_FOR_ONE });
        const answer = await gmail(`messages?${params}`, token, stop.signal, paused(RECEIPTS));
        for (const { id } of answer.messages ?? []) {
          if (!mails.has(id))
            mails.set(
              id,
              gmail(
                `messages/${encodeURIComponent(id)}?format=full`,
                token,
                stop.signal,
                paused(RECEIPTS),
              ).catch((error) => {
                if (!error.gone) throw error;
                return null;
              }),
            );
          const raw = await mails.get(id);
          alive();
          const receipt = raw && (await engine.receipt(raw, p));
          if (receipt) candidates.push({ ...p, receipt });
        }
        asked.push(p);
        show(RECEIPTS, { text: text() });
      });
    } catch (error) {
      if (run.cancelled) throw error;
      if (error.reconnect) token = '';
      failure = error;
    }
    const found = pair(candidates);
    await keepReceipts(found, asked);
    const n = Object.keys(found).length;
    const listed = Object.values(found).filter((r) => r.items.length).length;
    const said = n
      ? `${count(n, 'receipt')} found for ${count(asked.length, 'purchase')}, ${listed} with what you bought`
      : `None found for ${count(asked.length, 'purchase')}`;
    show(RECEIPTS, {
      state: failure ? 'notes' : 'done',
      text: failure ? `${said}. ${failure.message} The next update looks for the rest.` : said,
    });
  }

  const work = [null, look, check, find, open, read, accounts, store, keep, receipts];

  /** Starts, or continues where it stopped. The first call must come from a click: Google opens a window. */
  async function go() {
    if (run.running || run.cancelled) return false;
    run.running = true;
    try {
      if (!token || !started) {
        show(CONNECT, { state: 'working', error: '', text: '' });
        const connected = token || connect();
        const ready = started ? null : engine.start().then(() => engine.begin());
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
        ids = plan = null;
        inHand.clear();
        forged = missing = fetched = 0;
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
        text: `${all.filter((f) => isOpen(f)).length} of ${all.filter((f) => f.state !== 'other').length} opened`,
        ...(run.complete && { state: run.notes.length ? 'notes' : 'done' }),
      });
      // Halfway there are statements still to read: saving now would leave them out for good.
      if (run.complete) for (const step of [read, accounts, store, keep]) await step();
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
