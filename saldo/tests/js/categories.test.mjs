import assert from 'node:assert/strict';
import test from 'node:test';
import { categoryOf, everyMonth, MAINTENANCE, RECURRING } from '../../app/categories.js';

const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
const m = (iso, amount, shop, over = {}) => ({
  key: `${iso}${shop}`,
  keys: [`${iso}${shop}`],
  day: day(iso),
  amount: -amount,
  currency: 'CLP',
  kind: 'purchase',
  shop,
  ...over,
});

test('a charge that comes every month is found, whatever the shop is called', () => {
  const plan = [
    m('2026-09-03', 9990, 'ZXQ PLAN 001'),
    m('2026-10-03', 9990, 'ZXQ PLAN 002'),
    m('2026-11-05', 10500, 'ZXQ PLAN 003'),
  ];
  assert.deepEqual(
    [...everyMonth(plan)],
    plan.map((x) => x.key),
  );
  // The end of one month and the start of another are near.
  assert.equal(
    everyMonth([m('2026-08-30', 5, 'A'), m('2026-09-30', 5, 'A'), m('2026-10-29', 5, 'A')]).size,
    3,
  );
});

test('what only looks like it is not', () => {
  const no = (list) => assert.equal(everyMonth(list).size, 0);
  no([m('2026-09-03', 9990, 'A'), m('2026-10-03', 9990, 'A')]); // two months
  no([m('2026-08-03', 9990, 'A'), m('2026-09-03', 9990, 'A'), m('2026-11-03', 9990, 'A')]); // one missing
  no([m('2026-09-03', 9990, 'A'), m('2026-10-03', 19990, 'A'), m('2026-11-03', 9990, 'A')]); // other amounts
  no([m('2026-09-03', 9990, 'A'), m('2026-10-15', 9990, 'A'), m('2026-11-03', 9990, 'A')]); // other days
  no([
    m('2026-09-03', 50, 'A'),
    m('2026-09-20', 50, 'A'),
    m('2026-10-03', 50, 'A'),
    m('2026-11-03', 50, 'A'),
  ]); // twice in a month
});

test('your word wins, habits stay what they are, and old answers keep their meaning', () => {
  const monthly = (shop) => ({ ...m('2026-11-03', 9990, shop), recurring: true });
  assert.equal(categoryOf(monthly('ZXQ')), RECURRING);
  assert.equal(categoryOf(monthly('GIMNASIO UNO')), RECURRING);
  assert.equal(categoryOf(monthly('COPEC')), 'Fuel');
  assert.equal(categoryOf(monthly('ZXQ'), { shops: { zxq: 'Gifts' } }), 'Gifts');
  const plainly = m('2026-11-03', 9990, 'ZXQ');
  assert.equal(categoryOf(plainly, { shops: { zxq: 'Subscriptions' } }), RECURRING);
  assert.equal(categoryOf(plainly, { shops: { zxq: 'Motorcycle and car' } }), MAINTENANCE);
});

test('names that say it by themselves', () => {
  const of = (shop) => categoryOf(m('2026-11-03', 1, shop));
  for (const shop of ['NETFLIX.COM', 'APPLE.COM/BILL', 'ENTEL PCS', 'SEGURO AUTO'])
    assert.equal(of(shop), RECURRING, shop);
  for (const shop of ['TALLER PEREZ', 'REPUESTOS SUR', 'YAMAHA CHILE', 'FERRETERIA NORTE'])
    assert.equal(of(shop), MAINTENANCE, shop);
});
