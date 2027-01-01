// The only senders whose emails Saldo opens, and which of their statements it can read: `reads` says what templates.py has.
export const INSTITUTIONS = [
  { name: 'Fintual', domains: ['fintual.com', 'fintual.cl'] },
  { name: 'BICE', domains: ['bice.cl', 'biceinversiones.cl'] },
  {
    name: 'Santander',
    domains: ['santander.cl'],
    reads: ['Credit card', 'Checking accounts in pesos and dollars'],
  },
  { name: 'Falabella', domains: ['cmr.cl', 'bancofalabella.cl', 'bancofalabella.com'] },
  { name: 'Banco de Chile', domains: ['bancochile.cl'] },
  { name: 'Tenpo', domains: ['tenpo.cl'] },
  { name: 'Mercado Pago', domains: ['mercadopago.cl', 'mercadopago.com'] },
  { name: 'AFP UNO', group: 'AFPs', domains: ['unoafp.cl'] },
  { name: 'AFP Habitat', group: 'AFPs', domains: ['afphabitat.cl'] },
  { name: 'AFP Provida', group: 'AFPs', domains: ['provida.cl'] },
  { name: 'AFP Capital', group: 'AFPs', domains: ['afpcapital.cl'] },
  { name: 'AFP Cuprum', group: 'AFPs', domains: ['cuprum.cl'] },
  { name: 'AFP Modelo', group: 'AFPs', domains: ['afpmodelo.cl'] },
  { name: 'AFP PlanVital', group: 'AFPs', domains: ['planvital.cl'] },
];
/** What can be read today: [[institution, [statements]]]. */
export const SUPPORTED = INSTITUTIONS.filter((i) => i.reads).map((i) => [i.name, i.reads]);
/** As shown to the person: the pension funds together. */
export const NAMES = [...new Set(INSTITUTIONS.map((i) => i.group ?? i.name))];
