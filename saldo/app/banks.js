// Names, logos and colours of the banks. Keys are the same as in the Python pipeline.
export const BANKS = {
  santander: { name: 'Santander', logo: 'santander.png', from: '#ec0000', to: '#990000' },
  chile: { name: 'Banco de Chile', logo: 'chile.png', from: '#0c3c8c', to: '#04163a' },
  bice: { name: 'BICE', logo: 'bice.png', from: '#0b4f8a', to: '#052a4d' },
  tenpo: { name: 'Tenpo', logo: 'tenpo.png', from: '#1c1c1e', to: '#00806a' },
  falabella: { name: 'Banco Falabella', logo: 'falabella.png', from: '#2f8f2e', to: '#12491a' },
  mercado: { name: 'Mercado Pago', logo: 'mercado.png', from: '#0a7fc2', to: '#0b3f78' },
  copec: { name: 'Copec Pay', logo: 'copec.png', from: '#c8102e', to: '#1d2f6f' },
  prex: { name: 'Prex', logo: '', from: '#5b2be0', to: '#28107a' },
  security: { name: 'Banco Security', logo: 'security.png', from: '#5f2167', to: '#2c0f31' },
  estado: { name: 'BancoEstado', logo: 'estado.png', from: '#d9630a', to: '#7c3204' },
  bci: { name: 'BCI', logo: 'bci.png', from: '#1b5fae', to: '#0b2c57' },
  itau: { name: 'Itaú', logo: 'itau.png', from: '#d95f00', to: '#0f2f7a' },
  scotia: { name: 'Scotiabank', logo: 'scotia.png', from: '#d8101f', to: '#6e0710' },
  fintual: { name: 'Fintual', logo: 'fintual.png', from: '#0050d8', to: '#002766' },
};
export const bankName = (key) => (Object.hasOwn(BANKS, key) ? BANKS[key].name : 'Bank');

const TYPES = {
  checking: 'Checking account',
  sight: 'Cuenta vista',
  savings: 'Savings account',
  prepaid: 'Prepaid account',
  account: 'Account',
  card: 'Credit card',
  line: 'Credit line',
  investment: 'Investments',
};
export const typeName = (type) => TYPES[type] ?? 'Account';

const KINDS = {
  purchase: 'Purchase',
  credit: 'Money in',
  transfer: 'Transfer',
  payment: 'Card payment',
  refund: 'Refund',
  fee: 'Fee',
  interest: 'Interest',
  limit: 'New limit',
  invest: 'Invested',
  divest: 'Withdrawn from investments',
};
export const kindName = (kind) => KINDS[kind] ?? 'Movement';
