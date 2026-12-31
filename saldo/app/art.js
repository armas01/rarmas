// The picture of each card and account: the bank's own when it is that exact product, a drawn one otherwise.
import { BANKS } from './banks.js';
import { h } from './dom.js';

const OFFICIAL = [
  ['santander', /world\s*member.*limited/i, 'worldmember-limited', 'tall'],
  ['santander', /world\s*member/i, 'worldmember', 'tall'],
  ['falabella', /elite/i, 'cmr-elite', 'tall'],
  ['falabella', /premium/i, 'cmr-premium', 'tall'],
  ['falabella', /^cmr mastercard$/i, 'cmr', 'tall'],
  ['tenpo', /./, 'tenpo-credit', 'tall'],
  ['bice', /visa signature/i, 'bice-signature', 'wide'],
];
export function officialArt(a) {
  if (a.type !== 'card') return null;
  const found = OFFICIAL.find(
    ([bank, product]) => bank === a.bank && product.test(a.product || (bank === 'tenpo' ? 'Tenpo' : '')),
  );
  return found ? { file: `art/cards/${found[2]}.webp`, shape: found[3] } : null;
}
export function logo(bank, size = 32) {
  const b = BANKS[bank];
  return b?.logo
    ? h('img', { class: 'logo', src: `art/${b.logo}`, alt: '', width: size, height: size })
    : h('span', { class: 'logo letter' }, (b?.name ?? 'Bank')[0]);
}
export function art(a) {
  const real = officialArt(a);
  if (real)
    return h('span', { class: `card ${real.shape}` }, h('img', { src: real.file, alt: '', loading: 'lazy' }));
  const b = BANKS[a.bank] ?? { name: 'Bank', from: '#2b5d57', to: '#0b2f30' };
  const card = a.type === 'card';
  return h(
    'span',
    {
      class: `card wide drawn ${card ? '' : 'account'}`,
      style: `--from:${b.from};--to:${b.to}`,
      'aria-hidden': 'true',
    },
    h('span', { class: 'who' }, logo(a.bank, 24), b.name),
    card && h('span', { class: 'chip' }),
    h('span', { class: 'end' }, a.last4 ? `•••• ${a.last4}` : ''),
  );
}
