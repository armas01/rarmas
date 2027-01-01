import assert from 'node:assert/strict';
import test from 'node:test';
import { bankTotal, ending, invested } from '../../app/accounts.js';
import { balances } from '../../app/accountpage.js';
import { officialArt } from '../../app/art.js';

const a = (over) => ({
  key: 'x',
  bank: 'santander',
  type: 'card',
  last4: '0000',
  product: '',
  balance: null,
  available: null,
  limit: null,
  used: null,
  billed: null,
  due: null,
  basis: 'none',
  as_of: null,
  ...over,
});
const DAY = Date.UTC(2026, 11, 26) / 86400000;

test('the figure of an account, and what it is', () => {
  const total = (over, today = DAY) => bankTotal(a({ as_of: DAY, ...over }), today);
  assert.deepEqual(total({ billed: 110000, due: DAY + 10 }), ['$110.000', 'to pay by 5 Jan']);
  assert.deepEqual(total({ billed: 110000, due: DAY - 1 }), ['$110.000', 'was due 25 Dec']);
  assert.deepEqual(total({ billed: 0, due: DAY + 10 }), ['$0', 'billed on 26 Dec']);
  assert.deepEqual(total({}), ['Not known', 'no bill read yet']);
  assert.deepEqual(total({ type: 'checking', balance: 0 }), ['$0', 'balance on 26 Dec']);
  assert.equal(total({ type: 'checking' })[0], 'No balance yet');
  assert.equal(total({ type: 'checking', balance: 125075, currency: 'USD' })[0], 'US$1.250,75');
  assert.equal(ending(a({ last4: '' })), 'Number not shown by the bank');
});

test('the balance after each movement ends where the statement does, and breaks where one is missing', () => {
  const s = (start, end, opening, closing) => ({ start, end, opening, closing });
  const m = (day, amount) => ({ day, amount });
  const runs = balances(
    [s(1, 30, 100, 130), s(31, 60, 130, 120), s(91, 120, 500, 500)],
    [m(5, 50), m(20, -20), m(40, -10)],
  );
  assert.deepEqual(
    runs.map((r) => r.map((p) => p.balance)),
    [
      [100, 150, 130, 130, 120, 120],
      [500, 500],
    ],
  );
});

test('official pictures only for that exact product', () => {
  const file = (over) => officialArt(a(over))?.file;
  assert.equal(file({ product: 'WorldMember Visa LATAM Pass' }), 'art/cards/worldmember.webp');
  assert.equal(file({ product: 'WorldMember Limited' }), 'art/cards/worldmember-limited.webp');
  assert.equal(file({ product: 'Santander Life' }), undefined);
  assert.equal(file({ bank: 'falabella', product: 'CMR Mastercard Premium' }), 'art/cards/cmr-premium.webp');
  assert.equal(file({ bank: 'bice', product: 'Visa Infinite' }), undefined);
  assert.equal(file({ bank: 'tenpo', type: 'prepaid' }), undefined);
});

test('an investment shows what went in and the gain only when it is known', () => {
  const fund = a({
    bank: 'bice',
    type: 'investment',
    last4: '',
    balance: 5390000,
    put_in: 5000000,
    gain: 390000,
    since: DAY,
    basis: 'statement',
    as_of: DAY,
  });
  assert.equal(bankTotal(fund, DAY)[0], '$5.390.000');
  assert.equal(invested(fund), '$5.000.000 put in · +$390.000 since 26 Dec 2026');
  const fintual = a({ bank: 'fintual', type: 'investment', last4: '', put_in: 1000000, since: DAY });
  assert.equal(bankTotal(fintual, DAY)[0], 'No value yet');
  assert.equal(invested(fintual), '$1.000.000 put in since 26 Dec 2026');
  assert.equal(ending(fund), '');
});
