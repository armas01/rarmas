import assert from 'node:assert/strict';
import test from 'node:test';
import { kept } from '../../app/spend.js';
import { applyAnswer, readAnswer } from '../../app/answers.js';
import { changedSince, closeMonth, monthState, todo, unclearShops } from '../../app/flow.js';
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
  return {
    ledger,
    money,
    today: TODAY,
    report: report({ ledger, money, today: TODAY, from }),
    cover: coverage({ ledger, today: TODAY, from }),
  };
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
      ['back', 2],
      ['unclear', 1],
    ],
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
    facts: { statements: [statement('2026-09-30'), statement('2026-11-30')], payslips: {} },
  });
  assert.deepEqual(
    todo(s).map((t) => [t.kind, t.count]),
    [
      ['missing', 1],
      ['value', 1],
    ],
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

test('a month can be closed once its statements are in and its questions answered', () => {
  const b = buy('2026-11-05', 90000, 'JUMBO');
  assert.deepEqual(monthState(look([pay(), b], PAYERS), '2026-11').left, ['1 purchase without an answer']);
  assert.deepEqual(monthState(look([b], { mine: { [b.key]: true } }), '2026-11').left, ['your pay']);
  const ready = look([pay(), b], { ...PAYERS, mine: { [b.key]: true } });
  assert.deepEqual(monthState(ready, '2026-11'), { left: [], closed: null, ready: true });
  assert.equal(monthState(ready, '2026-12').ready, false, 'not over yet');
  const late = look(
    [pay(), b],
    { ...PAYERS, mine: { [b.key]: true } },
    { facts: { statements: [statement('2026-10-31')], payslips: {} } },
  );
  assert.deepEqual(monthState(late, '2026-11').left, ['1 statement']);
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
