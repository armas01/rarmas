import assert from 'node:assert/strict';
import test from 'node:test';
import { basis, dueText, ending, headline, invested, newValue } from '../../app/accounts.js';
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

test('the figure on the front', () => {
  assert.equal(headline(a({ available: 850000 })), '$850.000 left');
  assert.equal(headline(a({ type: 'checking', balance: 70000 })), '$70.000');
  assert.equal(headline(a({ type: 'checking', balance: 0 })), '$0');
  assert.equal(headline(a({ type: 'checking' })), 'No balance yet');
  assert.equal(headline(a()), 'No balance yet');
  assert.equal(headline(a({ type: 'checking', balance: 125075, currency: 'USD' })), 'US$1.250,75');
  assert.equal(headline(a({ limit: 1500000 })), '$1.500.000 limit');
});

test('where the figure comes from', () => {
  assert.equal(basis(a({ basis: 'estimated', as_of: DAY })), 'Estimated, 26 Dec');
  assert.equal(basis(a({ basis: 'statement', as_of: DAY })), 'Statement, 26 Dec');
  assert.match(basis(a()), /Waiting/);
  assert.equal(ending(a({ last4: '' })), 'Number not shown by the bank');
});

test('a date gone by is not a debt to pay', () => {
  assert.equal(dueText(a({ due: DAY, billed: 100 }), DAY), 'Due 26 Dec');
  assert.equal(dueText(a({ due: DAY, billed: 100 }), DAY + 1), 'Was due 26 Dec');
  assert.equal(dueText(a({ due: DAY, billed: 0 }), DAY), '');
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
  assert.equal(headline(fund), '$5.390.000');
  assert.equal(invested(fund), '$5.000.000 put in · +$390.000 since 26 Dec 2026');
  const fintual = a({ bank: 'fintual', type: 'investment', last4: '', put_in: 1000000, since: DAY });
  assert.equal(headline(fintual), 'No value yet');
  assert.equal(invested(fintual), '$1.000.000 put in since 26 Dec 2026');
  assert.equal(basis({ ...fintual, basis: 'typed', as_of: DAY }), 'Your entry, 26 Dec');
  assert.equal(ending(fund), '');
});

test('a value typed in is kept with the earlier ones, one a day', () => {
  assert.equal(newValue('', 10, '$ 1.250.000'), '10=1250000');
  assert.equal(newValue('5=100;10=1', 10, '1250000'), '5=100;10=1250000');
  assert.equal(newValue('5=100', 10, 'abc'), null);
  assert.equal(newValue('5=100', 10, ''), null);
});
