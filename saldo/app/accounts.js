// The Accounts page: what was found, what needs an answer, and the detail of each account.
import { art, logo } from './art.js';
import { bankName, kindName, typeName } from './banks.js';
import { dollars, h, money, shortDay } from './dom.js';
import { INSTITUTIONS, USABLE } from './institutions.js';
import { accountName, isValued } from './ledger.js';

export const isCard = (a) => a.type === 'card' || a.type === 'line';

/** The figure on the front of a card. Never $0 for something unknown. */
export function headline(a) {
  if (isCard(a) && a.available !== null) return `${money(a.available)} left`;
  if (!isCard(a) && a.balance !== null) return a.currency === 'USD' ? dollars(a.balance) : money(a.balance);
  if (isValued(a)) return 'No value yet';
  return isCard(a) && a.limit !== null ? `${money(a.limit)} limit` : 'No balance yet';
}
/** What went in and, when the value is known at both ends, what it gained. */
export function invested(a) {
  if (a.put_in === null || a.put_in === undefined) return '';
  const since =
    a.since === null
      ? ''
      : a.until
        ? ` from ${shortDay(a.since, true)} to ${shortDay(a.until, true)}`
        : ` since ${shortDay(a.since, true)}`;
  if (a.gain === null || a.gain === undefined) return `${money(a.put_in)} put in${since}`;
  return `${money(a.put_in)} put in · ${a.gain > 0 ? '+' : ''}${money(a.gain)}${since}`;
}
export const basis = (a) =>
  a.basis === 'none' ? 'Only its movements are known' : `Statement, ${shortDay(a.as_of)}`;
/** A date already gone means the next statement has not arrived, so it is not presented as a debt to pay. */
export const dueText = (a, today) =>
  a.type !== 'card' || !a.due || a.billed === 0
    ? ''
    : `${a.due < today ? 'Was due' : 'Due'} ${shortDay(a.due)}`;
export const ending = (a) =>
  isValued(a) ? '' : a.last4 ? `••••\u00a0${a.last4}` : 'Number not shown by the bank';

const why = (a) =>
  a.basis === 'none'
    ? 'Its statements list what went in and out, but not what it is worth.'
    : a.type === 'pension'
      ? `As printed on the statement that closed on ${shortDay(a.as_of, true)}. Your pension is not part of “Your savings” or “What you have”. What it earned comes from the statement of each four months, after commissions.`
      : `As printed on the statement that closed on ${shortDay(a.as_of, true)}. Nothing else is counted until the next one.`;

export function tile(a, open, today) {
  const el = h(
    'button',
    { type: 'button', class: 'tile', 'data-account': a.key, onclick: () => open(a, el) },
    art(a),
    h(
      'span',
      { class: 'about' },
      h('strong', {}, accountName(a)),
      h(
        'span',
        { class: 'quiet' },
        [a.product && !isValued(a) && bankName(a.bank), isValued(a) ? invested(a) : ending(a)]
          .filter(Boolean)
          .join(' · '),
      ),
      h('span', { class: `figure ${a.basis === 'none' ? 'unknown' : ''}` }, headline(a)),
      h('span', { class: 'quiet' }, [basis(a), dueText(a, today)].filter(Boolean).join(' · ')),
    ),
  );
  return el;
}

const figure = (label, value) => value && h('div', {}, h('dt', {}, label), h('dd', {}, value));
const pesos = (n) => (n === null || n === undefined ? '' : money(n));

function movementRow(m) {
  const amount = m.currency === 'USD' ? dollars(m.amount) : money(m.amount);
  const part =
    m.total && m.total !== Math.abs(m.amount) && m.currency === 'CLP'
      ? ` · instalment of ${money(m.total)}`
      : '';
  return h(
    'li',
    {},
    h(
      'span',
      {},
      h('strong', {}, m.shop || kindName(m.kind)),
      h(
        'span',
        { class: 'quiet' },
        `${shortDay(m.day)} · ${m.own ? 'Between your accounts' : kindName(m.kind)}${part}`,
      ),
    ),
    h('b', { class: m.amount > 0 ? 'in' : '' }, `${m.amount > 0 ? '+' : ''}${amount}`),
  );
}

export function detail(a, { ledger, statements, close, download, today, leaveOut, more = 40 }) {
  const movements = ledger.movements.filter((m) => m.account === a.key).reverse();
  const list = h('ul', { class: 'moves' }, movements.slice(0, more).map(movementRow));
  const rest = movements.length - more;
  const use =
    isCard(a) && a.used !== null && a.limit > 0 ? Math.min(100, Math.max(0, (a.used / a.limit) * 100)) : null;
  return h(
    'dialog',
    { class: 'sheet', 'aria-labelledby': 'sheetTitle' },
    h(
      'header',
      {},
      art(a),
      h(
        'div',
        {},
        h('h2', { id: 'sheetTitle' }, accountName(a)),
        h('p', {}, [bankName(a.bank), typeName(a.type), ending(a)].filter(Boolean).join(' · ')),
      ),
      h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: close }, '×'),
    ),
    h('p', { class: `figure ${a.basis === 'none' ? 'unknown' : ''}` }, headline(a)),
    h('p', { class: 'quiet' }, basis(a)),
    use !== null &&
      h(
        'div',
        { class: 'meter', role: 'img', 'aria-label': `${Math.round(use)}% of the limit used` },
        h('span', { style: `width:${use}%` }),
      ),
    h(
      'dl',
      {},
      figure('Limit', pesos(a.limit)),
      figure('Used', isCard(a) ? pesos(a.used) : ''),
      figure('Billed', a.billed ? pesos(a.billed) : ''),
      figure(a.due < today ? 'Was due' : 'Due', a.due && a.billed !== 0 ? shortDay(a.due, true) : ''),
    ),
    isValued(a) && invested(a) && h('p', { class: 'quiet' }, invested(a)),
    h('p', { class: 'why' }, why(a)),
    h('h3', {}, 'Movements'),
    movements.length ? list : h('p', { class: 'quiet' }, 'None yet.'),
    rest > 0 &&
      h(
        'button',
        {
          type: 'button',
          onclick: (e) => (list.append(...movements.slice(more).map(movementRow)), e.target.remove()),
        },
        `Show ${rest} more`,
      ),
    statements.length > 0 && h('h3', {}, 'Statements'),
    statements.length > 0 &&
      h(
        'ul',
        { class: 'papers' },
        statements.map((s) =>
          h(
            'li',
            {},
            h('span', {}, `Closed ${shortDay(s.end, true)}`),
            h('button', { type: 'button', onclick: () => download(s.ref) }, 'Download PDF'),
          ),
        ),
      ),
    h(
      'button',
      { type: 'button', class: 'rest', onclick: leaveOut },
      `Leave ${bankName(a.bank)} out of Saldo`,
    ),
  );
}

/** Accounts you added by hand that a statement may have brought too. */
export function questions({ ledger, manual, answerManual }) {
  const ask = (text, yes, no, onyes, onno) =>
    h(
      'div',
      { class: 'ask' },
      h('p', {}, text),
      h(
        'div',
        {},
        h('button', { type: 'button', class: 'primary', onclick: onyes }, yes),
        h('button', { type: 'button', onclick: onno }, no),
      ),
    );
  const own = manual.flatMap(({ account, index }) => {
    if (account.same || account.archived || account.remote) return [];
    const twin = ledger.accounts.find(
      (a) =>
        !isValued(a) &&
        (account.kind === 'card') === isCard(a) &&
        account.name.toLowerCase().includes(bankName(a.bank).toLowerCase()),
    );
    return twin
      ? [
          ask(
            `Is “${account.name}”, which you added by hand, the same as ${accountName(twin)} ${ending(twin)}?`,
            'Same account',
            'Different',
            () => answerManual(index, twin.key),
            () => answerManual(index, 'different'),
          ),
        ]
      : [];
  });
  return own;
}

export function accountsPage({
  ledger,
  statements,
  open,
  update,
  busy,
  add,
  coverage,
  updatedAt,
  outdated,
  storageProblem,
  today,
  uses,
  setUse,
}) {
  const found = ledger?.accounts ?? [];
  const button = h(
    'button',
    { type: 'button', class: 'primary', id: 'update', onclick: update, disabled: busy },
    busy ? 'Updating…' : 'Update my accounts',
  );
  const group = (title, list) =>
    list.length > 0 &&
    h(
      'section',
      {},
      h('h2', {}, title),
      h(
        'div',
        { class: 'tiles' },
        list.map((a) => tile(a, open, today)),
      ),
    );
  const order = (a, b) =>
    (b.basis !== 'none') - (a.basis !== 'none') ||
    (b.available ?? b.balance ?? 0) - (a.available ?? a.balance ?? 0);
  return h(
    'div',
    { class: 'accounts' },
    h(
      'div',
      { class: 'top' },
      h('div', {}, h('h1', {}, 'Accounts'), updatedAt && h('p', { class: 'quiet' }, `Updated ${updatedAt}`)),
      h(
        'div',
        { class: 'buttons' },
        h('button', { type: 'button', id: 'addPdf', onclick: add, disabled: busy }, 'Add a PDF'),
        found.length > 0 && button,
      ),
    ),
    storageProblem && h('p', { class: 'flag wide', role: 'alert' }, storageProblem),
    found.length === 0 &&
      h(
        'section',
        { class: 'empty' },
        h(
          'div',
          { class: 'fan', 'aria-hidden': 'true' },
          ['a', 'b', 'c'].map((bank) => art({ bank, type: 'card', product: '', last4: '' })),
        ),
        h(
          'h2',
          {},
          outdated
            ? 'Saldo now reads each statement with its own template'
            : ledger
              ? 'No accounts found yet'
              : 'See what you really have, in one place',
        ),
        h(
          'p',
          {},
          ledger
            ? 'No statements turned up in your email or Drive. Add a PDF, or try again when one arrives.'
            : 'Saldo finds the statements you already get by email and reads them on this device. Today it reads Santander’s credit card and bank accounts.',
        ),
        button,
        h('p', { class: 'quiet' }, 'Only statements count. Each one is filed in your Drive as it arrived.'),
      ),
    group('Cards', found.filter(isCard).sort(order)),
    group('Accounts', found.filter((a) => !isCard(a) && !isValued(a)).sort(order)),
    group('Investments', found.filter((a) => a.type === 'investment').sort(order)),
    group('Pension', found.filter((a) => a.type === 'pension').sort(order)),
    supported(uses, setUse, !!busy),
    coverage,
    statements,
  );
}
/** What Saldo can read today, by its picture. You tick what you use, and only that is looked for. */
export function supported(uses, setUse, busy) {
  const later = new Map(INSTITUTIONS.filter((i) => !i.reads).map((i) => [i.group ?? i.name, i]));
  return h(
    'section',
    { class: 'supported', id: 'supported' },
    h('h2', {}, 'Supported banks and cards'),
    h(
      'p',
      { class: 'quiet' },
      'Tick the ones you use. Each update checks that all their statements are in Drive, and asks Gmail only for those that are missing.',
    ),
    h(
      'ul',
      { class: 'canRead' },
      USABLE.map((u) =>
        h(
          'li',
          {},
          h(
            'label',
            {},
            art({ bank: u.key, type: u.type, product: u.product, last4: '' }),
            h('span', {}, h('strong', {}, u.institution), h('span', { class: 'quiet' }, u.name)),
            h('input', {
              type: 'checkbox',
              'data-use': u.id,
              checked: uses.includes(u.id),
              disabled: busy,
              onchange: (e) => setUse(u.id, e.target.checked),
            }),
          ),
        ),
      ),
    ),
    h('h3', {}, 'Not supported yet'),
    h('p', { class: 'quiet' }, 'They are not looked for until Saldo can read them.'),
    h(
      'ul',
      { class: 'toCome' },
      [...later].map(([name, i]) =>
        h('li', {}, i.key ? logo(i.key) : h('span', { class: 'logo letter' }, name[0]), name),
      ),
    ),
  );
}
export { logo };
