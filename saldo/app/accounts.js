// The Accounts page: what was found, what needs an answer, and the detail of each account.
import { art, logo } from './art.js';
import { bankName, kindName, typeName } from './banks.js';
import { dollars, h, money, shortDay } from './dom.js';
import { accountName } from './ledger.js';

export const isCard = (a) => a.type === 'card' || a.type === 'line';

/** The figure on the front of a card. Never $0 for something unknown. */
export function headline(a) {
  if (isCard(a) && a.available !== null) return `${money(a.available)} left`;
  if (!isCard(a) && a.balance !== null) return a.currency === 'USD' ? dollars(a.balance) : money(a.balance);
  return isCard(a) && a.limit !== null ? `${money(a.limit)} limit` : 'No balance yet';
}
export function basis(a) {
  if (a.basis === 'none')
    return isCard(a) && a.limit !== null ? 'No statement yet' : 'Waiting for its first statement';
  return `${a.basis === 'estimated' ? 'Estimated' : 'Statement'}, ${shortDay(a.as_of)}`;
}
/** A date already gone means the next statement has not arrived, so it is not presented as a debt to pay. */
export const dueText = (a, today) =>
  a.type !== 'card' || !a.due || a.billed === 0
    ? ''
    : `${a.due < today ? 'Was due' : 'Due'} ${shortDay(a.due)}`;
export const ending = (a) => (a.last4 ? `••••\u00a0${a.last4}` : 'Number not shown by the bank');

function why(a) {
  if (a.basis === 'none')
    return 'Emails mention this one, but no statement has been read. Its balance is left out of your totals.';
  if (a.basis === 'statement')
    return `As printed on the statement that closed on ${shortDay(a.as_of, true)}. No later movement has been emailed.`;
  return isCard(a)
    ? 'The last statement, less later purchases and plus payments. Purchases your bank does not email are missing.'
    : 'The last statement’s closing balance, plus and minus later movements. Movements your bank does not email are missing.';
}

export function tile(a, open, flagged, today) {
  const el = h(
    'button',
    { type: 'button', class: 'tile', 'data-account': a.key, onclick: () => open(a, el) },
    art(a),
    h(
      'span',
      { class: 'about' },
      h('strong', {}, accountName(a)),
      h('span', { class: 'quiet' }, a.product ? `${bankName(a.bank)} · ${ending(a)}` : ending(a)),
      h('span', { class: `figure ${a.basis === 'none' ? 'unknown' : ''}` }, headline(a)),
      h('span', { class: 'quiet' }, [basis(a), dueText(a, today)].filter(Boolean).join(' · ')),
      flagged && h('span', { class: 'flag' }, 'To review'),
    ),
  );
  return el;
}

const figure = (label, value) => value && h('div', {}, h('dt', {}, label), h('dd', {}, value));
const pesos = (n) => (n === null || n === undefined ? '' : money(n));

function movementRow(m) {
  const amount = m.currency === 'USD' ? dollars(m.amount) : money(m.amount);
  const part =
    m.total && m.source === 'statement' && m.total !== Math.abs(m.amount) && m.currency === 'CLP'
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
        `${shortDay(m.day)} · ${m.own ? 'Between your accounts' : kindName(m.kind)}${part} · ${m.source === 'statement' ? 'Statement' : 'Email'}`,
      ),
    ),
    h('b', { class: m.amount > 0 ? 'in' : '' }, `${m.amount > 0 ? '+' : ''}${amount}`),
  );
}

export function detail(a, { ledger, statements, close, download, today, separate, more = 40 }) {
  const movements = ledger.movements.filter((m) => m.account === a.key).reverse();
  const flagged = ledger.review.some((r) => r.why === 'sum' && r.account === a.key);
  const joined = Object.entries(ledger.links)
    .filter(([old, now]) => !old.startsWith('move:') && now === a.key)
    .map(([old]) => old);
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
        h('p', {}, `${bankName(a.bank)} · ${typeName(a.type)} · ${ending(a)}`),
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
      figure('Still to pay this month', a.billed ? pesos(a.billed) : ''),
      figure(a.due < today ? 'Was due' : 'Due', a.due && a.billed !== 0 ? shortDay(a.due, true) : ''),
    ),
    flagged &&
      h(
        'p',
        { class: 'flag wide' },
        'This statement’s figures do not add up as read. Check them against the PDF.',
      ),
    h(
      'p',
      { class: 'why' },
      why(a),
      a.checked === null && a.basis !== 'none'
        ? ' The statement does not print enough to check its movements against its total.'
        : '',
    ),
    joined.length > 0 &&
      h(
        'ul',
        { class: 'papers' },
        joined.map((old) =>
          h(
            'li',
            {},
            h('span', {}, `Includes your earlier card •••• ${old.split(':')[2]}`),
            h('button', { type: 'button', onclick: () => separate(old) }, 'Separate'),
          ),
        ),
      ),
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
  );
}

/** Things only you can answer. Each is asked once. */
export function questions({ ledger, manual, answer, answerManual }) {
  const by = new Map(ledger.accounts.map((a) => [a.key, a]));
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
  const cards = ledger.questions
    .filter((q) => by.has(q.old) && by.has(q.new))
    .map((q) => {
      const [old, fresh] = [by.get(q.old), by.get(q.new)];
      return ask(
        `Did your ${bankName(fresh.bank)} card •••• ${fresh.last4} replace •••• ${old.last4}?`,
        'Yes, same card',
        'No, two cards',
        () => answer(q.old, q.new),
        () => answer(q.old, 'different'),
      );
    });
  const unplaced = ledger.review.filter((r) => r.why === 'which');
  const which = unplaced.slice(0, 3).map((m) => {
    const amount = m.currency === 'USD' ? dollars(Math.abs(m.amount)) : money(Math.abs(m.amount));
    const what = `${kindName(m.kind).toLowerCase()} of ${amount}${m.shop ? ` at ${m.shop}` : ''}, ${shortDay(m.day)}`;
    return h(
      'div',
      { class: 'ask' },
      h(
        'p',
        {},
        `${bankName(m.bank)} did not say which one this was: ${what}. It is not in any balance yet.`,
      ),
      h(
        'div',
        {},
        m.options
          .filter((k) => by.has(k))
          .map((k) =>
            h(
              'button',
              { type: 'button', onclick: () => answer(`move:${m.key}`, k) },
              `${accountName(by.get(k))} ${ending(by.get(k))}`,
            ),
          ),
      ),
    );
  });
  if (unplaced.length > 3)
    which.push(h('p', { class: 'quiet' }, `And ${unplaced.length - 3} more like these.`));
  const own = manual.flatMap(({ account, index }) => {
    if (account.same || account.archived || account.remote) return [];
    const twin = ledger.accounts.find(
      (a) =>
        (account.kind === 'card') === isCard(a) &&
        account.name.toLowerCase().includes(bankName(a.bank).toLowerCase().replace('banco ', '')),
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
  return [...cards, ...which, ...own];
}

export function accountsPage({
  ledger,
  manual,
  statements,
  open,
  update,
  busy,
  answer,
  answerManual,
  updatedAt,
  storageProblem,
  today,
}) {
  const found = ledger?.accounts ?? [];
  const review = ledger ? ledger.review.filter((r) => r.why === 'sum').length : 0;
  const asks = ledger ? questions({ ledger, manual, answer, answerManual }) : [];
  const flagged = new Set(ledger?.review.filter((r) => r.why === 'sum').map((r) => r.account));
  const waiting = ledger?.waiting?.length ?? 0;
  const things = asks.length + review + waiting;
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
        list.map((a) => tile(a, open, flagged.has(a.key), today)),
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
      h(
        'div',
        {},
        h('h1', {}, 'Accounts'),
        updatedAt &&
          h(
            'p',
            { class: 'quiet' },
            `Updated ${updatedAt}${things ? ` · ${things} ${things === 1 ? 'thing' : 'things'} to review` : ''}`,
          ),
      ),
      found.length > 0 && button,
    ),
    storageProblem && h('p', { class: 'flag wide', role: 'alert' }, storageProblem),
    asks,
    waiting > 0 &&
      h(
        'div',
        { class: 'ask' },
        h(
          'p',
          {},
          `${waiting} ${waiting === 1 ? 'statement is' : 'statements are'} still locked. Update again to enter ${waiting === 1 ? 'its password' : 'their passwords'}.`,
        ),
      ),
    found.length === 0 &&
      h(
        'section',
        { class: 'empty' },
        h(
          'div',
          { class: 'fan', 'aria-hidden': 'true' },
          ['bice', 'santander', 'chile'].map((bank) => art({ bank, type: 'card', product: '', last4: '' })),
        ),
        h('h2', {}, ledger ? 'No accounts found yet' : 'See what you really have, in one place'),
        h(
          'p',
          {},
          ledger
            ? 'No supported bank emails or statements turned up. Try again when one arrives, or add an account by hand below.'
            : 'Saldo reads the statements and notices your banks already email you, on this device, and works out each balance.',
        ),
        button,
        h('p', { class: 'quiet' }, 'Read-only access to Gmail. Nothing leaves this browser unencrypted.'),
      ),
    group('Cards', found.filter(isCard).sort(order)),
    group('Accounts', found.filter((a) => !isCard(a)).sort(order)),
    statements,
  );
}
export { logo };
