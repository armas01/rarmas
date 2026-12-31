import assert from 'node:assert/strict';
import test from 'node:test';
import { categoryOf } from '../../app/categories.js';
import { coverage, payCandidates, report } from '../../app/report.js';

const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
const TODAY = day('2026-12-28');
let n = 0;
const m = (iso, kind, amount, over) => ({
  key: `k${++n}`,
  keys: [`k${n}`],
  account: 'a:checking:1',
  bank: 'a',
  day: day(iso),
  kind,
  amount,
  currency: 'CLP',
  shop: '',
  source: 'statement',
  total: Math.abs(amount),
  own: false,
  other: '',
  spending: false,
  ref: 's1',
  ...over,
});
const card = { account: 'c:card:9', bank: 'c' };
const make = (movements, money = {}, over = {}) =>
  report({
    ledger: { movements, accounts: [], facts: { statements: [], payslips: {} }, ...over },
    money,
    today: TODAY,
  });

/** The example of one month in Rodo's guide. */
function example() {
  const fuel = m('2026-11-08', 'purchase', -80000, { ...card, shop: 'COPEC' });
  const movements = [
    m('2026-11-01', 'credit', 2000000, { shop: 'EMPRESA SA' }),
    m('2026-11-05', 'purchase', -40000, { ...card, shop: 'RESTAURANT UNO' }),
    fuel,
    m('2026-11-09', 'purchase', -30000, { ...card, shop: 'TIENDA' }),
    m('2026-11-10', 'purchase', -300000, { ...card, shop: 'GIMNASIO' }),
    m('2026-11-20', 'payment', -450000),
    m('2026-11-20', 'payment', 450000, card),
    m('2026-11-21', 'credit', 80000, { shop: 'Luis' }),
    m('2026-11-22', 'transfer', -500000, { own: true }),
    m('2026-11-22', 'transfer', 500000, { own: true, account: 'b:checking:2' }),
    m('2026-11-23', 'invest', -500000, { account: 'b:checking:2', other: 'fintual' }),
    m('2026-11-24', 'transfer', -20000, { shop: 'Pedro' }),
    m('2026-11-25', 'fee', -4000),
  ];
  return { movements, money: { payers: ['empresa sa'], paidBack: { [fuel.key]: 80000 } } };
}

test('the worked example of the guide', () => {
  const { movements, money } = example();
  const { months } = make(movements, money);
  const [nov] = months.filter((x) => x.month === '2026-11');
  assert.deepEqual(
    [nov.pay, nov.gross, nov.ownCard, nov.spend, nov.saved, nov.invested],
    [2000000, 450000, 370000, 394000, 1606000, 500000],
  );
  assert.equal((nov.rate * 100).toFixed(1), '80.3');
});

test('a refund next month lowers that month and not the first', () => {
  const { movements, money } = example();
  const { months } = make(
    [...movements, m('2026-12-03', 'refund', 10000, { ...card, shop: 'TIENDA' })],
    money,
  );
  assert.deepEqual(
    months.map((x) => [x.month, x.ownCard]),
    [
      ['2026-12', -10000],
      ['2026-11', 370000],
    ],
  );
});

test('every table adds up to its total', () => {
  const many = Array.from({ length: 60 }, (_, i) =>
    m(`2026-${i % 2 ? '11' : '10'}-1${i % 9}`, 'purchase', -(i + 1) * 1000, {
      ...card,
      shop: i % 3 ? 'JUMBO' : 'X',
    }),
  );
  const r = make([...many, m('2026-11-12', 'refund', 5000, card)], {
    paidBack: { [many[59].key]: 60000, [many[58].key]: 9000 },
  });
  const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
  assert.equal(r.top.length, 25);
  assert.equal(sum(r.top, (x) => x.own) + r.rest.own, r.total.ownCard + r.total.refunds);
  assert.equal(
    sum(r.rest.categories, (x) => x.own),
    r.rest.own,
  );
  assert.equal(
    sum(r.categories, (x) => x.own),
    r.total.ownCard,
  );
  assert.equal(
    sum(r.categories, (x) => x.bought),
    r.total.gross,
  );
  assert.equal(
    sum(r.categories, (x) => x.paidBack),
    r.total.paidBack,
  );
  for (const key of [
    'pay',
    'gross',
    'refunds',
    'paidBack',
    'ownCard',
    'sent',
    'fees',
    'spend',
    'saved',
    'invested',
  ])
    assert.equal(
      sum(r.months, (x) => x[key]),
      r.total[key],
      key,
    );
  for (const x of r.months) assert.equal(sum(x.top, (y) => y.own) + x.others, x.ownCard + x.refunds, x.month);
  assert.ok(!r.top.some((x) => x.key === many[59].key), 'fully paid back is not in the ranking');
});

test('a relative’s transfer or a reimbursement is never pay', () => {
  const r = make([m('2026-11-01', 'credit', 900000, { shop: 'Mamá' })], { payers: ['empresa sa'] });
  assert.equal(r.total.pay, 0);
  assert.equal(r.total.rate, null);
});

test('a purchase in instalments counts once, whole, on its date', () => {
  const part = (iso) =>
    m('2026-10-05', 'purchase', -40000, {
      ...card,
      shop: 'MUEBLES',
      total: 120000,
      ref: iso,
      key: `p${iso}`,
      keys: [`p${iso}`],
    });
  const r = make([part('10'), part('11'), part('12')]);
  assert.deepEqual(
    r.months.map((x) => [x.month, x.gross]),
    [['2026-10', 120000]],
  );
});

test('two equal purchases on one day are two', () => {
  assert.equal(
    make([m('2026-11-05', 'purchase', -1000, card), m('2026-11-05', 'purchase', -1000, card)]).total.gross,
    2000,
  );
});

test('what you say is not spending stays out', () => {
  const a = m('2026-11-05', 'transfer', -70000, { shop: 'Ana' });
  assert.equal(make([a]).total.sent, 70000);
  const out = make([a], { notSpending: { [a.key]: true } });
  assert.deepEqual([out.total.spend, out.dismissed.map((x) => x.key)], [0, [a.key]]);
  // Said about the receipt, still true once it became a statement line.
  assert.equal(
    make([{ ...a, key: 'row', keys: ['row', a.key] }], { notSpending: { [a.key]: true } }).total.spend,
    0,
  );
});

test('a statement that does not add up is left out until accepted', () => {
  const facts = {
    statements: [{ ref: 's1', bank: 'c', type: 'card', last4: '9', end: TODAY, adds_up: false, rows: [] }],
    payslips: {},
  };
  const rows = [
    m('2026-11-05', 'purchase', -1000, card),
    m('2026-11-06', 'purchase', -500, { ...card, ref: '', source: 'mail' }),
  ];
  const r = make(rows, {}, { facts });
  assert.deepEqual([r.total.gross, r.leftOut.map((s) => s.ref)], [500, ['s1']]);
  const ok = make(rows, { accepted: { s1: true } }, { facts });
  assert.deepEqual([ok.total.gross, ok.leftOut], [1500, []]);
});

test('a dollar page that does not add up takes out only its dollars', () => {
  const facts = {
    statements: [
      {
        ref: 's1',
        bank: 'c',
        type: 'card',
        last4: '9',
        end: TODAY,
        adds_up: true,
        abroad: false,
        fx: 10000,
        rows: [],
      },
    ],
    payslips: {},
  };
  const r = make(
    [
      m('2026-11-05', 'purchase', -1000, card),
      m('2026-11-06', 'purchase', -500, { ...card, currency: 'USD' }),
    ],
    {},
    { facts },
  );
  assert.deepEqual([r.total.gross, r.leftOut.length, r.approximate], [1000, 1, false]);
});

test('a payslip finds the deposit, adds ESPP and takes out wellbeing', () => {
  const payslips = {
    p1: { month: '2026-11', net: 2400000, espp: 300000, wellbeing: 250000, employer: 'EMPRESA SA' },
  };
  const r = make(
    [m('2026-11-27', 'credit', 2400000, { shop: 'ABONO 123' })],
    {},
    { facts: { statements: [], payslips } },
  );
  const [nov] = r.months;
  assert.deepEqual(
    [nov.pay, nov.espp, nov.wellbeing, nov.invested, nov.saved],
    [2450000, 300000, 250000, 300000, 2450000],
  );
});

test('dollars are converted with the nearest known rate and marked', () => {
  const facts = {
    statements: [
      { ref: 'f', bank: 'bice', type: 'investment', end: day('2026-10-31'), fx: 9000, rows: [] },
      { ref: 'g', bank: 'bice', type: 'investment', end: day('2026-11-30'), fx: 10000, rows: [] },
    ],
    payslips: {},
  };
  const buy = m('2026-11-20', 'purchase', -1250, { ...card, currency: 'USD', total: 1250, shop: 'SHOP' });
  const r = make([buy], {}, { facts });
  assert.deepEqual([r.total.gross, r.approximate, r.top[0].dollars], [12500, true, 1250]);
  const none = make([buy]);
  assert.deepEqual([none.total.gross, none.unconverted], [0, 1250]);
});

test('who could be the payer, the likeliest first', () => {
  const r = payCandidates([
    m('2026-10-28', 'credit', 2000000, { shop: 'REMUNERACION EMPRESA SA' }),
    m('2026-11-27', 'credit', 2100000, { shop: 'Remuneración Empresa SA' }),
    m('2026-11-02', 'credit', 5000000, { shop: 'Papá' }),
    m('2026-11-02', 'transfer', 700, { own: true }),
    m('2026-11-03', 'purchase', -5),
  ]);
  assert.deepEqual(
    r.map((x) => [x.name, x.times]),
    [
      ['Remuneración Empresa SA', 2],
      ['Papá', 1],
    ],
  );
});

test('coverage tells found, empty, missing and not issued yet apart', () => {
  const s = (iso, rows, over) => ({
    ref: iso,
    bank: 'a',
    type: 'checking',
    last4: '1',
    end: day(iso),
    start: day(iso) - 29,
    rows,
    ...over,
  });
  const facts = {
    statements: [s('2026-08-31', [1]), s('2026-10-31', []), s('2026-11-30', [1], { adds_up: false })],
    payslips: {},
  };
  const accounts = [
    { key: 'a:checking:1', bank: 'a', type: 'checking', last4: '1', product: '' },
    { key: 'z:card:7', bank: 'z', type: 'card', last4: '7', product: '' },
  ];
  const c = coverage({
    ledger: { facts, accounts, movements: [], moved: {} },
    today: TODAY,
    from: day('2026-08-01'),
  });
  assert.deepEqual(c.months, ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(c.rows[0].cells, ['found', 'missing', 'empty', 'wrong', 'later']);
  assert.deepEqual(c.rows[1].cells, ['none', 'none', 'none', 'none', 'none']);
  assert.equal(c.missing, 1);
});

test('a category needs evidence', () => {
  for (const [shop, category] of [
    ['JUMBO COSTANERA', 'Groceries'],
    ['COPEC *COPEC VITACURA', 'Fuel'],
    ['NETFLIX.COM', 'Subscriptions'],
    ['FARMACIAS AHUMADA', 'Pharmacy and personal'],
    ['UBER *TRIP', 'Transport and parking'],
    ['PEDIDOSYA RESTAURANT', 'Eating out and delivery'],
    ['INFINITY GROUP', 'Unclear'],
    ['BOLETERIA WEB 12', 'Unclear'],
  ])
    assert.equal(categoryOf({ shop, kind: 'purchase' }), category, shop);
  assert.equal(categoryOf({ shop: 'Mantención', kind: 'fee' }), 'Fees');
  assert.equal(
    categoryOf({ shop: 'JUMBO', kind: 'purchase', keys: ['k'] }, { category: { k: 'Gifts' } }),
    'Gifts',
  );
  assert.equal(
    categoryOf(
      { shop: 'INFINITY GROUP 77', kind: 'purchase', keys: ['k'] },
      { shops: { 'infinity group': 'Gym and supplements' } },
    ),
    'Gym and supplements',
  );
});
