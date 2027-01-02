import assert from 'node:assert/strict';
import test from 'node:test';
import { explained, flowsOf, partsOf, personIn, saving, sendersToAsk, sum } from '../../app/flows.js';
import { spanOf, stepped, titleOf } from '../../app/periods.js';

const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
const [BANK, CARD, OTHER] = ['b:checking:1', 'b:card:9', 'o:checking:2'];
const m = (iso, kind, amount, over = {}) => ({
  key: `${iso}${kind}${amount}${over.shop ?? ''}`,
  keys: [`${iso}${kind}${amount}${over.shop ?? ''}`],
  account: BANK,
  day: day(iso),
  kind,
  amount,
  currency: 'CLP',
  shop: '',
  total: Math.abs(amount),
  ref: 's',
  ...over,
});
const account = (key) => ({ key, bank: key.split(':')[0], type: key.split(':')[1], last4: '', product: '' });
const slip = {
  month: '2026-11',
  net: 2000000,
  espp: 200000,
  wellbeing: 30000,
  employer: 'Empresa Uno SpA',
  refs: [],
};
const flows = (movements, { money = {}, payslips = [], statements = [] } = {}) =>
  flowsOf({
    ledger: {
      movements,
      accounts: [BANK, CARD, OTHER].map(account),
      facts: { statements, payslips: Object.fromEntries(payslips.map((p) => [p.month, p])) },
    },
    money,
    today: day('2027-01-05'),
  });
const all = (list, flow, months) =>
  list.filter((e) => e.flow === flow && (!months || months.includes(e.month)));

test('pay counts in its month, also when it arrives after it ends, with ESPP as pay and as invested', () => {
  const f = flows([m('2026-12-01', 'credit', 2000000, { shop: 'EMPRESA UNO' })], { payslips: [slip] });
  assert.equal(sum(all(f.list, 'in', ['2026-11'])), 2170000); // 2.000.000, less 30.000 of wellbeing, and 200.000 of ESPP
  assert.equal(sum(all(f.list, 'inv', ['2026-11'])), 200000);
  assert.deepEqual(
    partsOf(all(f.list, 'in'), ['in', 'Pay']).map((p) => [p.name, p.value]),
    [
      ['Empresa Uno SpA', 1970000],
      ['ESPP shares', 200000],
    ],
  );
  assert.equal(all(f.list, 'in', ['2026-12']).length, 0);
});

test('every kind of money has one place', () => {
  const f = flows([
    m('2026-11-02', 'transfer', 50000, { shop: 'Ana Soto' }),
    m('2026-11-03', 'interest', 500),
    m('2026-11-04', 'transfer', -40000, { shop: 'GIRO CAJERO AUTOMATICO' }),
    m('2026-11-05', 'transfer', -60000, { shop: 'Pedro Rojas' }),
    m('2026-11-06', 'fee', -1000, { shop: 'Comision' }),
    m('2026-11-07', 'purchase', -90000, { shop: 'JUMBO', account: CARD }),
    m('2026-11-08', 'refund', 10000, { shop: 'JUMBO', account: CARD }),
    m('2026-11-09', 'fee', -4000, { shop: 'Mantencion', account: CARD }),
    m('2026-11-10', 'gap', -700, { shop: '', account: CARD }),
    m('2026-11-11', 'invest', -300000, { shop: 'Fintual' }),
    m('2026-11-12', 'invest', -100000, { shop: 'DEPOSITO A PLAZO' }),
    m('2026-11-13', 'payment', -500000, { shop: 'PAGO TC' }),
    m('2026-11-14', 'transfer', -70000, { own: true }),
  ]);
  const groups = (flow) => partsOf(all(f.list, flow), [flow]).map((p) => [p.name, p.value]);
  assert.deepEqual(groups('in'), [
    ['From people', 50000],
    ['Interest', 500],
  ]);
  assert.deepEqual(groups('spend'), [
    ['Groceries', 80000],
    ['Sent to people', 60000],
    ['Cash taken out', 40000],
    ['Bank charges', 5000],
    ['Not itemised', 700],
  ]);
  assert.deepEqual(groups('inv'), [
    ['Fintual', 300000],
    ['Time deposits', 100000],
  ]);
});

test('a deposit that pays you back is not money coming in: it already lowered what you spent', () => {
  const list = [
    m('2026-11-02', 'purchase', -80000, { shop: 'SUSHI', account: CARD }),
    m('2026-12-03', 'transfer', 50000, { shop: 'Ana Soto' }),
    m('2026-12-09', 'transfer', 20000, { shop: 'Ana Soto' }),
  ];
  const money = { paidBack: { [list[0].key]: 50000 }, backBy: { [list[0].key]: 'Ana' } };
  const f = flows(list, { money });
  assert.equal(sum(all(f.list, 'spend')), 30000);
  assert.deepEqual(
    all(f.list, 'in').map((e) => e.value),
    [20000],
  ); // only what paid nothing back
  assert.deepEqual(
    f.back.map((d) => d.amount),
    [50000],
  );
  // And your word on a deposit wins.
  const said = flows(list, { money: { ...money, deposits: { [list[2].key]: 'mine' } } });
  assert.equal(all(said.list, 'in').length, 0);
});

test('money you said pays you back lowers what you spent, also when no purchase is marked', () => {
  const list = [
    m('2026-11-01', 'credit', 1000000, { shop: 'EMPRESA UNO' }),
    m('2026-11-02', 'purchase', -80000, { shop: 'SUSHI', account: CARD }),
    m('2026-11-05', 'purchase', -30000, { shop: 'PIZZA', account: CARD }),
    m('2026-11-09', 'transfer', 60000, { shop: 'Transf de Ana Soto' }),
  ];
  const payers = ['empresa uno'];
  const f = flows(list, { money: { payers, senders: { 'ana soto': 'back' } } });
  assert.equal(sum(all(f.list, 'in')), 1000000);
  assert.equal(sum(all(f.list, 'spend')), 50000);
  assert.equal(explained(f, ['2026-11']).rest, 0);
  // A purchase already marked as paid back is not lowered twice, with or without a name.
  for (const backBy of [{}, { [list[1].key]: 'Ana' }, { [list[1].key]: 'friends' }]) {
    const paidBack = { [list[1].key]: 40000 };
    const marked = flows(list, { money: { payers, senders: { 'ana soto': 'back' }, paidBack, backBy } });
    assert.equal(sum(all(marked.list, 'spend')), 50000);
    assert.equal(explained(marked, ['2026-11']).rest, 0);
  }
});

test('investing is not spending: what goes beyond the month came from money you already had', () => {
  assert.deepEqual(saving({ came: 2100000, spent: 1000000, invested: 2600000 }), {
    saved: 1100000,
    fromThis: 1100000,
    fromBefore: 1500000,
    left: 0,
  });
  assert.deepEqual(saving({ came: 2000000, spent: 1000000, invested: 300000 }), {
    saved: 1000000,
    fromThis: 300000,
    fromBefore: 0,
    left: 700000,
  });
  assert.deepEqual(saving({ came: 100, spent: 300, invested: 50 }), {
    saved: -200,
    fromThis: 0,
    fromBefore: 50,
    left: -200,
  });
  assert.equal(saving({ came: 100, spent: 50, invested: -70 }).left, 120);
});

test('each level adds up to the one above, in any period', () => {
  const f = flows([
    m('2026-10-02', 'purchase', -10000, { shop: 'JUMBO', account: CARD }),
    m('2026-11-02', 'purchase', -20000, { shop: 'JUMBO', account: CARD }),
    m('2026-11-03', 'purchase', -30000, { shop: 'LIDER', account: CARD }),
    m('2026-12-04', 'purchase', -40000, { shop: 'COPEC', account: CARD }),
  ]);
  const q4 = spanOf('2026-11', 'Q');
  const inside = f.list.filter((e) => q4.includes(e.month));
  assert.equal(sum(inside), 100000);
  for (const p of partsOf(inside, ['spend'])) assert.equal(sum(partsOf(inside, p.path)), p.value);
  assert.deepEqual(
    partsOf(inside, ['spend', 'Groceries']).map((p) => [p.name, p.value]),
    [
      ['JUMBO', 30000],
      ['LIDER', 30000],
    ],
  );
});

test('what was kept is explained by the accounts, the cards and what was paid back in another month', () => {
  const list = [
    m('2026-11-01', 'credit', 1000000, { shop: 'EMPRESA UNO' }),
    m('2026-11-02', 'purchase', -80000, { shop: 'SUSHI', account: CARD }),
    m('2026-11-20', 'invest', -300000, { shop: 'Fintual' }),
    m('2026-12-03', 'transfer', 80000, { shop: 'Ana Soto' }),
  ];
  const f = flows(list, {
    money: {
      payers: ['empresa uno'],
      paidBack: { [list[1].key]: 80000 },
      backBy: { [list[1].key]: 'Ana Soto' },
    },
  });
  const nov = explained(f, ['2026-11']);
  assert.deepEqual([nov.kept, nov.cash, nov.cards, nov.back, nov.rest], [700000, 700000, -80000, 80000, 0]);
  const dec = explained(f, ['2026-12']);
  assert.deepEqual([dec.kept, dec.cash, dec.back, dec.rest], [0, 80000, -80000, 0]);
  assert.equal(explained(f, ['2026-11', '2026-12']).rest, 0);
});

test('periods', () => {
  assert.deepEqual(spanOf('2026-11', 'Q'), ['2026-10', '2026-11', '2026-12']);
  assert.deepEqual(
    ['M', 'Q', 'H', 'Y'].map((u) => titleOf('2026-11', u)),
    ['November 2026', 'Q4 2026', 'H2 2026', 'FY2026'],
  );
  assert.equal(spanOf('2026-05', 'H')[0], '2026-01');
  assert.deepEqual(
    [stepped('2026-11', 'Q', -1), stepped('2026-11', 'M', 1), stepped('2026-02', 'Y', -1)],
    ['2026-09', '2026-12', '2025-12'],
  );
});

test('the name inside what a bank prints', () => {
  const names = [
    'TRANSF. DE ANA SOTO',
    'Transferencia de Luis Prueba',
    'Transf a PEDRO ROJAS',
    'Traspaso De:Ana Soto',
    'TRANSF RECIBIDA',
    'Compañía de Seguros',
    'Abono por transferencia de JUAN ROJAS DIAZ Rut desde Santand',
    'Cargo por transferencia desde Banco BICE a ANA SOTO Rut 2-7',
    'AGUAS ANDINAS',
  ].map(personIn);
  assert.deepEqual(names, [
    'Ana Soto',
    'Luis Prueba',
    'Pedro Rojas',
    'Ana Soto',
    'TRANSF RECIBIDA',
    'Compañía de Seguros',
    'Juan Rojas Diaz',
    'Ana Soto',
    'Aguas Andinas',
  ]);
});

test('who sent you money is asked once, the largest first, and the answer covers every deposit', () => {
  const list = [
    m('2026-10-02', 'transfer', 500000, { shop: 'Transf de Ana Soto' }),
    m('2026-11-02', 'transfer', 300000, { shop: 'TRANSF. DE ANA SOTO' }),
    m('2026-11-03', 'transfer', 400000, { shop: 'Transf de Luis Prueba' }),
    m('2026-11-04', 'transfer', 100, { shop: 'Transf de Nadie' }),
  ];
  const asked = sendersToAsk(flows(list));
  assert.deepEqual(
    asked.map((s) => [s.name, s.times, s.total]),
    [
      ['Ana Soto', 2, 800000],
      ['Luis Prueba', 1, 400000],
    ],
  );
  const money = { senders: { [asked[0].key]: 'back', [asked[1].key]: 'in' } };
  const f = flows(list, { money });
  assert.deepEqual([sendersToAsk(f, money).length, sum(all(f.list, 'in')), f.back.length], [0, 400100, 2]);
});
