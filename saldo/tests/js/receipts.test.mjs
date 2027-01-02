import assert from 'node:assert/strict';
import test from 'node:test';
import { categoryOf } from '../../app/categories.js';
import { inShort, pair, queryFor, settled, toLookFor, withReceipts } from '../../app/receipts.js';

const m = (key, day, amount, over = {}) => ({
  key,
  keys: [key],
  day,
  amount,
  currency: 'CLP',
  kind: 'purchase',
  account: 'b:card:1',
  shop: 'X',
  total: Math.abs(amount),
  ...over,
});
const receipt = (mail, day, items = []) => ({ mail, day, items, subject: 'S', from: 'F' });

test('only purchases worth asking about, once, and an instalment by its whole price', () => {
  const list = [
    m('a', 100, -5000),
    m('b', 101, -6000),
    m('c', 102, -700),
    m('d', 103, -9000, { kind: 'payment' }),
    m('e', 104, -3000, { total: 9000 }),
    m('f', 105, -9.99, { currency: 'USD', total: 9.99 }),
    m('g', 50, -5000),
    m('h', 106, -5000),
  ];
  const asked = toLookFor(list, { found: { b: {} }, looked: { h: true } }, { from: 90 });
  assert.deepEqual(
    asked.map((a) => [a.key, a.amount]),
    [
      ['f', 9.99],
      ['e', 9000],
      ['a', 5000],
    ],
  );
});

test('Gmail is asked for the amount as shops write it, near its day, and never for bank emails', () => {
  const q = queryFor({ day: 20600, amount: 1234567, currency: 'CLP' });
  assert.match(q, /^\{"1\.234\.567" "1,234,567" "1234567"\} after:2026\/05\/25 before:2026\/06\/01 /);
  assert.match(q, /-category:promotions/);
  assert.match(q, /-from:\([^)]*santander\.cl/);
  assert.doesNotMatch(q, /mercadopago/);
  assert.match(queryFor({ day: 20600, amount: 9.9, currency: 'USD' }), /^\{"9\.90" "9,90"\}/);
});

test('each email goes with one purchase, those that list something first', () => {
  const bare = receipt('1', 100);
  const full = receipt('2', 102, [{ name: 'Lamp', price: 1 }]);
  const out = pair([
    { key: 'a', day: 100, receipt: bare },
    { key: 'a', day: 100, receipt: full },
    { key: 'b', day: 101, receipt: bare },
    { key: 'b', day: 101, receipt: full },
  ]);
  assert.deepEqual([out.a.mail, out.b.mail], ['1', '2']);
  const twice = pair([
    { key: 'a', day: 100, receipt: bare },
    { key: 'b', day: 103, receipt: bare },
  ]);
  assert.deepEqual(Object.keys(twice), ['a']);
});

test('an old purchase without one is not looked for again, a recent one is', () => {
  const asked = [
    { key: 'old', day: 80 },
    { key: 'new', day: 95 },
    { key: 'has', day: 80 },
  ];
  assert.deepEqual(settled(asked, { has: {} }, 100), ['old']);
});

test('a receipt says what an unnamed shop was, and changes no amount', () => {
  const one = m('a', 100, -5000, { shop: 'MERPAGO*XYZ' });
  const [with_] = withReceipts([one], { a: { ...receipt('1', 100), from: 'App Copec' } });
  assert.equal(categoryOf(one), 'Unclear');
  assert.equal(categoryOf(with_), 'Fuel');
  assert.equal(categoryOf(with_, { shops: { 'merpago xyz': 'Travel' } }), 'Travel');
  assert.equal(with_.amount, -5000);
  assert.equal(inShort(receipt('1', 1, [{ name: 'Lamp' }, { name: 'Bulb' }])), 'Lamp and 1 more');
  assert.equal(inShort(receipt('1', 1)), 'S');
});
