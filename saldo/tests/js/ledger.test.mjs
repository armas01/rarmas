import assert from 'node:assert/strict';
import test from 'node:test';
import { applyLedger, withLedger } from '../../app/ledger.js';

const profile = (over) => ({
  state: { accounts: [], payments: [], ...over },
  recurring: [],
  transactions: [],
});
const store = () => ({ active: 'personal', demo: profile(), personal: profile() });
const move = (key, over) => ({
  key,
  keys: [key],
  account: 'santander:card:0000',
  day: 100,
  kind: 'purchase',
  amount: -5000,
  currency: 'CLP',
  shop: 'TIENDA',
  spending: true,
  own: false,
  ...over,
});
const book = (...movements) => ({
  version: 1,
  accounts: [],
  movements,
  questions: [],
  review: [],
  links: {},
});

test('movements become activity and leave the original untouched', () => {
  const before = store();
  const frozen = structuredClone(before);
  const { personal } = applyLedger(
    before,
    book(move('a'), move('b', { amount: 9000, kind: 'credit', spending: false, shop: '' })),
  );
  assert.deepEqual(before, frozen);
  assert.deepEqual(
    personal.transactions.map((t) => [t.name, t.amount, t.credit, t.excluded]).sort((a, b) => a[1] - b[1]),
    [
      ['TIENDA', 5000, false, false],
      ['Santander · Money in', 9000, true, true],
    ],
  );
  assert.equal(new Set(personal.transactions.map((t) => t.id)).size, 2);
});

test('running again changes nothing', () => {
  const once = applyLedger(store(), book(move('a')));
  assert.deepEqual(applyLedger(once, book(move('a'))), once);
});

test('your own choices survive, even when a receipt becomes a statement line', () => {
  const once = applyLedger(store(), book(move('mail'), move('x')));
  Object.assign(
    once.personal.transactions.find((t) => t.remote === 'ledger:mail'),
    { excluded: true, reviewed: true },
  );
  const [t] = applyLedger(once, book(move('row', { keys: ['row', 'mail'] }))).personal.transactions;
  assert.deepEqual([t.excluded, t.reviewed], [true, true]);
});

test('rows from the old pipeline are replaced and what you marked is kept', () => {
  const s = store();
  s.personal.transactions = [
    { id: 0, name: 'Hand', amount: 1, date: 100, account: 0, cat: 0 },
    {
      id: 1,
      remote: 'email:k1',
      mail: 'santander',
      name: 'x',
      amount: 5000,
      date: 100,
      account: -1,
      cat: 5,
      excluded: true,
      reviewed: true,
    },
    {
      id: 2,
      remote: 'email:k2',
      mail: 'santander',
      name: 'x',
      amount: 7000,
      date: 100,
      account: -1,
      cat: 5,
      excluded: true,
    },
  ];
  s.personal.state.mailHistory = [
    { key: 'k1', kind: 'purchase' },
    { key: 'k2', kind: 'purchase', check: true },
  ];
  const { transactions } = applyLedger(s, book(move('a'), move('b', { amount: -7000 }))).personal;
  const by = (amount) => transactions.find((t) => t.amount === amount);
  assert.equal(transactions.length, 3);
  assert.equal(by(1).name, 'Hand');
  assert.deepEqual([by(5000).excluded, by(5000).reviewed], [true, true]);
  assert.equal(by(7000).excluded, false, 'the old pipeline excluded it, not you');
});

test('dollars are never added to pesos', () => {
  assert.equal(applyLedger(store(), book(move('a', { currency: 'USD' }))).personal.transactions.length, 0);
});

const account = (key, over) => ({
  key,
  bank: key.split(':')[0],
  type: key.split(':')[1],
  last4: key.split(':')[2],
  product: '',
  balance: null,
  available: null,
  limit: null,
  used: null,
  billed: null,
  due: null,
  basis: 'statement',
  as_of: 100,
  ...over,
});

test('the plan counts known balances and says how many are missing', () => {
  const state = {
    accounts: [{ kind: 'bank', name: 'Cash', balance: 10 }],
    ledger: {
      accounts: [
        account('a:checking:1', { balance: 500 }),
        account('b:checking:2'),
        account('c:card:3', { limit: 1000, used: 300, billed: 200, available: 700, due: 120 }),
        account('d:card:4'),
      ],
    },
  };
  const s = withLedger(state);
  assert.equal(s.unknown, 2);
  assert.deepEqual(
    s.accounts.filter((a) => a.kind === 'bank').map((a) => a.balance),
    [10, 500],
  );
  const card = s.accounts.find((a) => a.kind === 'card');
  assert.deepEqual(
    [card.limit, card.charges.map((c) => [c.amount, c.due])],
    [
      1000,
      [
        [200, 120],
        [100, 150],
      ],
    ],
  );
  assert.equal(state.accounts.length, 1, 'the saved accounts are not changed');
});

test('a manual account that is the same one is not counted twice', () => {
  const ledger = { accounts: [account('a:checking:1', { balance: 500 })] };
  assert.equal(
    withLedger({ accounts: [{ kind: 'bank', name: 'x', balance: 10, same: 'a:checking:1' }], ledger })
      .accounts.length,
    1,
  );
  assert.equal(
    withLedger({ accounts: [{ kind: 'bank', name: 'x', balance: 10, same: 'different' }], ledger }).accounts
      .length,
    2,
  );
});

test('without an update nothing changes', () => {
  const state = { accounts: [{ kind: 'bank', name: 'x', balance: 1 }] };
  assert.deepEqual(withLedger(state).accounts, state.accounts);
});

test('an account that got its number stays the same one', () => {
  const s = store();
  s.personal.state.accounts = [
    { kind: 'bank', name: 'BICE', balance: 1000, same: 'bice:checking:' },
    { kind: 'card', name: 'Old', limit: 1, charges: [], same: 'chile:card:1111' },
    { kind: 'bank', name: 'x', balance: 5, same: 'different' },
  ];
  const found = {
    ...book(),
    accounts: [account('bice:checking:4567', { balance: 1000 }), account('chile:card:2222')],
    moved: { 'bice:checking:': 'bice:checking:4567', 'chile:card:1111': 'chile:card:2222' },
  };
  const { state } = applyLedger(s, found).personal;
  assert.deepEqual(
    state.accounts.map((a) => a.same),
    ['bice:checking:4567', 'chile:card:2222', 'different'],
  );
  assert.equal(
    withLedger(state)
      .accounts.filter((a) => a.kind === 'bank')
      .reduce((n, a) => n + a.balance, 0),
    1005,
  );
});

test('a movement without its account still knows its bank', () => {
  const [t] = applyLedger(store(), book(move('a', { account: '', bank: 'tenpo' }))).personal.transactions;
  assert.equal(t.mail, 'tenpo');
});

test('dollars stay out of the plan in pesos, and it says so', () => {
  const s = withLedger({
    accounts: [],
    ledger: {
      accounts: [
        account('a:checking:1', { balance: 125075, currency: 'USD' }),
        account('b:checking:2', { balance: 0, currency: 'USD' }),
        account('c:checking:3', { balance: 10 }),
      ],
    },
  });
  assert.deepEqual([s.accounts.length, s.foreign, s.unknown], [1, 1, 0]);
});

test('investments count in net worth and never as cash', () => {
  const fund = account('bice:investment:', { balance: 5000, put_in: 4500, gain: 500 });
  const known = withLedger({
    accounts: [],
    start: 0,
    ledger: { accounts: [fund, account('fintual:investment:', { balance: 700 })] },
  });
  assert.deepEqual([known.accounts.length, known.start, known.unknown], [0, 5700, 0]);
  const half = [fund, account('fintual:investment:', { put_in: 300 })];
  assert.deepEqual(
    [
      withLedger({ accounts: [], start: 9000, ledger: { accounts: half } }).start,
      withLedger({ accounts: [], start: 0, ledger: { accounts: half } }).start,
    ],
    [9000, 5000],
  );
  assert.equal(withLedger({ accounts: [], start: 0, ledger: { accounts: half } }).unknown, 1);
});
