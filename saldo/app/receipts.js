// Receipts that shops email: which purchases to look for, how to ask Gmail for one, and which email goes with which purchase.
// They only add detail to a purchase of a statement. They never add a movement or change an amount.
import { INSTITUTIONS } from './institutions.js';
import { wholePurchases } from './report.js';

const BEFORE = 2; // days an email may come before the day the statement prints
const AFTER = 4;
const SETTLED = 10; // days after which a receipt that has not come will not come
const SMALL = 1000; // pesos: smaller amounts are in too many emails
const SHOWS_PAYMENTS = ['mercado']; // it says which shop was paid; a bank only repeats its statement
const BANKS = INSTITUTIONS.filter((i) => !SHOWS_PAYMENTS.includes(i.key)).flatMap((i) => i.domains);
const slashed = (day) => new Date(day * 86400000).toISOString().slice(0, 10).replaceAll('-', '/');

/** The purchases with no receipt yet that were not already looked for: [{ key, day, amount, currency }], the newest first. */
export function toLookFor(movements, { found = {}, looked = {} } = {}, { from = 0 } = {}) {
  return wholePurchases(movements)
    .filter((m) => m.kind === 'purchase' && !m.own && m.amount < 0 && m.day >= from)
    .filter((m) => m.currency !== 'CLP' || -m.amount >= SMALL)
    .filter((m) => !m.keys.some((k) => found[k] || looked[k]))
    .map((m) => ({ key: m.keys[0], day: m.day, amount: -m.amount, currency: m.currency }))
    .sort((a, b) => b.day - a.day);
}

/** The amount as shops write it, around its day, from anyone but the banks. */
export function queryFor({ day, amount, currency }) {
  const grouped = (sep) => String(Math.round(amount)).replace(/\B(?=(\d{3})+$)/g, sep);
  const written =
    currency === 'USD'
      ? [amount.toFixed(2), amount.toFixed(2).replace('.', ',')]
      : [grouped('.'), grouped(','), grouped('')];
  const any = [...new Set(written)].map((x) => `"${x}"`).join(' ');
  return `{${any}} after:${slashed(day - BEFORE)} before:${slashed(day + AFTER + 1)} -category:promotions -category:social -in:spam -in:trash -in:sent -from:(${BANKS.join(' OR ')})`;
}

/** One email for each purchase and one purchase for each email: first those that list what was bought, then the nearest day. */
export function pair(candidates) {
  const mails = new Set();
  const out = {};
  const rank = ({ day, receipt }) => [receipt.items.length ? 0 : 1, Math.abs(receipt.day - day)];
  const sorted = [...candidates].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || (a.key < b.key ? -1 : 1);
  });
  for (const { key, receipt } of sorted) {
    if (out[key] || mails.has(receipt.mail)) continue;
    out[key] = receipt;
    mails.add(receipt.mail);
  }
  return out;
}

/** What to remember after looking: old purchases are not looked for again. */
export const settled = (asked, found, today) =>
  asked.filter((a) => !found[a.key] && a.day < today - SETTLED).map((a) => a.key);

/** The movements, each with its receipt. */
export function withReceipts(movements, found = {}) {
  if (!Object.keys(found).length) return movements;
  return movements.map((m) => {
    const key = m.keys.find((k) => found[k]);
    return key ? { ...m, receipt: found[key] } : m;
  });
}
/** What was bought, in few words: `Filamento negro and 2 more`. Without a list, what the email is about. */
export function inShort({ items, subject }) {
  if (!items.length) return subject;
  return items.length > 1 ? `${items[0].name} and ${items.length - 1} more` : items[0].name;
}
