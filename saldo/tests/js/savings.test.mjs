import assert from 'node:assert/strict';
import test from 'node:test';
import { savingsBy } from '../../app/savings.js';

const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
const move = (account, iso, kind, amount, over = {}) => ({
  key: `${account}${iso}${amount}${over.shop ?? ''}`,
  keys: [`${account}${iso}${amount}`],
  account,
  day: day(iso),
  kind,
  amount,
  currency: 'CLP',
  shop: '',
  total: Math.abs(amount),
  ref: 's',
  ...over,
});
const [BANK, CARD, FUND, FINTUAL] = [
  'bice:checking:',
  'bice:card:1',
  'bice:investment:',
  'fintual:investment:',
];
const account = (key, over = {}) => {
  const [bank, type, last4] = key.split(':');
  return { key, bank, type, last4, product: '', gain: null, since: null, ...over };
};
/** A month of BICE Inversiones, which keeps its own name in its statements. */
const fund = (month, last, opening, added, closing) => ({
  bank: 'bice-inversiones',
  type: 'investment',
  last4: '',
  start: day(`${month}-01`),
  end: day(`${month}-${last}`),
  opening,
  added,
  closing,
  rows: [],
});
const fintual = { bank: 'fintual', type: 'investment', last4: '', opening: null, added: null };
const book = (movements, statements, accounts) => ({ movements, accounts, moved: {}, facts: { statements } });

test('what you added to your savings in a month: invested, left in your accounts, less what your cards grew', () => {
  const of = savingsBy({
    ledger: book(
      [
        move(BANK, '2026-11-01', 'credit', 2000000),
        move(BANK, '2026-11-05', 'payment', -700000),
        move(CARD, '2026-11-05', 'payment', 700000),
        move(BANK, '2026-11-10', 'invest', -300000, { shop: 'Toma de Fondos Mutuos' }),
        move(CARD, '2026-11-12', 'purchase', -900000),
        move(CARD, '2026-10-12', 'purchase', -700000),
      ],
      [fund('2026-11', 30, 1000000, 300000, 1310000)],
      [account(BANK), account(CARD), account(FUND)],
    ),
  });
  const nov = of('2026-11');
  // Of 2.000.000 that came in, 900.000 were spent. The rest was added, wherever it is now.
  assert.deepEqual([nov.added, nov.cash, nov.cards, nov.net], [300000, 1000000, -200000, 1100000]);
  assert.equal(nov.earned, 10000);
  assert.deepEqual([of('2026-10').cards, of('2026-10').net], [-700000, -700000]);
});

test('money between your own accounts adds nothing, and a purchase in instalments is owed whole', () => {
  const other = 'santander:checking:2';
  const of = savingsBy({
    ledger: book(
      [
        move(BANK, '2026-11-03', 'transfer', -50000, { own: true }),
        move(other, '2026-11-03', 'transfer', 50000, { own: true }),
        move(CARD, '2026-11-04', 'purchase', -10000, { total: 30000, ref: 'nov' }),
        move(CARD, '2026-11-04', 'purchase', -10000, { total: 30000, ref: 'dec', key: 'again' }),
      ],
      [],
      [account(BANK), account(other), account(CARD)],
    ),
  });
  assert.deepEqual([of('2026-11').cash, of('2026-11').cards, of('2026-12').cards], [0, -30000, 0]);
});

test('Fintual: each deposit in its month, and what it earned between two certificates', () => {
  const flows = (...list) =>
    list.map(([iso, amount]) => ({ day: day(iso), amount, kind: 'invest', shop: '' }));
  const value = (iso, closing) => ({ ...fintual, start: day(iso), end: day(iso), closing, rows: [] });
  const list = (iso, rows) => ({ ...fintual, start: rows[0].day, end: day(iso), closing: null, rows });
  const rows = flows(
    ['2026-03-10', 500000],
    ['2026-11-15', 100000],
    ['2026-12-20', -40000],
    ['2027-01-10', 60000],
  );
  const one = savingsBy({
    ledger: book(
      [],
      [value('2026-12-30', 600000), list('2026-12-31', rows.slice(0, 3))],
      [account(FINTUAL, { gain: 40000, since: day('2026-03-10') })],
    ),
  });
  assert.deepEqual([one('2026-11').added, one('2026-12').added], [100000, -40000]);
  // One certificate says what was earned since the beginning, not in which month.
  assert.equal(one('2026-12').investments[0].earned, null);
  const two = savingsBy({
    ledger: book(
      [],
      [
        value('2026-12-30', 600000),
        value('2027-01-30', 672000),
        list('2026-12-31', rows.slice(0, 3)),
        list('2027-01-31', rows),
      ],
      [account(FINTUAL)],
    ),
  });
  // 672.000 is 72.000 more, and 60.000 of them were put in.
  assert.deepEqual([two('2027-01').added, two('2027-01').earned], [60000, 12000]);
});

test('a month whose investment statement is not here is told by the bank, and says so', () => {
  const sent = [
    move(BANK, '2026-12-10', 'invest', -300000, { shop: 'Toma de Fondos Mutuos' }),
    move(BANK, '2026-12-11', 'invest', -20000, { shop: 'Fintual' }),
  ];
  const of = savingsBy({
    ledger: book(sent, [fund('2026-11', 30, 0, 5, 5)], [account(BANK), account(FUND), account(FINTUAL)]),
  });
  const dec = of('2026-12');
  assert.deepEqual(
    dec.investments.map((i) => [i.key, i.added, i.earned, i.fromBank]),
    [
      [FUND, 300000, null, true],
      [FINTUAL, 20000, null, true],
    ],
  );
  assert.equal(dec.net, 0);
});

test('interest a bank pays on your balance is earned too', () => {
  const of = savingsBy({
    ledger: book(
      [move(BANK, '2026-11-30', 'interest', 312), move(BANK, '2026-11-30', 'interest', -90)],
      [],
      [account(BANK)],
    ),
  });
  assert.deepEqual([of('2026-11').interest, of('2026-11').earned], [312, 312]);
});

test('a pension is not part of what you save: it is paid before your salary arrives', () => {
  const pension = { ...fund('2026-11', 30, null, 120000, 1300000), bank: 'afp-uno', type: 'pension' };
  const of = savingsBy({
    ledger: book(
      [move(BANK, '2026-11-01', 'credit', 1000)],
      [pension],
      [account(BANK), account('afp-uno:pension:')],
    ),
  });
  const nov = of('2026-11');
  assert.deepEqual([nov.net, nov.added, nov.earned, nov.accounts.length], [1000, 0, 0, 1]);
});
