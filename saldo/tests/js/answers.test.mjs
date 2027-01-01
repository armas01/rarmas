import assert from 'node:assert/strict';
import test from 'node:test';
import { applyAnswer, hintsFor, readAnswer } from '../../app/answers.js';

const rows = [
  { key: 'a', keys: ['a'], day: 10, shop: 'HOTEL', bought: 300000, category: 'Travel' },
  { key: 'b', keys: ['b'], day: 11, shop: 'COPEC', bought: 80000, category: 'Fuel' },
  { key: 'c', keys: ['c'], day: 12, shop: 'RESTAURANT', bought: 120000, category: 'Eating out and delivery' },
  { key: 'd', keys: ['d'], day: 12, shop: 'CINE', bought: 20000, category: 'Outings and sport' },
];
const apply = (text, money = {}) => applyAnswer(money, rows, readAnswer(text, rows));

test('a list of numbers means paid back in full', () => {
  for (const text of ['1,2,4 reimbursed', '1, 2 and 4', '1, 2 y 4 reembolsados', '1,2,4'])
    assert.deepEqual(apply(text).paidBack, { a: 300000, b: 80000, d: 20000 }, text);
  assert.deepEqual(apply('2-4 paid back by work').backBy, { b: 'work', c: 'work', d: 'work' });
});

test('an amount, and who it came from', () => {
  for (const [text, amount, by] of [
    ['3: 50k from friends', 50000, 'friends'],
    ['3: 50.000 de Juan', 50000, 'Juan'],
    ['3 half', 60000, undefined],
    ['3: 50%', 60000, undefined],
    ['3: 0,05 m', null],
  ]) {
    if (amount === null) assert.ok(readAnswer(text, rows).error, text);
    else {
      const r = apply(text);
      assert.deepEqual([r.paidBack.c, r.backBy?.c], [amount, by], text);
    }
  }
});

test('several answers at once, and what was yours', () => {
  const r = apply('1 by work; 3: 50k from friends; 2, 4 mine');
  assert.deepEqual(
    [r.paidBack, r.mine],
    [
      { a: 300000, c: 50000 },
      { b: true, d: true },
    ],
  );
  assert.deepEqual(apply('1 reimbursed, rest mine').mine, { b: true, c: true, d: true });
});

test('one amount for several purchases is shared, and it says so', () => {
  const answer = readAnswer('2,4: 50k', rows);
  const r = applyAnswer({}, rows, answer);
  assert.deepEqual(r.paidBack, { b: 40000, d: 10000 });
  assert.match(answer.says, /\$50\.000 shared between 2 and 4/);
});

test('a general statement becomes a rule', () => {
  assert.deepEqual(apply('fuel is always reimbursed by work').rules, [{ category: 'Fuel', by: 'work' }]);
  assert.deepEqual(apply('la bencina siempre es reembolsada').rules, [{ category: 'Fuel', by: '' }]);
  assert.deepEqual(apply('hotel is always reimbursed').rules, [{ shop: 'hotel', by: '' }]);
  assert.equal(apply('fuel is always reimbursed', { rules: [{ category: 'Fuel', by: '' }] }).rules.length, 1);
});

test('what it does not understand changes nothing and says what to write', () => {
  for (const text of [
    '',
    'hello',
    '9 reimbursed',
    '3: 500k',
    '1 2 4 reimbursed',
    'unicorns are always reimbursed',
  ]) {
    const a = readAnswer(text, rows);
    assert.ok(a.error, text);
  }
});

test('a new answer replaces the old one', () => {
  const money = { paidBack: { a: 5 }, backBy: { a: 'x' }, mine: { b: true } };
  const r = apply('2; 1 mine', money);
  assert.deepEqual([r.paidBack, r.backBy, r.mine], [{ b: 80000 }, {}, { a: true }]);
  assert.deepEqual(money.paidBack, { a: 5 }, 'the one given is not changed');
});

test('hints come from what is there', () => {
  const received = [
    { shop: 'Juan', amount: 80000, day: 20 },
    { shop: 'Ana', amount: 80000, day: 5 },
  ];
  const all = [
    ...rows,
    { key: 'e', day: 3, shop: 'HOTEL', bought: 1, paidBack: 1, by: 'Work' },
    { key: 'f', day: 12, shop: 'CINE', bought: 20000 },
  ];
  assert.match(hintsFor(rows[1], all, received), /Juan sent you \$80\.000/);
  assert.match(hintsFor(rows[0], all, received), /paid back before, by Work/);
  assert.match(hintsFor(rows[3], all, received), /2 from this shop that day/);
  assert.equal(hintsFor(rows[2], all, received), '');
});
