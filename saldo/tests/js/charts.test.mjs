import assert from 'node:assert/strict';
import test from 'node:test';
import { brief, gridStep, usualPace } from '../../app/charts.js';

test('axes use round steps and short names', () => {
  assert.deepEqual([3000000, 1700000, 90000, 1].map(gridStep), [1000000, 1000000, 50000, 1]);
  assert.deepEqual([0, 340000, 1250000, 2000000].map(brief), ['$0', '$340k', '$1,3M', '$2M']);
});

test('the usual month ends at the average of the others, whatever their length', () => {
  const usual = usualPace([{ days: { 1: 100, 31: 50 } }, { days: { 2: 50 } }], 30);
  assert.deepEqual([usual[0], usual[1], usual[28], usual[29]], [50, 75, 75, 100]);
  assert.equal(usualPace([], 30), null);
});
