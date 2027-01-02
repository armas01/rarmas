// Every peso in one place: what came in and from whom, what was spent and on what, what was invested and where.
// Pure functions. Each level adds up to the one above, for any months.
import { bankName } from './banks.js';
import { plain, shopKey } from './categories.js';
import { isValued } from './ledger.js';
import { monthOf, payerKey, report } from './report.js';
import { savingsBy } from './savings.js';

const LEVELS = ['flow', 'group', 'who'];
const CASH = /\bgiro\b|cajero/;
const ADVANCE = 5; // days a person may pay back before the purchase itself
export const sum = (list) => list.reduce((n, e) => n + e.value, 0);

/** The parts of a path, the largest first: ['spend'] gives categories, ['spend', 'Travel'] shops. */
export function partsOf(list, path) {
  const level = LEVELS[path.length];
  const by = new Map();
  for (const e of list) {
    if (path.some((p, i) => e[LEVELS[i]] !== p)) continue;
    by.set(e[level], (by.get(e[level]) ?? 0) + e.value);
  }
  return [...by]
    .filter(([, value]) => value)
    .map(([name, value]) => ({ name, value, path: [...path, name] }))
    .sort((a, b) => b.value - a.value || (a.name < b.name ? -1 : 1));
}

/** One name for each payer or shop, however each statement prints it: the one seen last. */
function namesBy(rows, keyOf) {
  const seen = new Map();
  for (const r of [...rows].sort((a, b) => a.day - b.day)) seen.set(keyOf(r.shop) || plain(r.shop), r.shop);
  return (shop, without) => seen.get(keyOf(shop) || plain(shop)) || without;
}

/** The person inside what a bank prints: `TRANSF. DE ANA SOTO` is Ana Soto, and so is `Abono por transferencia de ANA SOTO Rut 1-9 desde Banco X`. */
export function personIn(text) {
  let rest = /\b(?:transferencia|transf)\b.*?\s(?:de|a)\s+(.+?)\s+rut\b/i.exec(text ?? '')?.[1] ?? text ?? '';
  const around =
    /^\s*(?:transferencias?|transf|tef|traspaso|abono|cargo|dep[oó]sito|pago|giro|electr[oó]nica|internet|recibida|enviada|(?:de|a) terceros|fondos|desde|para|por|de|a)(?![\p{L}\d])[.:]?\s*/iu;
  for (let next; (next = rest.replace(around, '')) !== rest;) rest = next;
  rest = rest.trim();
  if (!/\p{L}{2}/u.test(rest)) return text ?? '';
  return rest === rest.toUpperCase()
    ? rest.toLowerCase().replace(/(?<!\p{L})\p{L}/gu, (c) => c.toUpperCase())
    : rest;
}

/** Deposits by someone who paid something back, up to what you said they paid. They already lowered what you spent. */
function repaid(received, rows, { deposits = {}, senders = {} }) {
  const said = (d) => d.keys.map((k) => deposits[k]).find(Boolean) ?? senders[payerKey(d.shop)];
  const left = new Map();
  for (const r of rows.filter((x) => x.paidBack > 0 && x.why !== 'payslip' && x.by)) {
    const key = payerKey(r.by);
    const one = left.get(key) ?? left.set(key, { amount: 0, from: Infinity }).get(key);
    one.amount += r.paidBack;
    one.from = Math.min(one.from, r.day - ADVANCE);
  }
  // Marks that name nobody who sent you money may be about any of them.
  const named = (key) =>
    received.some((d) => key.split(' ').every((w) => payerKey(d.shop).split(' ').includes(w)));
  const loose = rows
    .filter((x) => x.paidBack > 0 && x.why !== 'payslip' && !(x.by && named(payerKey(x.by))))
    .map((r) => ({ amount: r.paidBack, from: r.day - ADVANCE }));
  const take = (from, d, most) => {
    const taken = from.from <= d.day ? Math.min(from.amount, most) : 0;
    from.amount -= taken;
    return taken;
  };
  const back = new Set();
  const more = [];
  for (const d of [...received].sort((a, b) => a.day - b.day)) {
    const words = payerKey(d.shop).split(' ');
    const [, one] =
      [...left].find(
        ([key, o]) => key && d.day >= o.from && key.split(' ').every((w) => words.includes(w)),
      ) ?? [];
    if (said(d)) {
      if (said(d) !== 'back') continue;
      back.add(d);
      // What no marked purchase has lowered yet lowers what you spent now.
      let rest = d.amount - (one ? take(one, d, d.amount) : 0);
      for (const x of loose) rest -= take(x, d, rest);
      if (rest) more.push({ deposit: d, value: rest });
      continue;
    }
    if (!one || one.amount < d.amount) continue;
    one.amount -= d.amount;
    back.add(d);
  }
  return { back, more, mine: new Set(received.filter((d) => said(d) === 'mine')) };
}

const fundOf = (shop, account) => {
  const s = plain(shop);
  if (/espp/.test(s)) return 'ESPP shares';
  if (/fintual/.test(s)) return 'Fintual';
  if (/deposito a plazo|\bdap\b/.test(s)) return 'Time deposits';
  return `${bankName(account.split(':')[0])} Inversiones`;
};

/** { list: [{ key, keys, month, day, flow, group, who, value, account, row }], back, mine, whole, savings, ledger } */
export function flowsOf({ ledger, money = {}, today, from }) {
  const whole = report({ ledger, money, today, from });
  const { items, rows, sent, received } = whole;
  const { back, more, mine } = repaid(received, rows, money);
  const shop = namesBy([...rows, ...items.refunds], shopKey);
  const payer = namesBy(received, payerKey);
  const person = namesBy(sent, payerKey);
  const list = [];
  const add = (flow, group, who, e, value = e.value, extra = {}) =>
    value &&
    list.push({
      key: e.key,
      keys: e.keys ?? [e.key],
      month: e.month ?? monthOf(e.day),
      day: e.day,
      flow,
      group,
      who,
      value,
      account: e.account,
      ...extra,
    });

  for (const e of items.pay) add('in', 'Pay', e.who || personIn(e.shop) || 'Your pay', e);
  for (const d of received) {
    if (back.has(d) || mine.has(d)) continue;
    const group = d.kind === 'transfer' ? 'From people' : 'Other deposits';
    add('in', group, personIn(payer(d.shop)) || 'Name not printed', d, d.amount, { deposit: d });
  }
  for (const e of items.interest) add('in', 'Interest', bankName(e.account.split(':')[0]), e);

  for (const r of rows) {
    const group = r.category === 'Fees' ? 'Bank charges' : r.category;
    add('spend', group, shop(r.shop, 'Name not printed'), r, r.own, { row: r });
  }
  for (const e of items.refunds)
    add('spend', e.category, shop(e.shop, 'Name not printed'), e, -e.value, { refund: true });
  for (const r of sent)
    if (CASH.test(plain(r.shop)))
      add('spend', 'Cash taken out', 'Cash machine', r, r.own, { row: r, sent: true });
    else
      add('spend', 'Sent to people', personIn(person(r.shop)) || 'Name not printed', r, r.own, {
        row: r,
        sent: true,
      });
  for (const { deposit: d, value } of more)
    add('spend', 'Paid back to you', personIn(payer(d.shop)) || 'Name not printed', d, -value, {
      deposit: d,
    });
  for (const e of items.fees)
    if (e.gap) add('spend', 'Not itemised', bankName(e.account.split(':')[0]), e);
    else add('spend', 'Bank charges', e.shop || bankName(e.account.split(':')[0]), e);

  for (const e of items.invested)
    add('inv', fundOf(e.shop, e.account), e.value > 0 ? 'Put in' : 'Taken out', e, e.value, { text: e.shop });

  return { list, back: [...back], more, mine: [...mine], whole, ledger, savings: savingsBy({ ledger }) };
}

/**
 * Investing is not spending: it is where savings go. { saved, fromThis: invested out of it, fromBefore: invested out of money you already had, left }
 */
export function saving({ came, spent, invested }) {
  const saved = came - spent;
  const fromThis = invested < 0 ? invested : Math.min(invested, Math.max(0, saved));
  return { saved, fromThis, fromBefore: Math.max(0, invested - fromThis), left: saved - fromThis };
}

/**
 * Where what you kept is. kept = cash + cards + back + moving + rest
 * cash: how much your accounts grew · cards: below zero when you owe more · back: what was paid back in another month than the purchase
 * moving: money between your own things that one of these months does not see whole · rest: what nothing explains
 */
export function explained({ list, back, more, mine, whole, ledger, savings }, months) {
  const inside = list.filter((e) => months.includes(e.month));
  const of = (flow) => sum(inside.filter((e) => e.flow === flow));
  const here = (day) => months.includes(monthOf(day));
  const total = (rows, value) => rows.reduce((n, r) => n + value(r), 0);
  const kept = of('in') - of('spend') - of('inv');
  const each = months.map((m) => savings(m));
  const cash = total(each, (s) => s.cash);
  const cards = total(each, (s) => s.cards);

  const pay = whole.items.pay;
  const wellbeing = total(
    pay.filter((e) => e.wellbeing && months.includes(e.month)),
    (e) => e.value,
  );
  const paidBack =
    total(
      whole.rows.filter((r) => here(r.day)),
      (r) => r.paidBack,
    ) -
    total(
      back.filter((d) => here(d.day)),
      (d) => d.amount,
    ) +
    total(
      more.filter((x) => here(x.deposit.day)),
      (x) => x.value,
    ) +
    wellbeing;

  const deposits = pay.filter((e) => e.account);
  const late = total(deposits, (e) => (months.includes(e.month) ? e.value : 0) - (here(e.day) ? e.value : 0));
  const valued = new Set(ledger.accounts.filter(isValued).map((a) => a.key));
  const seen = ledger.movements.filter((m) => m.currency === 'CLP' && here(m.day) && !valued.has(m.account));
  const own = total(
    seen.filter((m) => m.own && m.kind !== 'invest' && m.kind !== 'divest'),
    (m) => m.amount,
  );
  const paying = total(
    seen.filter((m) => m.kind === 'payment' && !m.own),
    (m) => m.amount,
  );
  const aside = total(
    whole.dismissed.filter((d) => here(d.day)),
    (d) => d.amount ?? 0,
  );
  const yours = total(
    mine.filter((d) => here(d.day)),
    (d) => d.amount,
  );
  const moving = late - own - paying - aside - yours;
  return { kept, cash, cards, back: paidBack, moving, rest: kept - cash - cards - paidBack - moving };
}

const ASK = 0.01; // of what came in: a sender below this is not worth a question
/** Who sent you money that nobody has said what it is, the largest first: { key, name, times, total, last }. */
export function sendersToAsk({ list }, { deposits = {}, senders = {} } = {}) {
  const by = new Map();
  const all = sum(list.filter((e) => e.flow === 'in'));
  for (const e of list) {
    const key = e.deposit && payerKey(e.deposit.shop);
    if (!key || senders[key] || e.keys.some((k) => deposits[k])) continue;
    const one = by.get(key) ?? by.set(key, { key, name: e.who, times: 0, total: 0, last: 0 }).get(key);
    one.times++;
    one.total += e.value;
    one.last = Math.max(one.last, e.day);
  }
  return [...by.values()].filter((s) => s.total >= all * ASK).sort((a, b) => b.total - a.total);
}
