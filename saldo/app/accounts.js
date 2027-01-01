// The Accounts page: what you have and owe, what is due, and each account with its picture.
import { art, logo } from './art.js';
import { bankName } from './banks.js';
import { dollars, h, money, shortDay } from './dom.js';
import { INSTITUTIONS, USABLE } from './institutions.js';
import { accountName, isValued } from './ledger.js';
import { color, lane, spark } from './measure.js';

export const isCard = (a) => a.type === 'card' || a.type === 'line';
export const ending = (a) =>
  isValued(a) ? '' : a.last4 ? `••••\u00a0${a.last4}` : 'Number not shown by the bank';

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
/** The figure of an account, and what it is. Never $0 for something unknown. */
export function bankTotal(a, today) {
  if (isCard(a)) {
    if (a.billed === null) return ['Not known', 'no bill read yet'];
    if (!a.due || a.billed <= 0) return [money(Math.max(0, a.billed)), `billed on ${shortDay(a.as_of)}`];
    return [money(a.billed), `${a.due < today ? 'was due' : 'to pay by'} ${shortDay(a.due)}`];
  }
  if (a.balance === null) return [isValued(a) ? 'No value yet' : 'No balance yet', ''];
  const words = a.currency === 'USD' ? dollars : money;
  return [words(a.balance), `${isValued(a) ? 'worth' : 'balance'} on ${shortDay(a.as_of)}`];
}

function tile(a, { open, today, statements }) {
  const [total, about] = bankTotal(a, today);
  const values = statements(a)
    .filter((s) => s.closing !== null)
    .sort((x, y) => x.end - y.end)
    .map((s) => s.closing);
  const used = a.limit > 0 && a.used !== null ? Math.min(100, Math.max(0, (a.used / a.limit) * 100)) : null;
  const middle =
    used !== null && isCard(a)
      ? [
          h('span', { class: 'meter' }, h('span', { style: `width:${used}%` })),
          h(
            'span',
            { class: 'quiet' },
            `${Math.round(used)}% used, ${money(a.available)} left of ${money(a.limit)}`,
          ),
        ]
      : isCard(a)
        ? h('span', { class: 'quiet' }, 'Limit not known')
        : spark(values, a.type === 'pension' ? 'muted' : isValued(a) ? 'inv' : 'in');
  return h(
    'button',
    { type: 'button', class: 'tile', 'data-account': a.key, onclick: (e) => open(a, e.currentTarget) },
    art(a),
    h(
      'span',
      { class: 'about' },
      h('strong', {}, accountName(a)),
      h(
        'span',
        { class: 'quiet' },
        [!isValued(a) && a.product && bankName(a.bank), isValued(a) ? invested(a) : ending(a)]
          .filter(Boolean)
          .join(' · '),
      ),
    ),
    h('span', { class: 'mid' }, middle),
    h('span', { class: 'figure' }, h('b', {}, total), h('span', { class: 'quiet' }, about)),
  );
}

const SOON = 30;
/** Bills still to be paid, each day once. */
function comingUp(cards, today) {
  const due = cards.filter((a) => a.due >= today && a.due <= today + SOON && a.billed > 0);
  if (!due.length) return null;
  const days = new Map();
  for (const a of due) days.set(a.due, [...(days.get(a.due) ?? []), a]);
  return h(
    'section',
    { class: 'coming' },
    h('h2', {}, 'Coming up'),
    h(
      'ol',
      {},
      h('li', {}, h('span', {}, `Today, ${shortDay(today)}`)),
      [...days]
        .sort(([a], [b]) => a - b)
        .map(([day, list]) =>
          h(
            'li',
            { class: 'bill' },
            h('b', {}, `${shortDay(day)}, ${money(list.reduce((n, a) => n + a.billed, 0))}`),
            list.map((a) =>
              h('span', {}, `${accountName(a)}${a.last4 ? ` ${a.last4}` : ''}, ${money(a.billed)}`),
            ),
          ),
        ),
    ),
  );
}

/** What you have, and under it, at the same scale, what you owe. */
function sits(found, open) {
  const have = found.filter(
    (a) => a.type !== 'pension' && !isCard(a) && a.balance > 0 && a.currency !== 'USD',
  );
  const total = have.reduce((n, a) => n + a.balance, 0);
  const owed = found.filter((a) => isCard(a) && a.used > 0).reduce((n, a) => n + a.used, 0);
  const unknown = found.filter(
    (a) => a.type !== 'pension' && (isCard(a) ? a.used === null : a.balance === null),
  ).length;
  const dollarsToo = found.some((a) => a.currency === 'USD' && a.balance);
  if (!total) return null;
  const scale = Math.max(total, owed);
  let inv = 0;
  let cash = 0;
  return [
    h('h1', { class: 'say' }, `You have ${money(total)}.`, owed > 0 && ` You owe ${money(owed)} on cards.`),
    h(
      'div',
      { class: 'sits' },
      lane(
        [...have]
          .sort((a, b) => isValued(a) - isValued(b) || b.balance - a.balance)
          .map((a) => ({
            name: accountName(a),
            value: a.balance,
            key: a.key,
            color: color(isValued(a) ? 'inv' : 'in'),
            cls: `k${Math.min(3, isValued(a) ? inv++ : cash++)}`,
            open: (el) => open(a, el),
          })),
        scale,
      ),
      owed > 0 &&
        lane(
          [
            {
              name: 'Owed on cards',
              value: owed,
              key: 'owed',
              color: color('spend'),
              cls: 'k0',
              cue: 'spend',
              room: 16,
            },
          ],
          scale,
        ),
    ),
    h(
      'p',
      { class: 'peek' },
      [
        'As printed on your last statements',
        unknown && `${unknown} ${unknown === 1 ? 'account has' : 'accounts have'} no value yet`,
        dollarsToo && 'Your dollars are not added',
      ]
        .filter(Boolean)
        .join('. '),
      '.',
    ),
  ];
}

export function accountsPage({
  ledger,
  statements,
  papersOf,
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
  const group = (title, list, about) =>
    list.length > 0 &&
    h(
      'section',
      { class: 'group' },
      h('h2', {}, title),
      about && h('p', { class: 'quiet' }, about),
      list.map((a) => tile(a, { open, today, statements: papersOf })),
    );
  const worth = (a, b) => (b.balance ?? 0) - (a.balance ?? 0);
  const full = (a) => (a.limit > 0 && a.used !== null ? a.used / a.limit : -1);
  const cards = found.filter(isCard).sort((a, b) => full(b) - full(a));
  return h(
    'div',
    { class: 'accounts' },
    h(
      'div',
      { class: 'bar' },
      h('p', { class: 'quiet' }, updatedAt ? `Updated ${updatedAt}` : 'Not updated yet'),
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
          'h1',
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
          outdated
            ? 'Update once. It reads again the PDFs saved on this device, and asks Gmail only for what is missing.'
            : ledger
              ? 'No statements turned up in your email or Drive. Add a PDF, or try again when one arrives.'
              : 'Saldo finds the statements you already get by email and reads them on this device.',
        ),
        button,
        h('p', { class: 'quiet' }, 'Only statements count. Each one is filed in your Drive as it arrived.'),
      ),
    sits(found, open) ?? (found.length > 0 && h('h1', { class: 'say' }, 'Accounts')),
    comingUp(cards, today),
    group('Cards, the fullest first', cards),
    group('Accounts', found.filter((a) => !isCard(a) && !isValued(a)).sort(worth)),
    group('Investments', found.filter((a) => a.type === 'investment').sort(worth)),
    group(
      'Pension',
      found.filter((a) => a.type === 'pension').sort(worth),
      'Apart from what you have and from what you save.',
    ),
    coverage,
    supported(uses, setUse, !!busy),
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
