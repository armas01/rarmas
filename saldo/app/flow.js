// The way through Saldo: what it needs from you, in the order that changes the figures most, and closing a month.
import { shopKey } from './categories.js';
import { monthOf, payCandidates } from './report.js';

const WORTH = 0.01; // of what a month bought: a purchase below this is not worth your time
const SHOP = 0.005; // the same for a shop, of everything bought

/** Purchases nobody could name, by shop, so that one answer settles them all. */
export function unclearShops(report) {
  const by = new Map();
  for (const r of report.rows) {
    const key = shopKey(r.shop);
    if (r.category !== 'Unclear' || !key || r.own <= 0) continue;
    const s = by.get(key) ?? by.set(key, { key, name: r.shop, times: 0, total: 0, last: r }).get(key);
    s.times++;
    s.total += r.own;
    if (r.day > s.last.day) s.last = r;
    s.receipt ??= r.receipt;
  }
  return [...by.values()].sort((a, b) => b.total - a.total);
}
/** Those worth a question. */
export const shopsToName = (report) =>
  unclearShops(report).filter((s) => s.total >= report.total.gross * SHOP);
/** The latest month with purchases that weigh and have no answer, and those purchases, the dearest first. */
export function toReview(report) {
  for (const m of report.months) {
    const rows = report.open.filter((r) => monthOf(r.day) === m.month && r.own >= m.gross * WORTH);
    if (rows.length) return { month: m.month, rows };
  }
  return { month: '', rows: [] };
}

const figures = ({ pay, spend, saved }) => ({ pay, spend, saved });
/** Closed months whose figures are no longer the ones you closed. */
export const changedSince = ({ every, money }) =>
  Object.entries(money.closed ?? {}).flatMap(([month, was]) => {
    const row = every.months.find((m) => m.month === month);
    if (!row) return [];
    const now = figures(row);
    return Object.keys(now).some((k) => now[k] !== was[k]) ? [{ month, was: figures(was), now }] : [];
  });

/** Everything Saldo needs to know, as { kind, count }. `report` holds the closed months and `every` all of them. An empty list means the figures are as good as they get. */
export function todo({ ledger, report, every, cover, money, senders = [] }) {
  const back = toReview(report);
  const asksPay =
    !money.payers && !every.months.some((m) => m.pay > 0) && payCandidates(ledger.movements).length > 0;
  return [
    ['changed', changedSince({ every, money }).length],
    ['locked', ledger.waiting?.length ?? 0],
    ['pay', +asksPay],
    ['senders', asksPay ? 0 : senders.length],
    ['arrived', every.owed.rows.filter((r) => r.arrived).length],
    ['back', back.rows.length, back.month],
    ['unclear', shopsToName(report).length],
    ['bring', cover.bring.length],
    ['missing', cover.gaps.length],
  ]
    .filter(([, count]) => count > 0)
    .map(([kind, count, month]) => ({ kind, count, ...(month && { month }) }));
}

/** Your decisions, with the month's figures written down. */
export function closeMonth({ every, money, today }, month) {
  const row = every.months.find((m) => m.month === month) ?? { pay: 0, spend: 0, saved: 0 };
  return { ...money, closed: { ...money.closed, [month]: { ...figures(row), day: today } } };
}
