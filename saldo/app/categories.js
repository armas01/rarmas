// What a purchase was, as Claude understood it from the statement. Your word comes first. The same list is in read.ts.
export const CATEGORIES = [
  'Eating out and delivery',
  'Groceries',
  'Shopping',
  'Gym and supplements',
  'Health and dental',
  'Pharmacy and personal',
  'Fuel',
  'Transport and parking',
  'Motorcycle and car',
  'Travel',
  'Outings and sport',
  'Subscriptions',
  'Gifts',
  'Fees',
  'Unclear',
];

export const plain = (s) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
/** A shop's name without the numbers that change from one purchase to the next. */
export const shopKey = (s) =>
  plain(s)
    .replace(/\d+/g, ' ')
    .replace(/[^a-z&. ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Your word first, for one purchase or for the shop; then what Claude said. */
export function categoryOf(m, money = {}) {
  for (const key of m.keys ?? []) if (money.category?.[key]) return money.category[key];
  const mine = money.shops?.[shopKey(m.shop)];
  if (mine) return mine;
  if (m.kind === 'fee' || m.kind === 'interest') return 'Fees';
  return CATEGORIES.includes(m.category) ? m.category : 'Unclear';
}
