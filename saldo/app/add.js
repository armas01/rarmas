// Adding a PDF by hand: a statement that does not come by email, or a payslip. Any institution.
import { typeName } from './banks.js';
import { h, shortDay } from './dom.js';

const BIGGEST = 12_000_000;

/** engine: Python, already told how to start · reader(original, plain, missed) · addSecret(text) · hash(bytes) · today · save(book, files) · close() */
export function addSheet({ engine, reader, addSecret, hash, today, save, close, touch }) {
  const list = h('ul', { class: 'added' });
  const status = h('p', { class: 'sr', role: 'status' });
  const input = h('input', { type: 'file', id: 'pdfs', accept: 'application/pdf,.pdf', multiple: true });
  let started = null;
  let queue = Promise.resolve();

  const start = () =>
    (started ??= engine.start().catch((e) => {
      started = null;
      throw e;
    }));

  async function read(row, file, password) {
    touch();
    await start();
    await engine.know({ ref: file.ref, from: '', day: today });
    const answer = await engine.file(file.ref, file.bytes, password);
    if (answer.state === 'known') return row.show('Already added.');
    if (answer.state === 'locked') {
      const typed = h('input', {
        type: 'password',
        autocomplete: 'off',
        'aria-label': `Password for ${file.title}`,
        placeholder: 'PDF password',
      });
      const form = h(
        'form',
        {
          onsubmit: (e) => {
            e.preventDefault();
            if (typed.value) run(row, () => read(row, file, typed.value));
          },
        },
        typed,
        h('button', {}, 'Open'),
      );
      return row.show(password ? 'That password did not open it.' : 'It is locked.', [form]);
    }
    if (answer.state === 'unreadable') return row.show('This PDF is damaged or too big.');
    if (answer.state === 'other') return row.show('This is not a statement or a payslip. Nothing was saved.');
    if (password) await addSecret(password);
    row.show('Claude is reading it…');
    const doc = await reader(file.bytes, answer.plain);
    let told = await engine.told(file.ref, doc);
    if (told.missed) {
      const second = await engine.told(file.ref, await reader(file.bytes, answer.plain, told.missed));
      told = second.missed ? await engine.told(file.ref, doc) : second;
    }
    if (told.kind === 'other') return row.show('This is not a statement or a payslip. Nothing was saved.');
    Object.assign(file, { state: 'read', name: told.name, kind: told.kind, day: told.day ?? today });
    await save(await engine.finish(), [file]);
    const what =
      told.kind === 'payslip'
        ? `Payslip for ${told.month}`
        : `${told.name} ${typeName(told.type).toLowerCase()}, ${shortDay(told.day, true)}`;
    row.show(`${what}. Added.`);
  }
  /** One at a time: each one is saved before the next is read. */
  function run(row, work) {
    row.show('Reading…');
    queue = queue.then(work).catch((e) => row.show(e.message));
    return queue;
  }
  input.addEventListener('change', async () => {
    const files = [...input.files];
    input.value = '';
    for (const f of files) {
      const text = h('span', {});
      const extra = h('div', { class: 'buttons' });
      list.append(h('li', {}, h('strong', {}, f.name), text, extra));
      const row = {
        show(says, more = []) {
          text.textContent = says;
          extra.replaceChildren(...more);
          status.textContent = `${f.name}: ${says}`;
        },
      };
      if (f.size > BIGGEST) {
        row.show('Too big: the limit is 12 MB.');
        continue;
      }
      const bytes = new Uint8Array(await f.arrayBuffer());
      const id = (await hash(bytes)).slice(0, 24);
      run(row, () => read(row, { ref: `${id}:0`, id, title: f.name, byHand: true, bytes }));
    }
  });
  const dialog = h(
    'dialog',
    { class: 'sheet', 'aria-labelledby': 'addTitle' },
    h('h2', { id: 'addTitle' }, 'Add PDFs'),
    h(
      'p',
      { class: 'quiet' },
      'Statements that do not come by email, or payslips, from any institution. They are kept encrypted.',
    ),
    h('label', { for: 'pdfs' }, 'Choose one or more'),
    input,
    list,
    status,
    h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: () => queue.then(close) }, 'Done')),
  );
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    queue.then(close);
  });
  return dialog;
}
