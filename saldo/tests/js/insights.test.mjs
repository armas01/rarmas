import assert from 'node:assert/strict';
import test from 'node:test';
import { change, completeness, usual } from '../../app/insights.js';

const e = (month, group, value, flow = 'spend') => ({ month, flow, group, who: 'x', value });
const closed = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const list = [
  e('2026-07', 'Food', 100000),
  e('2026-08', 'Food', 200000),
  e('2026-09', 'Food', 300000),
  e('2026-10', 'Food', 300000),
  e('2026-10', 'Travel', 20000),
  e('2026-11', 'Food', 320000),
  e('2026-11', 'Travel', 500000),
  e('2026-12', 'Food', 1),
];
const data = { list, closed };

test('a change is told with its cause, only when it is worth telling', () => {
  assert.equal(
    change(data, ['spend'], { month: '2026-11', unit: 'M' }),
    '$500.000 more than October 2026. Mostly Travel.',
  );
  assert.equal(change(data, ['spend'], { month: '2026-10', unit: 'M' }), 'About the same as September 2026.');
  assert.equal(
    change(data, ['spend', 'Travel'], { month: '2026-11', unit: 'M' }),
    '$480.000 more than October 2026.',
  );
});
test('an open month is never compared, and uneven periods go month for month', () => {
  assert.equal(
    change(data, ['spend'], { month: '2026-12', unit: 'M' }),
    'Still open, so it is not compared.',
  );
  assert.equal(
    change(data, ['spend'], { month: '2026-07', unit: 'M' }),
    'There is no earlier period to compare it with.',
  );
  // 320.000 and 820.000 against 100.000, 200.000 and 300.000.
  assert.equal(
    change(data, ['spend'], { month: '2026-11', unit: 'Q' }),
    '$370.000 a month more than Q3 2026 on average. Mostly Travel.',
  );
});
test('the usual is the median of three complete months or more', () => {
  assert.equal(usual(data, ['spend'], ['2026-11']), 250000);
  assert.equal(usual({ list, closed: closed.slice(0, 2) }, ['spend'], []), null);
});
test('what is complete is said', () => {
  const at = { closed, known: [...closed, '2026-12'] };
  assert.deepEqual(completeness(at, { month: '2026-11', unit: 'M' }), [
    '',
    'Complete: every statement is in.',
  ]);
  assert.deepEqual(completeness(at, { month: '2026-11', unit: 'Q' }), [
    '2 of 3 months.',
    'December is still open and not counted.',
  ]);
  assert.equal(completeness(at, { month: '2026-12', unit: 'M' })[0], 'Still open.');
  assert.equal(
    completeness({ ...at, gaps: { '2026-11': true } }, { month: '2026-11', unit: 'M' })[0],
    'November was closed by you without every statement.',
  );
});
