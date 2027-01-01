import assert from 'node:assert/strict';
import test from 'node:test';
import { said } from './said.mjs';
import { categoryOf } from '../../app/categories.js';
import { coverage, payCandidates, report } from '../../app/report.js';

const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
const TODAY = day('2026-12-28');
let n = 0;
const m = (iso, kind, amount, over) => ({
  category: said(over?.shop),
  key: `k${++n}`,
  keys: [`k${n}`],
  account: 'a:checking:1',
  bank: 'a',
  day: day(iso),
  kind,
  amount,
  currency: 'CLP',
  shop: '',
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
    m('2026-11-20', 'payment', -450000, { own: true }),
    m('2026-11-20', 'payment', 450000, { ...card, own: true }),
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
    statements: [s('2026-08-31', [1]), s('2026-10-31', []), s('2026-11-30', [1])],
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
  assert.deepEqual(c.rows[0].cells, ['found', 'missing', 'empty', 'found', 'later']);
  assert.deepEqual(c.rows[1].cells, ['none', 'none', 'none', 'none', 'none']);
  assert.equal(c.missing, 1);
});

test('a statement Saldo misread is not called missing, and both pages name the same months', () => {
  const at = (start, end, more) => ({
    bank: 'x',
    type: 'card',
    last4: '1',
    start: day(start),
    end: day(end),
    rows: [1],
    ...more,
  });
  const cover = (misread) =>
    coverage({
      ledger: {
        facts: {
          statements: [
            at('2026-07-24', '2026-08-25'),
            at('2026-08-26', '2026-09-24'),
            at('2026-11-25', '2026-12-22'),
          ],
          misread,
        },
        accounts: [{ key: 'x:card:1', bank: 'x', type: 'card', last4: '1', product: 'Visa' }],
        movements: [],
        moved: {},
      },
      today: day('2027-01-01'),
      from: day('2026-08-01'),
    });
  // Really missing: September's own statement is here, so only the two that are not are asked for.
  const lost = cover({});
  assert.deepEqual(lost.rows[0].cells, ['found', 'found', 'missing', 'missing', 'found', 'later']);
  assert.deepEqual([lost.gaps.map((g) => g.months), lost.missing], [[['2026-10', '2026-11']], 2]);
  // Found and misread: nothing to ask for, and the month stays open saying why.
  const found = cover({
    a: at('2026-09-25', '2026-10-26'),
    b: at('2026-10-27', '2026-11-24'),
  });
  assert.deepEqual(found.rows[0].cells, ['found', 'found', 'misread', 'misread', 'found', 'later']);
  assert.deepEqual([found.gaps, found.missing, found.misread], [[], 0, 2]);
  assert.deepEqual(
    found.needs['2026-10'].map((n) => n.why),
    ['misread'],
  );
  assert.ok(!found.closed.has('2026-10'));
});

test('a statement nobody emails is asked for as soon as the next one should exist', () => {
  const byHand = `${'a'.repeat(24)}:0`;
  const cover = (today, ref, more = []) =>
    coverage({
      ledger: {
        facts: {
          statements: [
            {
              bank: 'x',
              type: 'card',
              last4: '1',
              start: day('2026-11-21'),
              end: day('2026-12-20'),
              rows: [1],
              ref,
            },
            ...more,
          ],
        },
        accounts: [{ key: 'x:card:1', bank: 'x', type: 'card', last4: '1', product: 'Visa' }],
        movements: [],
        moved: {},
      },
      today: day(today),
      from: day('2026-08-01'),
    });
  assert.deepEqual(cover('2027-01-15', byHand).bring, []);
  const [asked] = cover('2027-01-25', byHand).bring;
  assert.deepEqual([asked.name, asked.bank, asked.since], ['Visa', 'x', day('2026-12-20')]);
  // One that comes by email is waited for.
  assert.deepEqual(cover('2027-01-25', '1a2600ab8a14cafc:0').bring, []);
  // Forgotten for three months it is still in use, and its months are missing, not closed.
  const late = cover('2027-03-25', byHand);
  assert.deepEqual(
    [late.gaps[0].months, late.gaps[0].byHand, late.bring],
    [['2027-01', '2027-02'], true, []],
  );
  assert.deepEqual(cover('2027-03-25', '1a2600ab8a14cafc:0').gaps, []);
});

test('interest the bank pays you is neither a fee nor pay', () => {
  const r = make([m('2026-11-02', 'interest', 500), m('2026-11-03', 'interest', -300)]);
  assert.deepEqual([r.total.fees, r.total.pay, r.total.spend, r.received], [300, 0, 300, []]);
});

const buy = (iso, amount, shop) => m(iso, 'purchase', -amount, { ...card, shop });

test('what was paid back, by whom and in which month', () => {
  const a = buy('2026-11-05', 90000, 'RESTAURANT'),
    b = buy('2026-10-05', 50000, 'HOTEL SUR'),
    c = buy('2026-10-06', 7000, 'X');
  const r = make([a, b, c], {
    paidBack: { [a.key]: 60000, [b.key]: 50000 },
    backBy: { [a.key]: 'Friends', [b.key]: 'Work' },
    mine: { [c.key]: true },
  });
  assert.deepEqual(r.back.people, [
    { name: 'Friends', amount: 60000, times: 1 },
    { name: 'Work', amount: 50000, times: 1 },
  ]);
  assert.deepEqual(
    r.back.rows.map((x) => [x.key, x.paidBack, x.why]),
    [
      [a.key, 60000, 'you'],
      [b.key, 50000, 'you'],
    ],
  );
  assert.deepEqual(
    r.months.map((x) => [x.month, x.gross, x.paidBack]),
    [
      ['2026-11', 90000, 60000],
      ['2026-10', 57000, 50000],
    ],
  );
  assert.equal(
    r.back.rows.reduce((n, x) => n + x.paidBack, 0),
    r.total.paidBack,
  );
  assert.deepEqual(r.open, []);
});

test('a rule covers every purchase it names, also one never shown, and your word wins over it', () => {
  const fuel = [1, 2, 3].map((d) => buy(`2026-11-0${d}`, d * 1000, 'COPEC'));
  const money = { rules: [{ category: 'Fuel', by: 'Work' }], mine: { [fuel[0].key]: true } };
  const r = make([...fuel, buy('2026-11-09', 500, 'JUMBO')], money);
  assert.deepEqual([r.total.paidBack, r.open.map((x) => x.shop)], [5000, ['JUMBO']]);
  assert.equal(
    make([buy('2026-11-09', 500, 'Gimnasio Uno 12')], { rules: [{ shop: 'gimnasio uno', by: '' }] }).total
      .paidBack,
    500,
  );
});

test('wellbeing on a payslip pays back the gym, never more than was paid', () => {
  const gym = buy('2026-11-10', 300000, 'GIMNASIO'),
    old = buy('2026-07-10', 300000, 'GIMNASIO');
  const slip = (wellbeing) => ({ p: { month: '2026-11', net: 1000000, espp: 0, wellbeing, employer: 'E' } });
  const pay = m('2026-11-27', 'credit', 1000000, { shop: 'ABONO' });
  const run = (w, money, over = {}) =>
    report({
      ledger: { movements: [gym, old, pay], accounts: [], facts: { statements: [], payslips: slip(w) } },
      money,
      today: TODAY,
      ...over,
    });
  const r = run(240000);
  assert.deepEqual(
    [r.total.paidBack, r.back.rows[0].why, r.back.rows[0].key, r.back.unmatched],
    [240000, 'payslip', gym.key, 0],
  );
  assert.equal(r.months.find((x) => x.month === '2026-11').saved, 1000000 - 240000 - 60000);
  assert.deepEqual([run(400000).total.paidBack, run(400000).back.unmatched], [300000, 100000]);
  assert.equal(run(240000, { mine: { [gym.key]: true } }).total.paidBack, 0);
  // One month on its own says the same as that month among the others.
  assert.equal(run(240000, {}, { from: day('2026-11-01'), today: day('2026-11-30') }).total.paidBack, 240000);
});

test('money others sent you is listed, never counted as pay', () => {
  const r = make(
    [
      m('2026-11-02', 'credit', 30000, { shop: 'Ana' }),
      m('2026-11-03', 'credit', 900000, { shop: 'EMPRESA' }),
    ],
    { payers: ['empresa'] },
  );
  assert.deepEqual([r.received.map((x) => [x.shop, x.amount]), r.total.pay], [[['Ana', 30000]], 900000]);
});

test('a category comes from the name or the statement, and your word wins', () => {
  const p = { shop: 'X', kind: 'purchase', keys: ['k'], category: 'Groceries' };
  assert.equal(categoryOf(p), 'Groceries');
  assert.equal(categoryOf({ ...p, category: 'Something else' }), 'Unclear');
  assert.equal(categoryOf(p, { shops: { x: 'Gifts' } }), 'Gifts');
  assert.equal(categoryOf(p, { shops: { x: 'Gifts' }, category: { k: 'Travel' } }), 'Travel');
  assert.equal(categoryOf({ ...p, kind: 'fee' }), 'Fees');
});

test('what a statement does not itemise still counts, so the month adds up to it', () => {
  const r = make([
    m('2026-11-05', 'purchase', -100, { ...card, shop: 'A' }),
    m('2026-11-30', 'gap', -30),
    m('2026-11-30', 'gap', 5),
  ]);
  assert.deepEqual([r.total.spend, r.total.fees, Object.values(r.months[0].days)], [125, 25, [100, 25]]);
});

test('paying a card is never spending, whether or not its statements are here', () => {
  const pay = m('2026-11-27', 'payment', -500000, { shop: 'Visa' });
  const bought = m('2026-10-30', 'purchase', -500000, { ...card, shop: 'TIENDA' });
  for (const r of [make([pay]), make([{ ...pay, own: true }]), make([pay], {}, { accounts: [] })]) {
    assert.deepEqual([r.total.spend, r.rows.length, r.total.sent, r.total.fees], [0, 0, 0, 0]);
    assert.deepEqual([r.total.cards, r.items.cards.length], [500000, 1]);
  }
  // What counts is the purchase, in the month it was made and not in the one it was paid.
  const both = make([pay, bought]);
  assert.deepEqual(
    both.months.map((x) => [x.month, x.spend]),
    [
      ['2026-11', 0],
      ['2026-10', 500000],
    ],
  );
  assert.equal(both.total.spend, 500000);
  // On the card itself it is the same payment, seen from the other side.
  assert.equal(make([{ ...pay, ...card, amount: 500000 }]).total.cards, 0);
});

test('a card whose statements are not here is named, because its purchases are missing', () => {
  const pay = (shop, account) => m('2026-11-27', 'payment', -500, { shop, ...(account && { account }) });
  const has = { accounts: [{ key: 'a:card:7', bank: 'a', type: 'card' }] };
  assert.equal(make([pay('Visa')], {}, { accounts: [] }).blind.total, 500);
  assert.equal(make([pay('Visa')], {}, has).blind.total, 0);
  // Money that reached one of your cards here was for that card.
  assert.equal(make([{ ...pay('Visa'), own: true }], {}, { accounts: [] }).blind.total, 0);
});

test('a transfer to an account you said is yours is not spending, nor is what comes back from it', () => {
  const out = m('2026-11-03', 'transfer', -50000, { shop: 'Transf a cuenta otro banco' });
  const back = m('2026-11-09', 'transfer', 20000, { shop: 'Transf a cuenta otro banco' });
  assert.equal(make([out, back]).total.sent, 50000);
  const r = make([out, back], { ownTo: { 'transf a cuenta otro banco': true } });
  assert.deepEqual(
    [r.total.spend, r.received, r.dismissed.map((d) => d.ownTo)],
    [0, [], ['transf a cuenta otro banco', 'transf a cuenta otro banco']],
  );
});

test('every figure can be opened: its movements add up to it', () => {
  const r = make(
    [
      m('2026-11-27', 'credit', 900000, { shop: 'ABONO REMUNERACIONES' }),
      m('2026-11-02', 'fee', -500),
      m('2026-11-03', 'refund', 700, { account: 'a:card:1', shop: 'X' }),
      m('2026-11-04', 'invest', -3000, { shop: 'Fondo' }),
      m('2026-11-05', 'divest', 1000, { shop: 'Fondo' }),
      m('2026-11-06', 'transfer', -2000, { shop: 'Pedro' }),
    ],
    { payers: ['abono remuneraciones'] },
  );
  const sum = (list) => list.reduce((n, x) => n + x.value, 0);
  assert.deepEqual(
    ['fees', 'refunds', 'invested', 'pay'].map((k) => sum(r.items[k])),
    [r.total.fees, r.total.refunds, r.total.invested, r.total.pay],
  );
});

test('an investment valued only when you ask is asked for again once its value is old', () => {
  const cover = (today) =>
    coverage({
      ledger: {
        facts: { statements: [] },
        accounts: [
          {
            key: 'f:investment:',
            bank: 'f',
            type: 'investment',
            last4: '',
            product: 'Fund',
            as_of: day('2026-12-30'),
          },
        ],
        movements: [],
      },
      today: day(today),
      from: day('2026-08-01'),
      onDemand: (a) => a.bank === 'f',
    });
  assert.deepEqual(cover('2027-01-20').bring, []);
  assert.deepEqual(
    cover('2027-02-10').bring.map((b) => [b.name, b.ask]),
    [['Fund', true]],
  );
});

test('a list of deposits that goes back years does not make an account look new', () => {
  const s = (bank, type, start, end, over = {}) => ({
    bank,
    type,
    last4: '',
    start: day(start),
    end: day(end),
    closing: 1,
    rows: [{}],
    ...over,
  });
  const cover = (more) =>
    coverage({
      ledger: {
        facts: {
          statements: [
            s('b', 'checking', '2026-08-20', '2026-09-30'),
            s('b', 'checking', '2026-10-01', '2026-10-31'),
            ...more,
          ],
        },
        accounts: [{ key: 'b:checking:', bank: 'b', type: 'checking', last4: '', product: '' }],
        movements: [],
      },
      today: day('2026-11-20'),
      from: day('2026-08-01'),
    }).needs['2026-08'].map((n) => n.why);
  assert.deepEqual(cover([]), ['before']);
  assert.deepEqual(cover([s('f', 'investment', '2024-01-01', '2026-10-31')]), ['before']);
  assert.deepEqual(cover([s('p', 'pension', '2025-09-01', '2025-12-31')]), ['before']);
});

test('a card’s month without a statement is not missing when the next one says it billed nothing', () => {
  const s = (start, end, opening) => ({
    bank: 't',
    type: 'card',
    last4: '1',
    start: day(start),
    end: day(end),
    opening,
    closing: null,
    used: 1,
    rows: [{}],
  });
  const cover = (opening, from = '2026-11-22') =>
    coverage({
      ledger: {
        facts: {
          statements: [
            s('2026-08-21', '2026-09-20', 5),
            s('2026-09-21', '2026-10-21', 0),
            s(from, '2026-12-21', opening),
          ],
        },
        accounts: [{ key: 't:card:1', bank: 't', type: 'card', last4: '1', product: '' }],
        movements: [],
      },
      today: day('2027-01-01'),
      from: day('2026-08-01'),
    });
  assert.deepEqual(cover(0).gaps, []);
  assert.ok(cover(0).closed.has('2026-11'));
  // It billed something, or nothing is known about more than one statement.
  assert.deepEqual(
    cover(9000).gaps.map((g) => g.months),
    [['2026-11']],
  );
  assert.equal(cover(null).gaps.length, 1);
  assert.equal(cover(0, '2026-12-20').gaps.length, 1);
});
