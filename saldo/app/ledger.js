// Between the pipeline's book and the rest of Saldo.
import { bankName, kindName, typeName } from './banks.js';

const MONTH = 30;
const ours = (t) => /^(email|ledger):/.test(t.remote ?? '');

/** What you decided about each imported movement, so an update does not undo it. */
function choices(profile) {
  const byKey = new Map();
  const old = new Map();
  const history = new Map((profile.state.mailHistory ?? []).map((h) => [h.key, h]));
  for (const t of profile.transactions) {
    if (t.remote?.startsWith('ledger:')) {
      const mine = {
        ...(t.excluded !== t.auto && { excluded: t.excluded }),
        ...(t.reviewed && { reviewed: true }),
      };
      for (const key of t.keys ?? []) byKey.set(key, mine);
    } else if (t.remote?.startsWith('email:')) {
      // The previous pipeline also excluded on its own. Only what you excluded is kept.
      const h = history.get(t.remote.slice(6));
      const mine = {
        ...(t.excluded && h?.kind === 'purchase' && !h.check && { excluded: true }),
        ...(t.reviewed && { reviewed: true }),
      };
      if (Object.keys(mine).length) old.set(`${t.mail}:${t.date}:${t.amount}`, mine);
    }
  }
  return (m, bank) =>
    Object.assign({}, old.get(`${bank}:${m.day}:${Math.abs(m.amount)}`), ...m.keys.map((k) => byKey.get(k)));
}

/** A new store with the book in it. The one given is not changed. */
export function applyLedger(store, book) {
  const next = structuredClone(store);
  const profile = next.personal;
  const chosen = choices(profile);
  const rows = profile.transactions.filter((t) => !ours(t));
  let id = rows.reduce((max, t) => Math.max(max, t.id), -1) + 1;
  for (const m of book.movements) {
    if (m.currency !== 'CLP') continue; // shown in the account, never added to pesos
    const bank = m.bank ?? m.account.split(':')[0];
    const auto = !m.spending;
    rows.push({
      id: id++,
      remote: `ledger:${m.key}`,
      keys: m.keys,
      mail: bank,
      account: -1,
      cat: 5,
      name:
        m.shop ||
        `${bankName(bank)} · ${m.amount > 0 && m.kind === 'transfer' ? 'Money in' : kindName(m.kind)}`,
      date: m.day,
      amount: Math.abs(m.amount),
      credit: m.amount > 0,
      auto,
      excluded: auto,
      ...chosen(m, bank),
    });
  }
  profile.transactions = rows.sort((a, b) => b.date - a.date || b.id - a.id);
  profile.state.ledger = book;
  // An account found under another name (its number appeared, or its card was renewed) is still the one you chose.
  for (const a of profile.state.accounts)
    if (a.same && a.same !== 'different') a.same = nowCalled(a.same, book);
  return next;
}

function nowCalled(key, book) {
  const keys = new Set(book.accounts.map((a) => a.key));
  if (keys.has(key)) return key;
  if (keys.has(book.moved?.[key])) return book.moved[key];
  const [bank, type, last4] = key.split(':');
  const same = book.accounts.find(
    (a) => last4 && a.bank === bank && a.last4 === last4 && (a.type === 'card') === (type === 'card'),
  );
  return same?.key ?? key;
}

export const accountName = (a) => a.product || `${bankName(a.bank)} ${typeName(a.type).toLowerCase()}`;

/** The state with the accounts found in it, for the payday plan. Unknown balances are left out and counted. */
export function withLedger(state) {
  const found = state.ledger?.accounts ?? [];
  const keys = new Set(found.map((a) => a.key));
  const accounts = state.accounts.filter((a) => !keys.has(a.same));
  let unknown = 0;
  let foreign = 0;
  let worth = 0;
  let unvalued = 0;
  for (const a of found) {
    if (a.type === 'pension') continue; // it cannot be used before retiring, so it is shown apart
    if (a.type === 'investment') {
      if (a.balance === null) unvalued++;
      else worth += a.balance;
      continue;
    }
    if ((a.currency ?? 'CLP') !== 'CLP') {
      foreign += a.balance !== 0;
      continue;
    }
    const name = accountName(a) + (a.last4 ? ` ${a.last4}` : '');
    if (a.type === 'card' || a.type === 'line' || a.type === 'loan') {
      if (a.used === null || a.limit === null) unknown += a.type === 'card';
      else if (a.type === 'card' || a.used > 0) {
        const due = a.due ?? a.as_of + MONTH;
        const billed = Math.min(a.billed ?? a.used, Math.max(a.used, 0));
        const charges = [
          { amount: billed, due },
          { amount: a.used - billed, due: due + MONTH },
        ].filter((c) => c.amount > 0);
        accounts.push({ kind: 'card', name, limit: a.limit, charges, line: a.type === 'line', found: a.key });
      }
    } else if (a.balance === null) unknown++;
    else accounts.push({ kind: 'bank', name, balance: a.balance, found: a.key });
  }
  // While one of them has no value, what you typed as your portfolio stands: it may include it.
  const start = worth && !(unvalued && state.start) ? worth : (state.start ?? 0);
  return { ...state, accounts, start, unknown: unknown + unvalued, foreign };
}

/** Accounts that are worth something without movements of their own to cover a month with. */
export const isValued = (a) => a.type === 'investment' || a.type === 'pension';

/** Whether a statement is one of an account's. An investment company keeps its own name in its statements, and its account goes under the bank. */
export function isOf(statement, account, moved = {}) {
  const bank = statement.bank.startsWith(`${account.bank}-`) ? account.bank : statement.bank;
  const key = [bank, statement.type, statement.last4].join(':');
  return (moved[key] ?? key) === account.key;
}
