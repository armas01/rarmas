// The way through Saldo: what it needs from you, in the order that changes the figures most, and closing a month.
import { shopKey } from './categories.js';
import { payCandidates } from './report.js';

const WORTH = 0.02; // of what was bought: below this, a question is not worth your time
const STALE = 35; // days after which a value you typed is asked again
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sum = (rows) => rows.reduce((n, r) => n + r.own, 0);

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
  }
  return [...by.values()].sort((a, b) => b.total - a.total);
}

const figures = ({ pay, spend, saved }) => ({ pay, spend, saved });
/** Closed months whose figures are no longer the ones you closed. */
export const changedSince = ({ report, money }) =>
  Object.entries(money.closed ?? {}).flatMap(([month, was]) => {
    const row = report.months.find((m) => m.month === month);
    if (!row) return [];
    const now = figures(row);
    return Object.keys(now).some((k) => now[k] !== was[k]) ? [{ month, was: figures(was), now }] : [];
  });

/** Everything Saldo needs to know, as { kind, count }. An empty list means the figures are as good as they get. */
export function todo({ ledger, report, cover, money, today }) {
  const few = report.total.gross * WORTH;
  const shops = unclearShops(report);
  const asksPay =
    !money.payers && !report.months.some((m) => m.pay > 0) && payCandidates(ledger.movements).length > 0;
  const fintual = ledger.accounts.find((a) => a.bank === 'fintual');
  const typed = Number(/(\d+)=\d+$/.exec(ledger.links?.['value:fintual'] ?? '')?.[1] ?? 0);
  return [
    ['changed', changedSince({ report, money }).length],
    ['locked', ledger.waiting?.length ?? 0],
    ['wrong', report.leftOut.length],
    [
      'which',
      (ledger.questions ?? []).length + (ledger.review ?? []).filter((r) => r.why === 'which').length,
    ],
    ['pay', +asksPay],
    ['arrived', report.owed.rows.filter((r) => r.arrived).length],
    ['back', sum(report.open) > few ? report.open.length : 0],
    ['unclear', shops.reduce((n, s) => n + s.total, 0) > few ? shops.length : 0],
    ['missing', cover.missing],
    ['value', +(!!fintual && today - typed > STALE)],
  ]
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => ({ kind, count }));
}

/** What a month still needs before it can be closed. */
export function monthState({ report, cover, money, today }, month) {
  const row = report.months.find((m) => m.month === month);
  const closed = money.closed?.[month] ?? null;
  const over = month < new Date(today * 86400000).toISOString().slice(0, 7);
  const at = cover.months.indexOf(month);
  const statements =
    cover.rows.filter((r) => r.cells[at] === 'missing' || r.cells[at] === 'later').length +
    report.leftOut.filter((s) => new Date(s.end * 86400000).toISOString().startsWith(month)).length;
  const open = report.open.filter((r) => new Date(r.day * 86400000).toISOString().startsWith(month));
  const left = [
    statements && plural(statements, 'statement'),
    !row?.pay && 'your pay',
    sum(open) > (row?.gross ?? 0) * WORTH && `${plural(open.length, 'purchase')} without an answer`,
  ].filter(Boolean);
  return { left, closed, ready: over && !!row && !left.length };
}
/** Your decisions, with the month's figures written down. */
export function closeMonth({ report, money, today }, month) {
  const row = report.months.find((m) => m.month === month);
  return { ...money, closed: { ...money.closed, [month]: { ...figures(row), day: today } } };
}
