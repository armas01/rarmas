import assert from 'node:assert/strict';
import test from 'node:test';
import { applyLedger, isOf } from '../../app/ledger.js';

const book = { version: 1, accounts: [], movements: [], facts: {} };
const store = () => ({
  active: 'personal',
  personal: {
    state: {
      accounts: [{ name: 'By hand', kind: 'bank', balance: 5 }],
      payments: [],
      money: { payers: ['x'] },
    },
    recurring: [{ name: 'Rent' }],
    transactions: [
      { id: 1, name: 'Typed by hand', amount: 10 },
      { id: 2, name: 'A copy of the book', remote: 'ledger:k1' },
      { id: 3, name: 'From an older one', remote: 'email:k2' },
    ],
  },
});

test('the book goes in, what you typed in an older Saldo stays, and the original is untouched', () => {
  const before = store();
  const { personal } = applyLedger(before, book);
  assert.deepEqual(before, store());
  assert.equal(personal.state.ledger, book);
  assert.deepEqual(
    personal.transactions.map((t) => t.id),
    [1],
  );
  assert.deepEqual(
    [personal.state.accounts.length, personal.recurring.length, personal.state.money.payers],
    [1, 1, ['x']],
  );
});

test('a statement belongs to its account, also when an investment company keeps its own name', () => {
  const account = { key: 'bice:investment:', bank: 'bice' };
  assert.ok(isOf({ bank: 'bice-inversiones', type: 'investment', last4: '' }, account));
  assert.ok(
    isOf(
      { bank: 'bice', type: 'card', last4: '1' },
      { key: 'bice:card:2', bank: 'bice' },
      { 'bice:card:1': 'bice:card:2' },
    ),
  );
  assert.ok(!isOf({ bank: 'santander', type: 'investment', last4: '' }, account));
});
