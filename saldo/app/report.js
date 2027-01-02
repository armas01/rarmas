// How much of your own money you really spent, on what, and how much of your pay you kept.
// Pure functions over the pipeline's book and your decisions. Every table adds up to the total it shows.
import { bankName, typeName } from './banks.js';
import { isValued } from './ledger.js';
import { categoryOf, CATEGORIES, plain, shopKey } from './categories.js';

export const TOP = 25;
const TOP_OF_MONTH = 5;
const PAY_DELAY = 10; // days after a month ends in which its pay can still arrive
const TERMS = [
  'pay',
  'espp',
  'wellbeing',
  'gross',
  'refunds',
  'paidBack',
  'ownCard',
  'sent',
  'fees',
  'spend',
  'saved',
  'invested',
  'cards',
];

export const monthOf = (day) => new Date(day * 86400000).toISOString().slice(0, 7);
const dayOf = (month, d = 1) => Date.parse(`${month}-${String(d).padStart(2, '0')}T00:00:00Z`) / 86400000;
export function nextMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}
export const isCard = (account) => /:(card|line|loan):/.test(account);
const decided = (m, answers) => m.keys.map((k) => answers?.[k]).find((v) => v !== undefined);

/** A payer's name without the words banks add around it. */
export const payerKey = (s) =>
  plain(s)
    .replace(/\d+/g, ' ')
    .replace(
      /\b(remuneraci?ones|remuneracion|sueldo|abono|deposito|transf\w*|traspaso|pago|por|de|del|desde|a)\b/g,
      ' ',
    )
    .replace(/[^a-z& ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const comesIn = (m) =>
  m.amount > 0 &&
  !m.own &&
  m.currency === 'CLP' &&
  (m.kind === 'credit' || m.kind === 'transfer') &&
  !isCard(m.account);

/** Who might be paying you, the likeliest first. Only you can say which one is your pay. */
export function payCandidates(movements) {
  const by = new Map();
  for (const m of movements.filter(comesIn)) {
    const key = payerKey(m.shop);
    if (!key) continue;
    const c = by.get(key) ?? { key, name: '', times: 0, total: 0, hint: false, last: -Infinity };
    c.times++;
    c.total += m.amount;
    c.hint ||= /remunera|sueldo/.test(plain(m.shop));
    if (m.day > c.last) Object.assign(c, { last: m.day, name: m.shop });
    by.set(key, c);
  }
  return [...by.values()].sort(
    (a, b) => b.hint - a.hint || (b.times > 1) - (a.times > 1) || b.total - a.total,
  );
}

/** The peso value of an amount in cents of a dollar, with the closing rate nearest to that day. */
export function converter(statements) {
  const rates = statements.filter((s) => s.fx).map((s) => [s.end, s.fx]);
  return (cents, day) => {
    if (!rates.length) return null;
    const [, fx] = rates.reduce((a, b) => (Math.abs(b[0] - day) < Math.abs(a[0] - day) ? b : a));
    return Math.round((cents * fx) / 1000); // cents, and a rate in tenths of a peso
  };
}

/** A purchase in instalments shows up once a month with its original date. It counts once, whole. */
export function wholePurchases(movements) {
  const groups = new Map();
  const out = [];
  for (const m of movements) {
    if (m.kind !== 'purchase' || !m.total || m.total === Math.abs(m.amount)) {
      out.push(m);
      continue;
    }
    const id = [m.account, m.day, m.total, plain(m.shop)].join('|');
    const g = groups.get(id) ?? { taken: 0, seen: new Map() };
    const times = (g.seen.get(m.ref) ?? 0) + 1;
    g.seen.set(m.ref, times);
    groups.set(id, g);
    if (times > g.taken) {
      g.taken = times;
      out.push({ ...m, amount: -m.total });
    }
  }
  return out;
}

const zero = () => Object.fromEntries(TERMS.map((t) => [t, 0]));
function close(x) {
  x.ownCard = x.gross - x.refunds - x.paidBack;
  x.spend = x.ownCard + x.sent + x.fees;
  x.saved = x.pay - x.spend;
  x.rate = x.pay > 0 ? x.saved / x.pay : null;
  return x;
}

const OWED_FOR = 120; // days to wait for money someone owes you
const GYM = 'Gym and supplements';
const LOOK_BACK = 60; // days before a payslip's month in which the gym it pays back was paid

/** What was paid back of each purchase: your word first, then your rules, then the wellbeing on your payslips. */
function settle(purchases, money, payslips) {
  const out = new Map();
  for (const p of purchases) {
    const said = decided(p, money.paidBack);
    const rule = (money.rules ?? []).find((r) =>
      r.category ? r.category === p.category : shopKey(p.shop).includes(r.shop),
    );
    if (said > 0)
      out.set(p.key, { amount: Math.min(p.value, said), by: decided(p, money.backBy) ?? '', why: 'you' });
    else if (decided(p, money.owed)) {
      const { amount, by } = decided(p, money.owed);
      out.set(p.key, {
        amount: 0,
        by,
        why: 'owed',
        due: Math.min(p.value, amount),
        not: decided(p, money.owed).not ?? [],
      });
    } else if (decided(p, money.mine)) out.set(p.key, { amount: 0, by: '', why: 'mine' });
    else if (rule) out.set(p.key, { amount: p.value, by: rule.by, why: 'rule' });
  }
  const unmatched = new Map();
  for (const slip of [...payslips].sort((a, b) => (a.month < b.month ? -1 : 1))) {
    let left = slip.wellbeing;
    const end = dayOf(nextMonth(slip.month));
    const gym = purchases
      .filter(
        (p) => p.category === GYM && !out.has(p.key) && p.day < end && p.day >= dayOf(slip.month) - LOOK_BACK,
      )
      .sort((a, b) => b.day - a.day);
    for (const p of gym) {
      if (left <= 0) break;
      const amount = Math.min(left, p.value);
      out.set(p.key, { amount, by: 'Work, on your payslip', why: 'payslip' });
      left -= amount;
    }
    unmatched.set(slip.month, (unmatched.get(slip.month) ?? 0) + left);
  }
  return { back: out, unmatched };
}

/** With `only`, the months to count. `money` holds your decisions: payers, paidBack, backBy, owed, mine, rules, notSpending, ownTo, category, shops, accepted. */
export function report({ ledger, money = {}, today, from = -Infinity, only }) {
  const statements = ledger.facts?.statements ?? [];
  const payslips = Object.values(ledger.facts?.payslips ?? {});
  const dismissed = [];
  const convert = converter(statements);
  const months = new Map();
  const at = (month) =>
    months.get(month) ?? months.set(month, { month, ...zero(), rows: [], days: {} }).get(month);
  const sent = [];
  /** The movements behind the figures that have no purchases of their own. */
  const items = { pay: [], interest: [], invested: [], fees: [], refunds: [], cards: [] };
  const put = (kind, m, value, more) =>
    items[kind].push({
      key: m.key,
      keys: m.keys,
      day: m.day,
      month: monthOf(m.day),
      shop: m.shop,
      account: m.account,
      value,
      ...more,
    });
  const categories = new Map(
    CATEGORIES.map((name) => [name, { name, bought: 0, refunded: 0, paidBack: 0, own: 0 }]),
  );
  let approximate = false;
  let unconverted = 0;

  const issuers = [
    ...new Set(
      [...ledger.movements.map((m) => m.account), ...ledger.accounts.map((a) => a.key)]
        .filter((k) => /:card:/.test(k))
        .map((k) => k.split(':')[0]),
    ),
  ];
  /** Paying a card is never spending: what it bought is in its own statement. Without that statement its purchases are missing, and only this tells. */
  const paysCard = (m) => m.kind === 'payment' && m.amount < 0 && !isCard(m.account);
  const unseen = (m) =>
    !m.own && !issuers.some((b) => m.account.startsWith(`${b}:`) || plain(m.shop).includes(b.split('-')[0]));
  const blind = { total: 0, rows: [] };
  const isPurchase = (m) =>
    m.kind === 'purchase' || (isCard(m.account) && (m.kind === 'fee' || m.kind === 'interest'));
  // What you said of a purchase is kept under the name it has in every statement that prints one of its instalments.
  const whole = wholePurchases(ledger.movements).map((m) => ({ ...m, key: m.keys[0] }));
  // Settled over everything, whatever the period shown, so that one month says the same alone and among others.
  const { back, unmatched } = settle(
    whole
      .filter((m) => isPurchase(m) && !m.own && !decided(m, money.notSpending))
      .map((m) => ({
        key: m.key,
        keys: m.keys,
        day: m.day,
        shop: m.shop,
        category: categoryOf(m, money),
        value: m.currency === 'CLP' ? Math.abs(m.amount) : (convert(Math.abs(m.amount), m.day) ?? 0),
      })),
    money,
    payslips,
  );
  const received = [];
  const paidSlips = new Set();
  const slipFor = (m) =>
    payslips.find(
      (p) =>
        !paidSlips.has(p) &&
        p.net === m.amount &&
        m.day >= dayOf(p.month) &&
        m.day <= dayOf(nextMonth(p.month)) + PAY_DELAY,
    );

  for (const m of whole) {
    if (m.day < from || m.day > today) continue;
    const name = monthOf(m.day);
    const counted = !only || only.has(name);
    if (!counted && !comesIn(m)) continue;
    const ownTo = m.kind === 'transfer' && money.ownTo?.[shopKey(m.shop)] && shopKey(m.shop);
    if (ownTo && !m.own) {
      if (counted)
        dismissed.push({
          key: m.key,
          keys: m.keys,
          day: m.day,
          shop: m.shop,
          account: m.account,
          value: m.currency === 'CLP' ? Math.abs(m.amount) : 0,
          amount: m.currency === 'CLP' ? m.amount : 0,
          ownTo,
        });
      continue;
    }
    const month = counted ? at(name) : null;
    const spent = (value) => {
      const d = new Date(m.day * 86400000).getUTCDate();
      month.days[d] = (month.days[d] ?? 0) + value;
    };
    if (comesIn(m)) {
      const slip = slipFor(m);
      const name = payerKey(m.shop);
      if (slip) paidSlips.add(slip);
      if (slip || (name && money.payers?.some((p) => name.includes(p)))) {
        const of = slip?.month ?? monthOf(m.day);
        if (!only || only.has(of)) {
          at(of).pay += m.amount;
          put('pay', m, m.amount, { month: of, who: slip?.employer });
        }
      } else
        received.push({
          key: m.key,
          keys: m.keys,
          day: m.day,
          shop: m.shop,
          account: m.account,
          amount: m.amount,
          kind: m.kind,
        });
      continue;
    }
    if (paysCard(m)) {
      if (m.currency !== 'CLP') continue;
      month.cards -= m.amount;
      put('cards', m, -m.amount);
      if (unseen(m)) {
        blind.total -= m.amount;
        blind.rows.push({ key: m.key, day: m.day, shop: m.shop, account: m.account, value: -m.amount });
      }
      continue;
    }
    if (m.kind === 'invest' || m.kind === 'divest') {
      month.invested -= m.amount;
      put('invested', m, -m.amount);
      continue;
    }
    const purchase = isPurchase(m);
    const out = decided(m, money.notSpending);
    if (m.own) continue;
    if (out) {
      dismissed.push({
        key: m.key,
        keys: m.keys,
        day: m.day,
        shop: m.shop,
        account: m.account,
        value: m.currency === 'CLP' ? Math.abs(m.amount) : 0,
        amount: m.currency === 'CLP' ? m.amount : 0,
      });
      continue;
    }
    let value = Math.abs(m.amount);
    if (m.currency !== 'CLP' && (purchase || m.kind === 'refund' || m.kind === 'gap')) {
      const pesos = m.currency === 'USD' ? convert(value, m.day) : null;
      if (pesos === null) {
        unconverted += value;
        continue;
      }
      approximate = true;
      value = pesos;
    } else if (m.currency !== 'CLP') continue;

    if (m.kind === 'gap') {
      // What the statement does not itemise, so that the month still adds up to it.
      const gap = m.amount < 0 ? value : -value;
      month.fees += gap;
      put('fees', m, gap, { gap: true });
      spent(gap);
    } else if (purchase) {
      const name = categoryOf(m, money);
      const settled = back.get(m.key);
      const paid = settled?.amount ?? 0;
      month.gross += value;
      month.paidBack += paid;
      spent(value - paid);
      month.rows.push({
        key: m.key,
        keys: m.keys,
        day: m.day,
        shop: m.shop,
        account: m.account,
        category: name,
        bought: value,
        paidBack: paid,
        by: settled?.by ?? '',
        why: settled?.why ?? '',
        due: settled?.due ?? 0,
        not: settled?.not ?? [],
        own: value - paid,
        dollars: m.currency === 'CLP' ? 0 : Math.abs(m.amount),
        receipt: m.receipt ?? null,
      });
      const c = categories.get(name) ?? categories.get('Unclear');
      c.bought += value;
      c.paidBack += paid;
    } else if (m.kind === 'refund' && m.amount > 0) {
      month.refunds += value;
      const category = categoryOf({ ...m, kind: 'purchase' }, money);
      put('refunds', m, value, { category });
      spent(-value);
      categories.get(category).refunded += value;
    } else if (m.kind === 'fee' || m.kind === 'interest') {
      if (m.amount >= 0) {
        if (m.kind === 'interest' && !isCard(m.account)) put('interest', m, m.amount);
        continue;
      }
      month.fees += value;
      put('fees', m, value);
      spent(value);
    } else if (m.kind === 'transfer' && m.amount < 0 && !m.other) {
      month.sent += value;
      spent(value);
      sent.push({ key: m.key, keys: m.keys, day: m.day, shop: m.shop, account: m.account, own: value });
    }
  }

  // ESPP never reaches the bank, and wellbeing arrives inside the pay without being pay.
  for (const p of payslips) {
    const month = months.get(p.month);
    if (!month?.pay || dayOf(p.month) < from) continue;
    month.espp += p.espp;
    month.wellbeing += p.wellbeing;
    month.pay += p.espp - p.wellbeing;
    month.invested += p.espp;
    const day = dayOf(nextMonth(p.month)) - 1;
    const slip = (kind, shop, value, more) =>
      value &&
      items[kind].push({ key: `${p.month}:${shop}`, day, month: p.month, shop, account: '', value, ...more });
    slip('pay', 'ESPP, before your pay reached the bank', p.espp, { who: 'ESPP shares' });
    slip('pay', 'Wellbeing, paid back with your pay', -p.wellbeing, { who: p.employer, wellbeing: true });
    slip('invested', 'ESPP, from your payslip', p.espp);
  }

  const byCost = (a, b) => b.own - a.own || b.day - a.day || (a.key < b.key ? -1 : 1);
  const list = [...months.values()]
    .filter((x) => TERMS.some((t) => x[t]) || x.rows.length)
    .sort((a, b) => (a.month < b.month ? 1 : -1));
  const total = zero();
  for (const x of list) {
    close(x);
    x.rows.sort(byCost);
    x.top = x.rows.filter((r) => r.own > 0).slice(0, TOP_OF_MONTH);
    x.others = x.ownCard + x.refunds - x.top.reduce((n, r) => n + r.own, 0);
    for (const t of TERMS) total[t] += x[t];
  }
  close(total);
  const all = list
    .flatMap((x) => x.rows)
    .filter((r) => r.own > 0)
    .sort(byCost);
  const rest = { count: Math.max(0, all.length - TOP), own: 0, categories: [] };
  const left = new Map();
  for (const r of all.slice(TOP)) {
    rest.own += r.own;
    left.set(r.category, (left.get(r.category) ?? 0) + r.own);
  }
  rest.categories = [...left].map(([name, own]) => ({ name, own })).sort((a, b) => b.own - a.own);
  for (const c of categories.values()) c.own = c.bought - c.refunded - c.paidBack;

  const everything = list.flatMap((x) => x.rows);
  const people = new Map();
  for (const r of everything.filter((x) => x.paidBack > 0)) {
    const key = plain(r.by);
    const p = people.get(key) ?? people.set(key, { name: r.by, amount: 0, times: 0 }).get(key);
    p.amount += r.paidBack;
    p.times++;
  }

  // Money that arrived after a purchase someone owes you, for the same amount. One deposit answers for one purchase.
  const free = [...received].sort((a, b) => a.day - b.day);
  const owed = everything
    .filter((r) => r.due > 0)
    .sort((a, b) => a.day - b.day)
    .map((r) => {
      const at = free.findIndex(
        (d) => !r.not.includes(d.key) && d.amount === r.due && d.day >= r.day && d.day <= r.day + OWED_FOR,
      );
      return { ...r, arrived: at < 0 ? null : free.splice(at, 1)[0] };
    });

  for (const list of Object.values(items)) list.sort((a, b) => b.day - a.day);
  return {
    items,
    blind,
    owed: { rows: owed, total: owed.reduce((n, r) => n + r.due, 0) },
    back: {
      rows: everything.filter((r) => r.paidBack > 0).sort((a, b) => b.paidBack - a.paidBack || b.day - a.day),
      people: [...people.values()].sort((a, b) => b.amount - a.amount),
      unmatched: [...unmatched].reduce((n, [month, left]) => n + (months.has(month) ? left : 0), 0),
    },
    /** Purchases you have not said anything about, the dearest first. */
    open: everything.filter((r) => !r.why && r.category !== 'Fees').sort(byCost),
    rows: everything,
    received: received.sort((a, b) => b.amount - a.amount),
    months: list,
    total,
    top: all.slice(0, TOP),
    rest,
    categories: [...categories.values()].filter((c) => c.bought || c.refunded).sort((a, b) => b.own - a.own),
    sent: sent.sort(byCost),
    dismissed,
    approximate,
    unconverted,
  };
}

const MEETS = 3; // days that may lie between the end of one statement and the start of the next
const ONE = 33; // days in the period of one statement
const LATE = 45; // days after the last statement in which the next one is still on its way
const ENDED = 75; // and after which the account is taken as no longer in use
const FORGOTTEN = 200; // the same for one whose statements you bring yourself: silence may only mean you forgot
const NEXT = 35; // days after one statement in which the next one surely exists
/** Added by hand or left in Drive: named by its content, and not by the email it came in. */
const broughtByHand = (s) => (s.ref ?? '').split(':')[0].length === 24;
const firstOf = (month) => dayOf(month);
const lastOf = (month) => dayOf(nextMonth(month)) - 1;

/** The days an account's statements tell about, as [first, last]. A gap in which the balance did not move held nothing. */
function told(mine) {
  const spans = [];
  let before = null;
  for (const s of [...mine].sort((a, b) => a.end - b.end)) {
    const start = s.start ?? s.end - 30;
    const last = spans.at(-1);
    const still = before?.closing != null && s.opening != null && before.closing === s.opening;
    // A card that billed nothing sends no statement. The next one says so.
    const nothing = s.type === 'card' && s.opening === 0 && start - last?.[1] - 1 <= ONE;
    if (last && (start - last[1] - 1 <= MEETS || still || nothing)) last[1] = Math.max(last[1], s.end);
    else spans.push([start, s.end]);
    before = s;
  }
  return spans;
}

/**
 * What the statements cover. For each account and month: found, part, empty (no movements), missing, misread (found, but its figures could not be used), later (not issued yet) or none. A month is closed once every account in use is known up to its last day, or you close it. `unused(account)`: you said you no longer use it, so nothing more is expected. `onDemand(account)`: its value comes only when you ask for it.
 */
export function coverage({ ledger, money = {}, today, from, unused = () => false, onDemand = () => false }) {
  const months = [];
  for (let m = monthOf(from); m <= monthOf(today); m = nextMonth(m)) months.push(m);
  const moved = ledger.moved ?? {};
  const group = (list) => {
    const out = new Map();
    for (const s of list) {
      const key = [s.bank, s.type, s.last4].join(':');
      const k = moved[key] ?? key;
      out.set(k, [...(out.get(k) ?? []), s]);
    }
    return out;
  };
  const byAccount = group(ledger.facts?.statements ?? []);
  const misreadBy = group(Object.values(ledger.facts?.misread ?? {}));
  const earliest = Math.min(
    ...[...byAccount.values()]
      .flat()
      .filter((s) => !isValued(s)) // a list of deposits goes back years
      .map((s) => s.start ?? s.end - 30),
  );
  const needs = Object.fromEntries(months.map((m) => [m, []]));
  const gaps = [];
  /** Statements that come by no email and should be out by now: { name, last4, bank, since }. */
  const bring = [];
  const seen = new Set();
  let missing = 0;
  let misread = 0;
  const rows = ledger.accounts
    .filter((a) => !isValued(a))
    .map((a) => {
      const mine = byAccount.get(a.key) ?? [];
      const who = {
        key: a.key,
        name: a.product || `${bankName(a.bank)} ${typeName(a.type).toLowerCase()}`,
        last4: a.last4,
      };
      const spans = told(mine);
      const wrong = misreadBy.get(a.key) ?? [];
      const withWrong = told([...mine, ...wrong]);
      const first = spans[0]?.[0] ?? Infinity;
      const last = Math.max(...mine.map((s) => s.end));
      const final = mine.find((s) => s.end === last);
      const byHand = !!final && broughtByHand(final);
      const over =
        !!final &&
        (unused(a) ||
          today > last + (byHand ? FORGOTTEN : (final.closing ?? final.used) === 0 ? LATE : ENDED));
      const lacks = (month) => {
        const [start, end] = [firstOf(month), lastOf(month)];
        if (!mine.length || end < first) return '';
        // Where reading starts, the days before belong to a statement nobody read. An account found later is new.
        if (first > start + MEETS && first <= earliest + LATE) return 'before';
        if (spans.some(([x, y]) => x <= Math.max(start, first) && y >= end)) return '';
        if (over && Math.max(start, last) >= last && spans.at(-1)[0] <= Math.max(start, first)) return '';
        const covered = wrong.length && withWrong.some(([x, y]) => x <= Math.max(start, first) && y >= end);
        if (covered || wrong.some((s) => monthOf(s.end) === month)) return 'misread';
        return end > last && today <= last + LATE ? 'later' : 'missing';
      };
      const cells = months.map((month) => {
        const why = lacks(month);
        if (!why && mine.length && lastOf(month) >= first) seen.add(month);
        if (why) needs[month].push({ ...who, why });
        const here = mine.filter((s) => monthOf(s.end) === month);
        if (here.length) return here.some((s) => s.rows.length) ? 'found' : 'empty';
        if (!mine.length || (over && month > monthOf(last)) || (lastOf(month) < first && !why)) return 'none';
        if (why === 'before') return 'none';
        if (!why) return 'empty';
        return why;
      });
      const open = (why) =>
        months.filter((m) => m < monthOf(today) && needs[m].some((n) => n.key === a.key && n.why === why));
      // A statement is asked for under the month it closes in. Only when each month has one, and days are still uncovered, is it the month itself.
      let lost = months.filter((m, i) => cells[i] === 'missing' && m < monthOf(today));
      if (!lost.length && (lost = open('missing')).length)
        for (const m of lost) cells[months.indexOf(m)] = 'part';
      missing += lost.length;
      misread += wrong.length;
      if (lost.length) gaps.push({ ...who, months: lost, ...(byHand && { byHand, bank: a.bank }) });
      else if (byHand && !over && today >= last + NEXT && !wrong.some((s) => s.end > last))
        bring.push({ ...who, bank: a.bank, since: last });
      return { ...who, cells };
    });
  for (const a of ledger.accounts)
    if (a.type === 'investment' && onDemand(a) && !unused(a) && a.as_of && today >= a.as_of + NEXT)
      bring.push({
        key: a.key,
        name: a.product || bankName(a.bank),
        last4: '',
        bank: a.bank,
        since: a.as_of,
        ask: true,
      });
  const closed = new Set(
    months.filter(
      (m) => m < monthOf(today) && ((seen.has(m) && !needs[m].length) || money.closed?.[m] !== undefined),
    ),
  );
  /** From the first month anything is known about. */
  const known = months.slice(
    months.findIndex((m) => closed.has(m) || needs[m].some((n) => n.why !== 'before')),
  );
  return { months, known, rows, missing, misread, needs, gaps, bring, closed };
}
