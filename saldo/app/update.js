// The pop-up: one path, ten steps, and a tray with one slip for each statement.
import { h, shortDay } from './dom.js';
import { createDrive } from './drive.js';
import { createEngine } from './engine.js';
import { gmail } from './gmail.js';
import { NAMES, SUPPORTED, inWords } from './institutions.js';
import { createRun, isOpen } from './run.js';
import { createTray } from './tray.js';

const SPOKEN = {
  waiting: 'waiting',
  working: 'in progress',
  done: 'done',
  notes: 'done, with notes',
  failed: 'failed',
};
const access = { token: '', until: 0, drive: false };
export function forgetAccess() {
  access.token = '';
  access.until = 0;
}

/** Google signs in from its own page, in another window, and passes the access on. */
function askGoogle(signal) {
  const name = crypto.randomUUID();
  const channel = new BroadcastChannel(`saldo-${name}`);
  const open = () => window.open(`/saldo/oauth.html#${name}`, '_blank', 'noopener,noreferrer');
  const token = new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(Error('cancelled')));
    channel.onmessage = ({ data }) => {
      if (!data?.token) return;
      access.token = data.token;
      access.drive = !!data.drive;
      access.until = Date.now() + Math.min(Number(data.seconds) || 3600, 3600) * 1000 - 60_000;
      resolve(data.token);
    };
  }).finally(() => channel.close());
  open();
  return { token, open };
}

/**
 * Opens the pop-up and starts at once. `app` gives: previous, today, secrets(), addSecret(text), leftOut(), stored(ref),
 * save(book, files), waiting, firstTime, backup(), touch(), done().
 */
export function openUpdate(app) {
  const stop = new AbortController();
  const engine = createEngine({
    previous: app.previous,
    today: app.today,
    secrets: app.secrets,
    leftOut: app.leftOut,
  });
  let google = null;
  let form = null;

  const drive = createDrive({ token: () => access.token, signal: stop.signal });
  async function driving(work) {
    try {
      return await work(drive);
    } catch (error) {
      if (error.reconnect) forgetAccess();
      throw error;
    }
  }

  const run = createRun({
    connect() {
      if (access.token && access.until > Date.now()) return Promise.resolve(access.token);
      google = askGoogle(stop.signal);
      return google.token.finally(() => (google = null));
    },
    gmail: async (path, token, signal, onWait) => {
      try {
        return await gmail(path, { token, signal, onWait });
      } catch (error) {
        if (error.reconnect) forgetAccess();
        throw error;
      }
    },
    drive: {
      list: () => driving((d) => d.list()),
      download: (id) => driving((d) => d.download(id)),
      has: (ref) => drive.has(ref),
      file: (f) => driving((d) => d.file(f)),
    },
    canDrive: () => access.drive,
    hash: app.hash,
    known: app.known,
    toFile: app.toFile,
    purchases: app.purchases,
    keepReceipts: app.keepReceipts,
    engine,
    stored: app.stored,
    save: app.save,
    waiting: app.waiting,
    plan: app.plan,
    knownMail: app.knownMail,
    askId: async () =>
      !app.secrets().length &&
      new Promise((resolve) => {
        form = { resolve };
        draw();
      }),
    changed() {
      app.touch();
      draw();
    },
  });

  const steps = h('ol', { class: 'steps' });
  const items = run.steps.map((s) => {
    const li = h(
      'li',
      { 'data-state': 'waiting' },
      h('span', { class: 'dot', 'aria-hidden': 'true' }),
      h(
        'div',
        {},
        h('strong', {}, s.name),
        h('span', { class: 'sr' }),
        h('p', {}),
        h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i')),
      ),
      h('div', { class: 'extra' }),
    );
    steps.append(li);
    return li;
  });
  const tray = createTray();
  const title = h('h2', { id: 'updateTitle' }, 'Updating your accounts');
  const lead = h(
    'p',
    { class: 'quiet' },
    'Your statements are opened and read on this device. Nothing in them is sent anywhere else.',
  );
  const scope = h(
    'details',
    { class: 'scope' },
    h('summary', {}, 'What Saldo reads'),
    ...SUPPORTED.map(([name, reads]) => h('p', {}, h('strong', {}, name), `: ${inWords(reads)}.`)),
    h(
      'p',
      {},
      `Not supported yet: statements from ${NAMES.filter((n) => !SUPPORTED.some(([s]) => s === n)).join(', ')}. They are not looked for until Saldo can read them.`,
    ),
    h(
      'p',
      {},
      h('strong', {}, 'Receipts'),
      ': emails that carry the exact amount of one of your purchases, around its day. Promotions are left out, and no other email is opened.',
    ),
  );
  const live = h('p', { class: 'sr', role: 'status' });
  const notes = h('div', { class: 'notes' });
  const foot = h('footer');
  const dialog = h(
    'dialog',
    { class: 'update', 'aria-labelledby': 'updateTitle' },
    title,
    lead,
    scope,
    tray.el,
    steps,
    notes,
    live,
    foot,
  );
  document.body.append(dialog);

  const button = (text, onclick, primary) =>
    h('button', { type: 'button', class: primary ? 'primary' : '', onclick }, text);
  let shownFoot = '';
  let shownNotes = '';
  let shownExtra = '';
  let finished = false;

  function close() {
    if (!finished) {
      stop.abort();
      run.cancel();
      form?.resolve(false);
    } else engine.stop();
    dialog.close();
  }

  function idForm() {
    const input = h('input', {
      type: 'text',
      autocomplete: 'off',
      placeholder: '12.345.678-5',
      'aria-describedby': 'idHelp',
      id: 'idInput',
    });
    const error = h('p', { class: 'error', role: 'alert' });
    const answer = (given) => {
      const { resolve } = form;
      form = null;
      resolve(given);
      draw();
    };
    return h(
      'form',
      {
        onsubmit: async (e) => {
          e.preventDefault();
          if (input.value.replace(/\D/g, '').length < 5)
            return void (error.textContent = 'Enter the whole number, with its last digit.');
          await app.addSecret(input.value.trim());
          answer(true);
        },
      },
      h('label', { for: 'idInput' }, 'Your ID number'),
      input,
      h(
        'p',
        { class: 'quiet', id: 'idHelp' },
        'Most statements are locked with it, or with part of it. Saldo tries the usual ways. It stays in your encrypted vault.',
      ),
      error,
      h(
        'div',
        { class: 'buttons' },
        h('button', { class: 'primary' }, 'Open them'),
        button('Skip for now', () => answer(false)),
      ),
    );
  }

  function noteRow(n) {
    const where = `${n.name || 'A PDF'}${n.day ? ` · ${shortDay(n.day)}` : ''}`;
    if (!n.locked || run.running) return h('li', {}, h('strong', {}, where), h('span', {}, n.text));
    const input = h('input', {
      type: 'password',
      autocomplete: 'off',
      'aria-label': `Password for the ${where} statement`,
      placeholder: 'PDF password',
    });
    const error = h('p', { class: 'error', role: 'alert' });
    const submit = h('button', {}, 'Open');
    return h(
      'li',
      {},
      h('strong', {}, where),
      h('span', {}, n.text),
      h(
        'form',
        {
          onsubmit: async (e) => {
            e.preventDefault();
            const typed = input.value;
            input.value = '';
            if (!typed) return;
            submit.disabled = true;
            const good = await run
              .unlock(n.ref, typed)
              .catch((err) => ((error.textContent = err.message), null));
            submit.disabled = false;
            if (good) await app.addSecret(typed);
            if (good === false)
              error.textContent = 'That password did not open it. Your bank’s email says which one it is.';
            else if (good && run.complete) app.done();
          },
        },
        input,
        submit,
        error,
      ),
    );
  }

  /** How far a step is: done and total. Nothing for steps that take a moment. */
  function amount(name) {
    const { counts } = run;
    if (name === 'Fetch from Gmail') return [counts.scanned, counts.emails];
    if (name === 'File in Drive') return [counts.filed, counts.filing];
    const all = run.papers();
    if (name === 'Open them') return [all.filter((p) => p.state).length, all.length];
    if (name === 'Read them') {
      const open = all.filter(isOpen);
      return [open.filter((p) => p.state !== 'opened').length, open.length];
    }
    return [0, 0];
  }

  /** Repaints only what changed, so focus and what you are typing stay put. */
  function draw() {
    tray.show(run.papers(), run.counts);
    run.steps.forEach((s, i) => {
      const li = items[i];
      const text = s.error || s.text;
      if (li.dataset.state !== s.state) {
        li.dataset.state = s.state;
        li.querySelector('.sr').textContent = `, ${SPOKEN[s.state]}`;
        if (s.state === 'working') li.setAttribute('aria-current', 'step');
        else li.removeAttribute('aria-current');
        if (s.state !== 'waiting')
          live.textContent = `${s.name}: ${SPOKEN[s.state]}. ${s.state === 'working' ? '' : text}`;
      }
      const p = li.querySelector('p');
      const shown = i === 0 && google && s.state === 'working' ? 'Continue in the Google window' : text;
      if (p.textContent !== shown) p.textContent = shown;
      const [n, of] = s.state === 'working' ? amount(s.name) : [0, 0];
      const bar = li.querySelector('.bar');
      bar.hidden = !of;
      if (of) bar.firstChild.style.width = `${(n / of) * 100}%`;
    });
    const extra = google ? 'google' : form ? 'id' : '';
    if (extra !== shownExtra) {
      shownExtra = extra;
      items[0]
        .querySelector('.extra')
        .replaceChildren(...(google ? [button('Open Google again', () => google?.open())] : []));
      // In the step that needs it: the PDFs in Drive are opened before those in the email.
      for (const li of items.slice(1)) li.querySelector('.extra').replaceChildren();
      if (form) {
        const here = items[run.steps.findIndex((s) => s.state === 'working')];
        here.querySelector('.extra').replaceChildren(idForm());
        here.querySelector('input').focus();
      }
    }
    const list = JSON.stringify([run.notes, run.running, finished]);
    if (list !== shownNotes) {
      shownNotes = list;
      notes.replaceChildren(
        ...(run.notes.length && !run.running
          ? [
              h(
                'h3',
                {},
                run.notes.length === 1
                  ? 'One statement needs a look'
                  : `${run.notes.length} statements need a look`,
              ),
              h('ul', {}, run.notes.map(noteRow)),
            ]
          : []),
      );
    }
    const failed = run.steps.some((s) => s.state === 'failed');
    const state = finished ? 'finished' : failed && !run.running ? 'failed' : 'running';
    if (state !== shownFoot) {
      shownFoot = state;
      foot.replaceChildren(
        ...(state === 'finished'
          ? [
              app.needs() > 0 && button('See my accounts', close),
              app.needs() > 0
                ? button('Answer what is left', () => (close(), (location.hash = 'todo')), true)
                : button('See my accounts', close, true),
            ].filter(Boolean)
          : state === 'failed'
            ? [button('Try again', go, true), button('Cancel', close)]
            : [
                app.firstTime && button('Download a backup first', app.backup),
                button('Cancel', close),
              ].filter(Boolean)),
      );
      if (state !== 'running')
        (foot.querySelector('.primary') ?? foot.querySelector('button')).focus({ preventScroll: true });
      // What was found comes first; what needs a look is below.
      if (state === 'finished') dialog.scrollTop = 0;
    }
  }

  async function go() {
    const good = await run.go();
    if (run.cancelled) return;
    if (good) {
      finished = true;
      title.textContent = 'Your accounts are up to date';
      lead.textContent = app.summary(run.book);
    }
    draw();
    if (good) app.done();
  }

  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    app.closed();
  });
  dialog.showModal();
  go();
  return { close, run };
}
