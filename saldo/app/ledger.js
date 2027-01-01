// Between the pipeline's book and the rest of Saldo.
import { bankName, typeName } from './banks.js';

const ours = (t) => /^(email|ledger):/.test(t.remote ?? '');

/** A new store with the book in it. The one given is not changed. What you added by hand in an older Saldo stays in the vault. */
export function applyLedger(store, book) {
  const next = structuredClone(store);
  const profile = next.personal;
  profile.transactions = profile.transactions.filter((t) => !ours(t)); // copies of the book, which older versions kept
  profile.state.ledger = book;
  return next;
}

export const accountName = (a) => a.product || `${bankName(a.bank)} ${typeName(a.type).toLowerCase()}`;

/** Accounts that are worth something without movements of their own to cover a month with. */
export const isValued = (a) => a.type === 'investment' || a.type === 'pension';

/** Whether a statement is one of an account's. An investment company keeps its own name in its statements, and its account goes under the bank. */
export function isOf(statement, account, moved = {}) {
  const bank = statement.bank.startsWith(`${account.bank}-`) ? account.bank : statement.bank;
  const key = [bank, statement.type, statement.last4].join(':');
  return (moved[key] ?? key) === account.key;
}
