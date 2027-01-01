import assert from 'node:assert/strict';
import test from 'node:test';
import { kept } from '../../app/spend.js';
import { applyAnswer, readAnswer } from '../../app/answers.js';
import { changedSince, closeMonth, todo, unclearShops } from '../../app/flow.js';
import { coverage, report } from '../../app/report.js';

const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
const TODAY = day('2026-12-28');
let n = 0;
const m = (iso, kind, amount, over) => ({
  key: `f${++n}`,
  keys: [`f${n}`],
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
  ref: 's',
  ...over,
});
const buy = (iso, amount, shop) => m(iso, 'purchase', -amount, { shop, account: 'c:card:9', bank: 'c' });
const statement = (iso, over) => ({
  ref: iso,
  bank: 'a',
  type: 'checking',
  last4: '1',
  end: day(iso),
  start: day(iso) - 29,
  rows: [1],
  ...over,
});
const account = {
  key: 'a:checking:1',
  bank: 'a',
  type: 'checking',
  last4: '1',
  product: '',
  basis: 'statement',
  balance: 1,
};
function look(movements, money = {}, over = {}) {
  const ledger = {
    movements,
    accounts: [account],
    review: [],
    questions: [],
    waiting: [],
    moved: {},
    facts: { statements: [statement('2026-10-31'), statement('2026-11-30')], payslips: {} },
    ...over,
  };
  const from = day('2026-10-01');
  const all = { ledger, money, today: TODAY, from };
  const cover = coverage(all);
  return { ...all, cover, every: report(all), report: report({ ...all, only: cover.closed }) };
}
const pay = () => m('2026-11-27', 'credit', 1000000, { shop: 'EMPRESA' });
const PAYERS = { payers: ['empresa'] };

test('what changes the figures most is asked first', () => {
  const s = look(
    [pay(), buy('2026-11-05', 90000, 'JUMBO'), buy('2026-11-06', 80000, 'ZZZ')],
    {},
    {
      waiting: ['x:0', 'y:0'],
      review: [{ why: 'which', key: 'k' }],
      questions: [{ old: 'p', new: 'q' }],
      facts: {
        statements: [statement('2026-10-31'), statement('2026-11-30', { adds_up: false })],
        payslips: {},
      },
    },
  );
  assert.deepEqual(
    todo(s).map((t) => [t.kind, t.count]),
    [
      ['locked', 2],
      ['wrong', 1],
      ['which', 2],
      ['pay', 1],
    ],
    'November is not closed, so its purchases can wait',
  );
});

test('nothing left to ask is an empty list', () => {
  const b = buy('2026-11-05', 90000, 'JUMBO');
  assert.deepEqual(todo(look([pay(), b], { ...PAYERS, mine: { [b.key]: true } })), []);
  assert.deepEqual(todo(look([pay()], { payers: [] })), [], '“none of these” is an answer');
});

test('small things are not worth asking about', () => {
  const big = buy('2026-11-05', 1000000, 'JUMBO');
  const list = todo(
    look([pay(), big, buy('2026-11-06', 900, 'ZZZ')], { ...PAYERS, mine: { [big.key]: true } }),
  );
  assert.deepEqual(list, []);
});

test('a value you typed long ago is asked again, and a missing statement is named', () => {
  const fintual = {
    key: 'fintual:investment:',
    bank: 'fintual',
    type: 'investment',
    last4: '',
    basis: 'typed',
    as_of: TODAY - 40,
    balance: 5,
  };
  const s = look([pay()], PAYERS, {
    accounts: [account, fintual],
    links: { 'value:fintual': `${TODAY - 40}=5` },
    facts: { statements: [statement('2026-09-30'), statement('2026-11-30', { opening: 5 })], payslips: {} },
  });
  assert.deepEqual(
    s.cover.gaps.map((g) => [g.key, g.months]),
    [['a:checking:1', ['2026-10']]],
  );
  assert.deepEqual(
    todo(s).map((t) => [t.kind, t.count]),
    [
      ['missing', 1],
      ['value', 1],
    ],
  );
  const paper = {
    ref: 'f',
    bank: 'fintual',
    type: 'investment',
    last4: '',
    end: TODAY - 3,
    start: TODAY - 3,
    closing: 5,
    rows: [],
  };
  const fresh = {
    ...s.ledger,
    facts: { ...s.ledger.facts, statements: [...s.ledger.facts.statements, paper] },
  };
  assert.equal(
    todo({ ...s, ledger: fresh }).some((t) => t.kind === 'value'),
    false,
    'its certificate is as good',
  );
  assert.equal(
    todo({ ...s, today: TODAY - 20 }).some((t) => t.kind === 'value'),
    false,
  );
});

test('unclear shops come grouped, the dearest first', () => {
  const { report: r } = look([
    buy('2026-11-05', 10, 'ZZZ 12'),
    buy('2026-11-06', 50, 'YYY'),
    buy('2026-11-07', 45, 'ZZZ 99'),
    buy('2026-11-08', 999, 'JUMBO'),
  ]);
  assert.deepEqual(
    unclearShops(r).map((s) => [s.key, s.times, s.total]),
    [
      ['zzz', 2, 55],
      ['yyy', 1, 50],
    ],
  );
});

test('owed to you: still your spend until it arrives, then it is crossed off', () => {
  const dinner = buy('2026-11-05', 60000, 'RESTAURANT'),
    taxi = buy('2026-11-06', 9000, 'UBER');
  const s = look([pay(), dinner, taxi], PAYERS);
  const answer = readAnswer('1: 40k owed by Ana', s.report.open);
  const money = applyAnswer(s.money, s.report.open, answer);
  const then = look([pay(), dinner, taxi], money);
  assert.deepEqual(
    [then.report.total.paidBack, then.report.owed.total, then.report.open.length],
    [0, 40000, 1],
  );
  assert.deepEqual(
    then.report.owed.rows.map((r) => [r.key, r.due, r.by, r.arrived]),
    [[dinner.key, 40000, 'Ana', null]],
  );
  const ana = m('2026-11-20', 'transfer', 40000, { shop: 'Ana Soto' });
  const arrived = look([pay(), dinner, taxi, ana], money);
  assert.equal(arrived.report.owed.rows[0].arrived.key, ana.key);
  assert.equal(todo(arrived)[0].kind, 'arrived');
  const settled = look(
    [pay(), dinner, taxi, ana],
    applyAnswer(money, [dinner], {
      set: [{ key: dinner.key, keys: dinner.keys, amount: 40000, by: 'Ana' }],
      mine: [],
      owed: [],
      rules: [],
    }),
  );
  assert.deepEqual([settled.report.total.paidBack, settled.report.owed.total], [40000, 0]);
});

test('one deposit cannot pay back two purchases', () => {
  const a = buy('2026-11-05', 5000, 'UNO'),
    b = buy('2026-11-06', 5000, 'DOS');
  const money = { ...PAYERS, owed: { [a.key]: { amount: 5000, by: '' }, [b.key]: { amount: 5000, by: '' } } };
  const r = look([a, b, m('2026-11-10', 'transfer', 5000, { shop: 'Ana' })], money).report;
  assert.equal(r.owed.rows.filter((x) => x.arrived).length, 1);
});

test('only closed months are analysed, and a month closes by itself when every statement is in', () => {
  const nov = buy('2026-11-05', 90000, 'JUMBO'),
    dec = buy('2026-12-05', 70000, 'JUMBO');
  const s = look([pay(), nov, dec], PAYERS);
  assert.deepEqual([...s.cover.closed], ['2026-10', '2026-11']);
  assert.deepEqual([s.report.total.spend, s.every.total.spend], [90000, 160000]);
  assert.deepEqual(
    s.cover.needs['2026-12'].map((n) => n.why),
    ['later'],
  );
  const late = look([pay(), nov], PAYERS, {
    facts: { statements: [statement('2026-10-31')], payslips: {} },
  });
  assert.deepEqual([...late.cover.closed], ['2026-10']);
  assert.deepEqual(late.report.total.spend, 0);
  const anyway = look([pay(), nov], closeMonth(late, '2026-11'), {
    facts: { statements: [statement('2026-10-31')], payslips: {} },
  });
  assert.equal(anyway.report.total.spend, 90000, 'you may close it without them');
});

test('a month nothing is known about is not closed', () => {
  const s = look([pay()], PAYERS, { facts: { statements: [statement('2026-11-30')], payslips: {} } });
  assert.deepEqual(
    [[...s.cover.closed], s.cover.months, s.cover.known],
    [['2026-11'], ['2026-10', '2026-11', '2026-12'], ['2026-11', '2026-12']],
  );
});

test('where reading starts, half a month is not a month, but an account opened later is complete', () => {
  const late = { ...account, key: 'n:checking:2', bank: 'n', last4: '2' };
  const s = look([pay()], PAYERS, {
    accounts: [account, late],
    facts: {
      statements: [
        statement('2026-10-31', { start: day('2026-09-12') }),
        statement('2026-11-30'),
        statement('2026-11-30', { bank: 'n', last4: '2', start: day('2026-11-20') }),
      ],
      payslips: {},
    },
  });
  const from = day('2026-09-01');
  const cover = coverage({ ...s, from });
  assert.deepEqual([...cover.closed], ['2026-10', '2026-11']);
  assert.deepEqual(cover.known, ['2026-10', '2026-11', '2026-12']);
});

test('a card closes mid-month, so its next statement is needed too', () => {
  const card = { key: 'c:card:9', bank: 'c', type: 'card', last4: '9', product: 'Visa' };
  const s = (iso, over) => statement(iso, { bank: 'c', type: 'card', last4: '9', ...over });
  const closed = (...statements) => [
    ...look([buy('2026-11-25', 5000, 'JUMBO')], {}, { accounts: [card], facts: { statements, payslips: {} } })
      .cover.closed,
  ];
  assert.deepEqual(closed(s('2026-10-20'), s('2026-11-20', { start: day('2026-10-21') })), ['2026-10']);
  assert.deepEqual(
    closed(
      s('2026-10-20'),
      s('2026-11-20', { start: day('2026-10-21') }),
      s('2026-12-20', { start: day('2026-11-21') }),
    ),
    ['2026-10', '2026-11'],
  );
});

test('a month with no closing date is not missing when the statements meet', () => {
  // One closed on 31 October and the next on 1 December: November is whole.
  const s = look([pay()], PAYERS, {
    facts: {
      statements: [statement('2026-10-31'), statement('2026-12-01', { start: day('2026-11-01') })],
      payslips: {},
    },
  });
  assert.deepEqual([s.cover.missing, s.cover.closed.has('2026-11')], [0, true]);
  // A gap in which the balance did not move held nothing. A drained account that went quiet is over.
  const quiet = look(
    [],
    {},
    {
      facts: {
        statements: [
          statement('2026-09-30', { closing: 7 }),
          statement('2026-11-30', { opening: 7, closing: 0 }),
        ],
        payslips: {},
      },
    },
  );
  assert.equal(quiet.cover.closed.has('2026-10'), true);
  const over = look(
    [],
    {},
    { facts: { statements: [statement('2026-10-31', { closing: 0 })], payslips: {} } },
  );
  assert.equal(over.cover.closed.has('2026-11'), true);
});

test('a card you pay but whose statements Saldo never saw keeps its months open', () => {
  const unseen = { key: 'b:card:5', bank: 'b', type: 'card', last4: '5', product: 'Visa', basis: 'none' };
  const paid = (iso) => m(iso, 'payment', 500, { account: 'b:card:5', bank: 'b', source: 'mail' });
  const s = look([pay(), paid('2026-11-27'), paid('2026-12-20')], PAYERS, { accounts: [account, unseen] });
  assert.deepEqual([...s.cover.closed], [], 'a payment in November is for what was bought since October');
  assert.deepEqual(
    s.cover.needs['2026-11'].map((n) => [n.key, n.why]),
    [['b:card:5', 'unseen']],
  );
  assert.equal(todo(s).find((t) => t.kind === 'missing').count, 1);
});

test('a statement that does not add up keeps its month open until you accept it', () => {
  const facts = {
    statements: [statement('2026-10-31'), statement('2026-11-30', { adds_up: false })],
    payslips: {},
  };
  assert.equal(look([pay()], PAYERS, { facts }).cover.closed.has('2026-11'), false);
  assert.equal(
    look([pay()], { ...PAYERS, accepted: { '2026-11-30': true } }, { facts }).cover.closed.has('2026-11'),
    true,
  );
});

test('purchases are asked about one month at a time, and only those that weigh', () => {
  const s = look(
    [
      pay(),
      buy('2026-11-05', 500000, 'JUMBO'),
      buy('2026-11-06', 400, 'JUMBO'),
      buy('2026-10-05', 90000, 'JUMBO'),
      buy('2026-10-06', 80000, 'JUMBO'),
    ],
    PAYERS,
  );
  const back = todo(s).find((t) => t.kind === 'back');
  assert.deepEqual([back.month, back.count], ['2026-11', 1]);
  const mine = Object.fromEntries(s.report.open.filter((r) => r.own === 500000).map((r) => [r.key, true]));
  const then = todo(look(s.ledger.movements, { ...PAYERS, mine })).find((t) => t.kind === 'back');
  assert.deepEqual([then.month, then.count], ['2026-10', 2]);
});

test('each day’s spending adds up to the month', () => {
  const s = look(
    [
      buy('2026-11-05', 9000, 'A'),
      m('2026-11-05', 'refund', 1000, { account: 'c:card:9', bank: 'c' }),
      m('2026-11-09', 'transfer', -3000, { shop: 'Ana' }),
      m('2026-11-30', 'fee', -50),
    ],
    {},
  );
  const nov = s.report.months.find((x) => x.month === '2026-11');
  assert.deepEqual(nov.days, { 5: 8000, 9: 3000, 30: 50 });
  assert.equal(
    Object.values(nov.days).reduce((a, b) => a + b),
    nov.spend,
  );
});

test('a closed month says when it changed afterwards', () => {
  const b = buy('2026-11-05', 90000, 'JUMBO');
  const answered = { ...PAYERS, mine: { [b.key]: true } };
  const s = look([pay(), b], answered);
  const money = closeMonth(s, '2026-11');
  assert.deepEqual(changedSince({ ...s, money }), []);
  const late = buy('2026-11-09', 10000, 'JUMBO');
  const after = look([pay(), b, late], money);
  assert.deepEqual(changedSince(after), [
    {
      month: '2026-11',
      was: { pay: 1000000, spend: 90000, saved: 910000 },
      now: { pay: 1000000, spend: 100000, saved: 900000 },
    },
  ]);
  assert.equal(todo(after)[0].kind, 'changed');
});

test('the total kept counts only months whose pay is known', () => {
  const r = look(
    [pay(), buy('2026-11-05', 400000, 'JUMBO'), buy('2026-10-05', 900000, 'JUMBO')],
    PAYERS,
  ).report;
  assert.deepEqual(kept(r.months), { pay: 1000000, saved: 600000, rate: 0.6 });
  assert.deepEqual(kept([]), { pay: 0, saved: 0, rate: null });
});
