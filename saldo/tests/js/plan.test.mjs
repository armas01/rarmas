import assert from 'node:assert/strict';
import test from 'node:test';
import { USABLE } from '../../app/institutions.js';
import { planOf } from '../../app/plan.js';

const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
const last = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).toISOString().slice(0, 10);
const TODAY = day('2027-01-02');
/** A monthly statement for each of these months. */
const monthly = (bank, type, last4, months) =>
  months.map((m) => ({
    bank,
    type,
    last4,
    start: day(`${m}-01`),
    end: day(last(m)),
    rows: [1],
    ref: `${bank}${m}:0`,
  }));
const book = (statements) => ({
  accounts: [...new Map(statements.map((s) => [[s.bank.split('-')[0], s.type, s.last4].join(':'), s]))].map(
    ([key, s]) => ({
      key,
      bank: s.bank.split('-')[0],
      type: s.type,
      last4: s.last4,
      product: '',
    }),
  ),
  movements: [],
  moved: {},
  facts: { statements },
});
const M = (...n) => n.map((x) => `2026-${String(x).padStart(2, '0')}`);
const plan = (statements, uses) => planOf({ book: book(statements), uses, today: TODAY });
const said = (p) => p.searches.map((s) => [s.name, s.ranges.map(([a, b]) => `${iso(a)} ${iso(b)}`)]);

test('the first time it looks for everything you use, thirteen months back, and nothing else', () => {
  const p = plan([], ['santander:card', 'bice:card']);
  assert.deepEqual(said(p), [
    ['BICE', ['2026-01-01 2027-01-03']],
    ['Santander', ['2026-01-01 2027-01-03']],
  ]);
  assert.equal(p.have, 0);
});

test('with everything in place it asks only for what may have just arrived', () => {
  const p = plan(monthly('santander', 'checking', '1', M(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)), [
    'santander:checking',
  ]);
  assert.deepEqual([p.have, p.missing], [12, []]);
  assert.deepEqual(said(p), [['Santander', ['2026-12-01 2027-01-03']]]);
});

test('a missing month is looked for only around its dates', () => {
  const p = plan(monthly('santander', 'checking', '1', M(1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12)), [
    'santander:checking',
  ]);
  assert.deepEqual(p.missing, [{ key: 'santander:checking:1', month: '2026-08' }]);
  // From the first of August, for those that close early, to the 25th of September, for those that arrive late.
  assert.deepEqual(said(p), [['Santander', ['2026-08-01 2026-09-25', '2026-12-01 2027-01-03']]]);
});

test('investments count too, and one bank is asked once for all its accounts', () => {
  const p = plan(
    [
      // Its statements keep the name of the investment company; the account goes under the bank.
      ...monthly('bice-inversiones', 'investment', '', M(8, 9, 11)),
      ...monthly('bice', 'checking', '', M(8, 9, 10, 11, 12)),
    ],
    ['bice:checking', 'bice:investment'],
  );
  assert.deepEqual(
    p.missing.map((m) => `${m.key} ${m.month}`),
    ['bice:investment: 2026-10'],
  );
  assert.equal(p.searches.length, 1);
  assert.ok(said(p)[0][1].some((r) => r.startsWith('2026-10-01')));
});

test('what you do not use is never looked for', () => {
  assert.deepEqual(plan(monthly('santander', 'checking', '1', M(8)), []).searches, []);
  assert.ok(USABLE.every((u) => /^[a-z-]+:[a-z]+$/.test(u.id)));
});

test('Fintual sends its certificates when you ask, so no month of them is missing', () => {
  const p = plan(monthly('fintual', 'investment', '', M(6)), ['fintual:investment']);
  assert.deepEqual([p.missing, said(p)], [[], [['Fintual', ['2026-12-01 2027-01-03']]]]);
});
