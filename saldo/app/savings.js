// What you added to your savings each month and what they earned, from statements alone: the accounts, the cards and the investments.
import { isOf } from './ledger.js';
import { converter, isCard, monthOf, wholePurchases } from './report.js';

const MONTHLY = 45; // days between two values of an investment for what it earned to belong to one month
const sum = (list, of) => list.reduce((n, x) => n + of(x), 0);

/**
 * Gives a function of a month: {
 *   net: added + cash + cards · added: put into investments, less what came out · cash: how much your accounts grew
 *   cards: less than zero when you owe more than before · earned: by the investments whose month is known, and interest
 *   investments: [{ key, added, earned (null when unknown), fromBank, items }] · accounts, debts: [{ key, change }]
 * }
 */
export function savingsBy({ ledger }) {
  const { accounts, moved } = ledger;
  const statements = ledger.facts?.statements ?? [];
  const funds = accounts.filter((a) => a.type === 'investment');
  const toPesos = converter(statements);
  const movements = wholePurchases(ledger.movements);
  const pesos = (m) =>
    m.currency === 'CLP' ? m.amount : Math.sign(m.amount) * (toPesos(Math.abs(m.amount), m.day) ?? 0);

  /** The investment a bank's movement went to: the one it names, or the bank's own. */
  const fundOf = (m) =>
    funds.find((a) => m.shop.toLowerCase().includes(a.bank.split('-')[0])) ??
    funds.find((a) => m.account.startsWith(`${a.bank}:`));
  const sent = movements.filter((m) => (m.kind === 'invest' || m.kind === 'divest') && m.currency === 'CLP');

  const told = new Map(
    funds.map((a) => {
      const mine = statements.filter((s) => isOf(s, a, moved)).sort((x, y) => x.end - y.end);
      const monthly = new Map(
        mine
          .filter((s) => s.opening !== null && s.added !== null && s.closing !== null)
          .map((s) => [monthOf(s.end), { added: s.added, earned: s.closing - s.opening - s.added }]),
      );
      const list = mine.filter((s) => s.closing === null && s.rows.length).at(-1);
      const values = mine.filter((s) => s.closing !== null);
      const between = new Map();
      if (list)
        for (const [i, s] of values.entries()) {
          const before = values[i - 1];
          if (!before || s.end - before.end > MONTHLY || s.end > list.end) continue;
          const put = sum(
            list.rows.filter((r) => r.day > before.end && r.day <= s.end),
            (r) => r.amount,
          );
          between.set(monthOf(s.end), s.closing - before.closing - put);
        }
      return [a.key, { monthly, list, between }];
    }),
  );

  function investment(a, month) {
    const { monthly, list, between } = told.get(a.key);
    const statement = monthly.get(month);
    if (statement) return { key: a.key, ...statement, fromBank: false, items: [] };
    const inMonth = (x) => monthOf(x.day) === month;
    const own = (list?.rows ?? []).filter(inMonth).map((r) => ({ day: r.day, shop: '', value: r.amount }));
    // After the last list, and where there is none, your bank still says what it sent.
    const late = sent
      .filter((m) => inMonth(m) && fundOf(m) === a && !(list && m.day <= list.end))
      .map((m) => ({ day: m.day, shop: m.shop, value: -m.amount }));
    const items = [...own, ...late].sort((x, y) => y.day - x.day);
    return {
      key: a.key,
      added: sum(items, (x) => x.value),
      earned: between.get(month) ?? null,
      fromBank: late.length > 0,
      items,
    };
  }

  const cache = new Map();
  return function of(month) {
    if (cache.has(month)) return cache.get(month);
    const here = movements.filter((m) => monthOf(m.day) === month);
    const change = (a) => ({
      key: a.key,
      change: sum(
        here.filter((m) => m.account === a.key),
        pesos,
      ),
    });
    const investments = funds.map((a) => investment(a, month));
    const plain = accounts.filter((a) => a.type !== 'investment');
    const cash = plain.filter((a) => !isCard(a.key) && (a.currency ?? 'CLP') === 'CLP').map(change);
    const debts = plain.filter((a) => isCard(a.key)).map(change);
    const interest = sum(
      here.filter((m) => m.kind === 'interest' && m.amount > 0 && !isCard(m.account)),
      pesos,
    );
    const out = {
      added: sum(investments, (i) => i.added),
      cash: sum(cash, (x) => x.change),
      cards: sum(debts, (x) => x.change),
      earned: interest + sum(investments, (i) => i.earned ?? 0),
      interest,
      investments,
      accounts: cash,
      debts,
    };
    out.net = out.added + out.cash + out.cards;
    cache.set(month, out);
    return out;
  };
}
