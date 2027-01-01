// What is missing: the statements the accounts you use should have by now, against those in place. Gmail is asked only for these.
import { INSTITUTIONS, USABLE } from './institutions.js';
import { isOf } from './ledger.js';
import { coverage, monthOf, nextMonth } from './report.js';

const MONTHS = 13; // so that a month can be compared with the same one a year ago
const LATEST = 24; // days into the next month in which a statement can still arrive: some take until the 18th
const dayOf = (month) => Date.parse(`${month}-01T00:00:00Z`) / 86400000;

/** The accounts of the book that one of the uses stands for. */
export const ofUse = (accounts, { key, type }) =>
  accounts.filter((a) => a.type === type && (a.bank === key || a.bank.startsWith(`${key}-`)));

function monthsUntil(today) {
  const [y, m] = monthOf(today).split('-').map(Number);
  let month = new Date(Date.UTC(y, m - MONTHS, 1)).toISOString().slice(0, 7);
  const out = [];
  for (; month <= monthOf(today); month = nextMonth(month)) out.push(month);
  return out;
}

/** Each month as the days its statement can arrive in, joined when they touch. */
function ranges(months, today) {
  const out = [];
  for (const month of [...months].sort()) {
    const [from, to] = [dayOf(month), Math.min(dayOf(nextMonth(month)) + LATEST, today + 1)];
    if (out.length && from <= out.at(-1)[1] + 1) out.at(-1)[1] = Math.max(out.at(-1)[1], to);
    else out.push([from, to]);
  }
  return out;
}

/**
 * have: statements in place · missing: [{ key, month }], closed months whose statement should exist
 * searches: [{ name, domains, ranges: [[first day, last day]] }], one for each institution
 */
export function planOf({ book, uses, today }) {
  const months = monthsUntil(today);
  const current = months.at(-1);
  const cover = coverage({ ledger: book, today, from: dayOf(months[0]) });
  const missing = [];
  const wanted = new Map();
  let have = 0;
  const want = (key, month) => wanted.set(key, (wanted.get(key) ?? new Set()).add(month));
  for (const use of USABLE.filter((u) => uses.includes(u.id))) {
    const mine = ofUse(book.accounts, use);
    // What has just arrived, also from an account nobody knew.
    for (const month of mine.length ? months.slice(-2) : months) want(use.key, month);
    for (const a of mine) {
      const own = book.facts.statements.filter((s) => isOf(s, a, book.moved));
      have += own.length;
      if (use.asked) continue; // it comes when you ask for it, so no month of it can be missing
      const lacks =
        a.type === 'investment'
          ? () => {
              const there = new Set(own.map((s) => monthOf(s.end)));
              const first = [...there].sort()[0];
              const newest = [...there].sort().at(-1);
              // The newest month is not missing until the next one has had time to arrive.
              return months
                .filter((m) => !there.has(m) && m > first)
                .map((m) => [m, m < newest || today > dayOf(nextMonth(m)) + LATEST ? 'missing' : 'later']);
            }
          : () => months.flatMap((m) => cover.needs[m].filter((n) => n.key === a.key).map((n) => [m, n.why]));
      for (const [month, why] of lacks()) {
        if (why === 'misread') continue; // it is here: another template is needed, not another copy
        want(use.key, month);
        if (why === 'missing' && month < current) missing.push({ key: a.key, month });
      }
    }
  }
  return {
    have,
    missing,
    searches: INSTITUTIONS.filter((i) => wanted.has(i.key)).map((i) => ({
      name: i.name,
      domains: i.domains,
      ranges: ranges(wanted.get(i.key), today),
    })),
  };
}
