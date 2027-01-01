// The picture of each card and account: the bank's own when it is that exact product, a drawn one otherwise.
import { look } from './banks.js';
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
/** Pictures found online and kept on this device: { 'bank|product': blob address }. */
const found = new Map();
export const artKey = (a) => `${a.bank}|${a.product.trim().toLowerCase()}`;
export const keepArt = (key, url) => found.set(key, url);
/** Cards with a name and no picture yet. */
export const withoutArt = (accounts) =>
  accounts.filter((a) => a.type === 'card' && a.product && !officialArt(a) && !found.has(artKey(a)));

export function logo(bank, size = 32) {
  const b = look(bank);
  return b.logo
    ? h('img', { class: 'logo', src: `art/${b.logo}`, alt: '', width: size, height: size })
    : h('span', { class: 'logo letter' }, b.name[0]);
}
export function art(a) {
  const real = officialArt(a);
  if (real)
    return h('span', { class: `card ${real.shape}` }, h('img', { src: real.file, alt: '', loading: 'lazy' }));
  const mine = a.type === 'card' && found.get(artKey(a));
  if (mine) return h('span', { class: 'card wide' }, h('img', { src: mine, alt: '' }));
  const b = look(a.bank);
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
