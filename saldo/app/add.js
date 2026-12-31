// Adding a PDF by hand: a statement your bank does not email, or a payslip.
import { bankName, typeName } from './banks.js';
import { h, shortDay } from './dom.js';

const BIGGEST = 12_000_000;
const CHOICES = ['bice', 'santander', 'chile', 'falabella', 'tenpo'];

/** engine: Python, already told how to start · hash(bytes) · today · save(book, files) · close() */
export function addSheet({ engine, hash, today, save, close, touch }) {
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

  async function read(row, file, bank = '', password) {
    touch();
    await start();
    await engine.know({ ref: file.ref, bank, day: today, byHand: true });
    const answer = await engine.file(file.id, 0, file.bytes, password);
    file.state = answer.state;
    file.bank = answer.bank || bank;
    file.day = answer.day ?? today;
    if (answer.state === 'opened') {
      file.kind = answer.type;
      await save(await engine.finish(), [file]);
      const what =
        answer.type === 'payslip'
          ? `Payslip for ${answer.month}`
          : `${bankName(answer.bank)} ${typeName(answer.type).toLowerCase()}, ${shortDay(answer.day, true)}`;
      return row.show(`${what}. Added.`);
    }
    if (answer.state === 'skipped') return row.show('Already added.');
    if (answer.state === 'bank')
      return row.show(
        'Which bank is it from?',
        CHOICES.map((b) =>
          h(
            'button',
            { type: 'button', onclick: () => run(row, () => read(row, file, b, password)) },
            bankName(b),
          ),
        ),
      );
    if (answer.state === 'locked' || answer.state === 'rut') {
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
            if (typed.value) run(row, () => read(row, file, bank, typed.value));
          },
        },
        typed,
        h('button', {}, 'Open'),
      );
      return row.show(password ? 'That password did not open it.' : 'It is locked.', [form]);
    }
    row.show(
      answer.state === 'unreadable'
        ? 'This PDF could not be read.'
        : 'This kind of document is not read yet. Nothing was saved.',
    );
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
      run(row, () => read(row, { ref: `${id}:0`, id, index: 0, title: f.name, byHand: true, bytes }));
    }
  });
  const dialog = h(
    'dialog',
    { class: 'sheet', 'aria-labelledby': 'addTitle' },
    h('h2', { id: 'addTitle' }, 'Add PDFs'),
    h(
      'p',
      { class: 'quiet' },
      'Statements your bank does not email, or payslips. They are read here and kept encrypted.',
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
