// The only senders whose emails Saldo opens, and which of their statements it can read: `reads` says what templates.py has, with what its picture shows.
export const INSTITUTIONS = [
  {
    name: 'Fintual',
    key: 'fintual',
    domains: ['fintual.com', 'fintual.cl'],
    // `asked`: it emails them when you ask for them in its app, and not every month.
    reads: [{ name: 'Investments', type: 'investment', product: '', asked: true }],
  },
  {
    name: 'BICE',
    key: 'bice',
    domains: ['bice.cl', 'biceinversiones.cl'],
    reads: [
      { name: 'Checking account', type: 'checking', product: '' },
      { name: 'Credit card', type: 'card', product: 'Visa Signature' },
      { name: 'Investments in BICE Inversiones', type: 'investment', product: '' },
    ],
  },
  {
    name: 'Santander',
    key: 'santander',
    domains: ['santander.cl'],
    reads: [
      { name: 'Credit card', type: 'card', product: 'WorldMember Visa' },
      { name: 'Checking accounts in pesos and dollars', type: 'checking', product: '' },
    ],
  },
  {
    name: 'Tenpo',
    key: 'tenpo',
    domains: ['tenpo.cl'],
    reads: [
      { name: 'Credit card', type: 'card', product: '' },
      { name: 'Account', type: 'prepaid', product: '' },
    ],
  },
  {
    name: 'AFP UNO',
    key: 'afp-uno',
    domains: ['unoafp.cl'],
    reads: [{ name: 'Pension savings', type: 'pension', product: '' }],
  },
  { name: 'Falabella', key: 'falabella', domains: ['cmr.cl', 'bancofalabella.cl', 'bancofalabella.com'] },
  { name: 'Banco de Chile', key: 'chile', domains: ['bancochile.cl'] },
  { name: 'Mercado Pago', key: 'mercado', domains: ['mercadopago.cl', 'mercadopago.com'] },
  { name: 'AFP Habitat', group: 'Other AFPs', domains: ['afphabitat.cl'] },
  { name: 'AFP Provida', group: 'Other AFPs', domains: ['provida.cl'] },
  { name: 'AFP Capital', group: 'Other AFPs', domains: ['afpcapital.cl'] },
  { name: 'AFP Cuprum', group: 'Other AFPs', domains: ['cuprum.cl'] },
  { name: 'AFP Modelo', group: 'Other AFPs', domains: ['afpmodelo.cl'] },
  { name: 'AFP PlanVital', group: 'Other AFPs', domains: ['planvital.cl'] },
];
/** What can be read today: [[institution, [statements]]]. */
export const SUPPORTED = INSTITUTIONS.filter((i) => i.reads).map((i) => [i.name, i.reads.map((r) => r.name)]);
/** As shown to the person: the pension funds together. */
export const NAMES = [...new Set(INSTITUTIONS.map((i) => i.group ?? i.name))];
/** `Credit card` and `Investments` as they read inside a sentence. */
export const inWords = (reads) =>
  reads
    .map((r) => r[0].toLowerCase() + r.slice(1))
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');
/** Each thing you can say you use: { id, key, type, institution, name, product }. */
export const USABLE = INSTITUTIONS.filter((i) => i.reads).flatMap((i) =>
  i.reads.map((r) => ({ id: `${i.key}:${r.type}`, key: i.key, institution: i.name, ...r })),
);
