import { addSheet } from './add.js';
import { accountsPage, detail, questions } from './accounts.js';
import { bankName, learn } from './banks.js';
import {
  backUp,
  cloud,
  deviceFile,
  disconnect,
  download,
  hex,
  listBackups,
  listenForLink,
  lockFile,
  readBackup,
  sendLink,
  statementBytes,
} from './cloud.js';
import { h, money, shortDay } from './dom.js';
import { createEngine } from './engine.js';
import { accountName, applyLedger, withLedger, isOf } from './ledger.js';
import {
  charge,
  cycle,
  dayNumber,
  debt,
  dueDates,
  future,
  nextDay,
  reason,
  repay,
  snapshot,
} from './model.js';
import { applyAnswer } from './answers.js';
import { changedSince, closeMonth, todo } from './flow.js';
import { monthPage, todoPage } from './pages.js';
import { paidBackView } from './reimbursed.js';
import { shopKey } from './categories.js';
import { coverage, monthOf, payCandidates, report } from './report.js';
import { createDeep } from './deep.js';
import { USABLE } from './institutions.js';
import { planOf } from './plan.js';
import { savingsBy } from './savings.js';
import { coverageGrid, purchaseSheet } from './spend.js';
import { forgetAccess, openUpdate } from './update.js';
import { Vault } from './vault.js';

if (location.hash === '#pipeline') history.replaceState(null, '', '#accounts');
const $ = (s) => document.querySelector(s);
const escapeText = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const categories = ['Groceries', 'Transport', 'Dining', 'Shopping', 'Bank import', 'From your bank'];
const storageKey = 'saldo.v2';
let saved = null,
  store,
  state,
  recurring,
  transactions,
  today,
  locked = false;
const emptyProfile = () => ({
  state: {
    accounts: [],
    payments: [],
    bills: 0,
    other: 0,
    income: 0,
    reserve: 0,
    days: 14,
    budget: 500000,
    start: 0,
    monthly: 0,
    rate: 5,
    years: 10,
  },
  recurring: [],
  transactions: [],
});
function block(message) {
  locked = true;
  $('#warning').textContent = message;
}
function loadProfile() {
  const selected = store.personal;
  ({ state, recurring, transactions } = selected);
  today = dayNumber();
  learn(state.ledger?.banks);
  state.payday ??= today + state.days;
  state.days = Math.max(1, state.payday - today);
  for (const t of transactions) {
    t.date ??= today - t.age;
    t.age = today - t.date;
  }
}
window.addEventListener('storage', (e) => {
  if (e.key === storageKey || e.key === null) block('Data changed in another tab. Reload before editing.');
});
const sum = (rows) => rows.filter((t) => !t.excluded).reduce((n, t) => n + t.amount, 0);
const period = (days, offset = 0) =>
  sum(transactions.filter((t) => t.age >= offset && t.age < offset + days));
const line = (label, value) => `<div class="row line"><div>${label}</div><b>${value}</b></div>`;
const button = (action, label) => `<button data-action="${action}">${label}</button>`;
const flagged = () =>
  transactions.filter(
    (t) => !t.excluded && !t.credit && !t.reversed && !t.reviewed && reason(t, transactions),
  );
const track = (v, total) =>
  `<div class="track"><div style="width:${Math.min(100, (v / total) * 100)}%;background:${v > total ? '#d77940' : ''}"></div></div>`;
function chart(p) {
  const values = Array.from(
    { length: 8 },
    (_, i) =>
      p.available +
      sum(
        transactions.filter(
          (t) => !t.mail && t.age < 7 - i && (t.due === undefined || t.due < today + state.days),
        ),
      ),
  );
  for (let i = 1; i <= state.days; i++) values.push(p.available - p.pace * i);
  const low = Math.min(...values),
    high = Math.max(low + 1, ...values);
  const y = (v) => 145 - (130 * (v - low)) / (high - low);
  const points = values.map((v, i) => [8 + (544 * i) / (values.length - 1), y(v)]);
  return `<svg viewBox="0 0 560 158" role="img" aria-label="Available cash, past seven days and forecast to payday">
 <path d="M8 15H552 M8 80H552 M8 145H552" stroke="var(--border)"/>

 ${low < 0 && high > 0 ? `<path d="M8 ${y(0)}H552" stroke="var(--amber)" stroke-dasharray="2 4"/><text x="8" y="${y(0) - 4}" fill="var(--amber)" font-size="12">$0</text>` : ''}
 <path d="M${points[7][0]} 0V150" stroke="#96a59c" stroke-dasharray="3 4"/>
 <polyline points="${points.slice(0, 8).join(' ')}" stroke="var(--green)" stroke-width="4" fill="none"/>
 <polyline points="${points.slice(7).join(' ')}" stroke="var(--amber)" stroke-width="4" stroke-dasharray="8 6" fill="none"/>
 ${[0, 7, values.length - 1].map((i) => `<circle cx="${points[i][0]}" cy="${points[i][1]}" r="6" fill="${i > 7 ? 'var(--amber)' : 'var(--green)'}"><title>${money(values[i])}</title></circle>`).join('')}</svg>
 <div class="row"><p>7 days ago</p><p>Today · ${money(p.available)}</p><p>Payday · ${money(p.end)}</p></div>`;
}

function reviews() {
  const items = flagged();
  return (
    `<div class="row"><h2>Review charges</h2><span class="badge">${items.length} open</span></div>
 <p>Possible errors only. Reviewing keeps the expense in your budget.</p>` +
    (items
      .map((t) =>
        line(
          escapeText(t.name) + ' · ' + money(t.amount) + '<p>' + reason(t, transactions) + '</p>',
          button('review-' + t.id, 'Mark reviewed'),
        ),
      )
      .join('') || '<p class="line">No open flags.</p>')
  );
}
function activity() {
  return `<div class="grid"><article><h2>Account activity</h2>
 ${transactions.map((t) => line(escapeText(t.name) + `<p>${t.age ? t.age + 'd ago' : 'Today'} · ${t.mail ? escapeText(bankName(t.mail)) : escapeText(state.accounts[t.account].name)} · ${t.credit ? 'Credit' : t.reversed ? 'Reversed' : t.excluded ? 'Excluded' : categories[t.cat]}${t.reviewed ? ' · Reviewed' : ''}</p>${t.remote && !t.credit && !t.reversed ? button('include-' + t.id, t.excluded ? 'Count as spending' : 'Exclude from spending') : ''}`, (t.credit ? '+' : '') + money(t.amount))).join('')}</article>
 <article>${reviews()}</article></div>`;
}
function invest() {
  return `<div class="grid"><article><h2>Portfolio scenarios</h2><p>Estimated value after ${state.years} years</p>
 ${['Lower', 'Base', 'Higher']
   .map((name, i) => {
     const rate = state.rate + (i - 1) * 5;
     const v = future(state.start, state.monthly, rate, state.years);
     return (
       line(name + ' · ' + rate + '% annually', money(v)) +
       track(v, future(state.start, state.monthly, state.rate + 5, state.years) || 1)
     );
   })
   .join('')}
 ${line('Principal plus deposits', money(state.start + state.monthly * 12 * state.years))}
 </article><article><h2>Assumptions</h2>${line('Est. next month', signed(snapshot(withLedger(state), recurring, transactions).gain))}${line('Starting portfolio', money(state.start))}${line('Monthly deposit', money(state.monthly))}${line('Annual return', state.rate + '%')}
 <div class="line">${button('scenario', 'Change assumptions')}</div></article></div>
 <p>Hypothetical constant returns, five percentage points above and below base. Deposits arrive at month end. Excludes fees, taxes and inflation. Separate from the payday plan.</p>`;
}
const signed = (n) => (n > 0 ? '+' : '') + money(n);
const icon = (path) =>
  `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`;
const paths = [
  'M20 8H5a2 2 0 0 1 0-4h12v4M3 6v12q0 2 2 2h15V8M20 12h-5v4h5',
  'M3 5h18v14H3zM3 10h18M7 15h3',
  'M3 18l6-7 4 3 8-9m-6 0h6v6',
];
const title = (i, name, action) =>
  `<div class="row"><h2><span class="symbol">${icon(paths[i])}</span>${name}</h2><button class="edit" aria-label="Edit ${name}" data-action="${action}">${icon('M4 16L16 4l4 4L8 20H4zM13 7l4 4')}</button></div>`;
function dateLabel(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });
}
function overview() {
  const p = snapshot(withLedger(state), recurring, transactions);
  const spent = period(30);
  const { unknown: missing, foreign, start } = withLedger(state);
  const pending = !p.banks.length && !p.cards.length && !state.other && !start;
  const usage = p.limit ? (p.used / p.limit) * 100 : 0;
  const waves = Array.from(
    { length: 48 },
    (_, i) =>
      `<path d="M0 ${280 + i * 3} C300 ${220 - i * 6} 410 ${480 - i * 6} 700 ${205 - i * 2} S1000 ${260 + i * 4} 1300 ${-100 + i * 6}"/>`,
  ).join('');
  const list = recurring
    .map((b, i) => ({ ...b, i, next: dueDates(b.day, 65)[0] }))
    .sort((a, b) => a.next - b.next);
  return `<div class="hero"><svg class="waves" viewBox="0 0 1300 320" preserveAspectRatio="none" aria-hidden="true" fill="none" stroke="currentColor">${waves}</svg>
 <div class="wrap banner"><div><h1>${pending ? 'Counted purchases · 30 days' : 'Net worth'}</h1><div class="big">${money(pending ? spent : p.worth)}</div>
 ${pending ? '<a href="#accounts" style="color:inherit">Find your accounts to see your net worth ↗</a>' : missing ? `<a href="#accounts" style="color:inherit">${missing} ${missing === 1 ? 'account has' : 'accounts have'} no value yet and ${missing === 1 ? 'is' : 'are'} not included ↗</a>` : foreign ? `<a href="#accounts" style="color:inherit">Your dollars are not included ↗</a>` : ''}
 ${pending ? `<div class="assets"><div>Movements<b>${transactions.length}</b></div></div>` : `<div class="assets"><div>Assets<b>${money(p.worth + p.used)}</b></div><div>Card debt<b>${money(p.used)}</b></div><div>Other assets<b>${money(state.other)}</b></div></div>`}</div>
 <div class="glass"><div class="row"><h2>Left before payday</h2>${button('plan', 'Edit plan')}</div>
 <h3>${pending ? 'Balance needed' : money(p.available)}</h3><div class="row"><span>${pending ? 'Review Accounts' : money(p.daily) + ' / day'}</span><span>${state.days} days · ${dateLabel(state.days)}</span></div></div></div></div>
 <div class="wrap content"><div class="cards">
 <article>${title(0, 'Liquid cash', 'balances')}<h3>${pending ? 'Awaiting balance' : money(p.cash)}</h3>
 <p>${p.banks.length} cash accounts · ${money(state.other)} other assets</p>
 <a class="link" href="#accounts">Manage accounts ↗</a></article>
 <article><h2><span class="symbol">${icon(paths[1])}</span>Credit cards</h2><h3>${!p.cards.length && state.ledger ? 'No limit yet' : money(p.credit) + ' <em>available</em>'}</h3>
 <div class="row sub"><span>${money(p.used)} used</span><b>${usage.toFixed(1)}%</b></div>${track(p.used, p.limit || 1)}
 <a class="link" href="#accounts">${p.cards.filter((c) => !c.line).length} cards${p.cards.some((c) => c.line) ? ' and a credit line' : ''} · ${money(p.limit)} limit ↗</a></article>
 <article>${title(2, 'Investments', 'scenario')}<h3>${!start && state.ledger ? 'No starting value' : money(start)}</h3>
 ${line('Est. monthly gain', `<span class="${p.gain < 0 ? 'warn' : 'good'}">${signed(p.gain)}</span>`)}
 <a class="link" href="#invest">Explore scenarios ↗</a></article></div>
 <div class="grid">
 <article><div class="row"><h2>Cash forecast</h2><span class="badge">${money(Math.abs(p.end))} ${p.end < 0 ? 'short' : 'left'} at payday</span></div>
 <p>Spending ${money(p.pace)} / day over the last week</p>${chart(p)}
 <details><summary>How much is set aside?</summary>
 ${line('Recurring before payday', money(p.upcoming))}${line('Card balance due', money(p.payment))}
 ${line('One-off bills', money(state.bills))}${line('Reserve', money(state.reserve))}
 <p>We deduct these amounts today, then project your recent spending pace until payday. Available credit stays separate.</p></details></article>
 <article><div class="row"><h2>Recurring expenses</h2>${button('new', '＋ Add')}</div>
 <h3>${money(p.fixed)} <em>/ month</em></h3>
 ${list.map((b) => `<button class="bill" data-action="bill-${b.i}"><span>${escapeText(b.name)}<p>${b.next ? dateLabel(b.next) : 'Today'}${b.next < state.days ? ' · Before payday' : ''}</p></span><b>${money(b.amount)}　›</b></button>`).join('')}
 <p>Monthly schedule · Select a bill to edit</p></article>
 <article><div class="row"><h2>Monthly cash flow</h2>${button('budget', 'Edit budget')}</div>
 ${line('Take-home income', money(state.income))}${line('Recurring expenses', money(p.fixed))}
 ${line('Variable spending · last 30 days', money(spent))}
 ${line('Planned investment deposit', money(state.monthly))}
 ${line('Estimated surplus', signed(state.income - p.fixed - spent - state.monthly))}
 <p>Excludes investment gains, reserves and one-off bills. Enter only variable purchases in Activity.</p></article>
 <article>${reviews()}</article>
 <article><h2>Variable spending</h2><p>${money(spent)} of ${money(state.budget)} · rolling 30 days</p>${track(spent, state.budget)}
 ${categories
   .map((c, i) => {
     const n = sum(transactions.filter((t) => t.age < 30 && t.cat === i));
     return line(c, money(n)) + track(n, spent || 1);
   })
   .join('')}</article>
 <article><h2>Spending history</h2>${line('Last 7 days', money(period(7)))}${line('Previous 7 days', money(period(7, 7)))}${line('Last 30 days', money(spent))}${line('Previous 30 days', money(period(30, 30)))}<a class="link" href="#activity">See all purchases ↗</a></article>
 </div></div>`;
}
/** Thirteen months, so that a month can be compared with the same one a year ago. */
const MONTHS = 13;
const firstDay = () => {
  const d = new Date(today * 86400000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - MONTHS + 1, 1) / 86400000;
};
/** The book was made by this version, from statements alone. An older one waits for the next update. */
const VERSION = 10;
const current = () => state.ledger?.version === VERSION;
/** Saves one of your decisions about the money, and shows the figures again. */
async function decide(message, change, key) {
  change((state.money ??= {}));
  await finish(message);
  const row = `[data-key="${window.CSS.escape(key ?? '')}"]`;
  (document.querySelector(`dialog[open] ${row}`) ?? document.querySelector(row))?.focus();
}
function openPurchase(r, sent) {
  const sheet = purchaseSheet(r, {
    sent,
    close: () => sheet.close(),
    save({ category, always, paidBack, by, notSpending, ownTo }) {
      sheet.close();
      decide(
        'Saved',
        (m) => {
          if (ownTo && always) return void ((m.ownTo ??= {})[shopKey(r.shop)] = true);
          if (notSpending || ownTo) return void ((m.notSpending ??= {})[r.key] = true);
          if (paidBack !== null) {
            for (const part of ['paidBack', 'backBy', 'mine', 'owed']) {
              m[part] ??= {};
              for (const k of r.keys) delete m[part][k];
            }
            if (paidBack) m.paidBack[r.key] = paidBack;
            else m.mine[r.key] = true;
            if (paidBack && by) m.backBy[r.key] = by;
          }
          if (!category) return;
          m.category ??= {};
          for (const k of r.keys) delete m.category[k];
          if (always && shopKey(r.shop)) (m.shops ??= {})[shopKey(r.shop)] = category;
          else m.category[r.key] = category;
        },
        r.key,
      );
    },
  });
  sheet.addEventListener('close', () => sheet.remove());
  document.body.append(sheet);
  sheet.showModal();
}
/** What you said you use, of what Saldo can read. Everything, until you say otherwise. */
const uses = () => USABLE.map((u) => u.id).filter((id) => !(state.notUsed ?? []).includes(id));
const unused = (a) => (state.notUsed ?? []).includes(`${a.bank.split('-')[0]}:${a.type}`);
/** Valued only when you ask for its certificates. */
const onDemand = (a) => USABLE.some((u) => u.asked && a.bank === u.key && a.type === u.type);
async function setUse(id, on) {
  state.notUsed = on ? (state.notUsed ?? []).filter((x) => x !== id) : [...(state.notUsed ?? []), id];
  await finish(on ? 'The next update looks for it' : 'No longer looked for');
  $(`[data-use="${id}"]`)?.focus();
}
/** The savings of a month, or of every closed month together. */
function savingsOver(closed) {
  const of = savingsBy({ ledger: state.ledger });
  return (month) => {
    if (month !== 'all') return of(month);
    const each = [...closed].map(of);
    const add = (pick) => each.reduce((n, s) => n + pick(s), 0);
    const join = (list, field) =>
      (each[0]?.[list] ?? []).map(({ key }, i) => ({ key, [field]: add((s) => s[list][i][field]) }));
    return {
      ...Object.fromEntries(
        ['net', 'added', 'cash', 'cards', 'earned', 'interest'].map((k) => [k, add((s) => s[k])]),
      ),
      accounts: join('accounts', 'change'),
      debts: join('debts', 'change'),
      investments: (each[0]?.investments ?? []).map(({ key }, i) => {
        const mine = each.map((s) => s.investments[i]);
        const known = mine.filter((x) => x.earned !== null);
        return {
          key,
          added: add((s) => s.investments[i].added),
          earned: known.length ? known.reduce((n, x) => n + x.earned, 0) : null,
          fromBank: mine.some((x) => x.fromBank),
          items: mine.flatMap((x) => x.items).sort((a, b) => b.day - a.day),
        };
      }),
    };
  };
}
/** Everything the pages are drawn from, worked out once for each drawing. Only closed months are in `report`. */
function figures() {
  const all = { ledger: state.ledger, money: state.money ?? {}, today, from: firstDay(), unused, onDemand };
  const cover = coverage(all);
  return {
    ...all,
    cover,
    every: report(all),
    report: report({ ...all, only: cover.closed }),
    savings: savingsOver(cover.closed),
  };
}
const asked = () =>
  questions({
    ledger: state.ledger,
    manual: state.accounts.map((account, index) => ({ account, index })),
    answerManual,
  });
/** What Saldo needs from you. Accounts added by hand can be one of those found, which only the page knows. */
function needed(now = figures()) {
  const list = todo(now);
  const extra = asked().length > 0 && !list.some((t) => t.kind === 'which');
  return extra ? [...list, { kind: 'which', count: asked().length }] : list;
}
const close = (months) =>
  decide(months.length > 1 ? `${months.length} months closed` : 'Month closed', (m) => {
    const now = figures();
    for (const month of months) Object.assign(m, closeMonth({ ...now, money: m }, month));
  });
const place = { step: '', month: '' };
/** The sheet behind every figure. It asks for the figures again each time it is drawn. */
const deep = createDeep(() => {
  const all = figures();
  const months_ = new Map();
  return {
    report: all.report,
    ledger: state.ledger,
    savings: all.savings,
    onDemand,
    nameOf: (a) => accountName(a) + (a.last4 ? ` ${a.last4}` : ''),
    openAccount,
    of: (month) => months_.get(month) ?? months_.set(month, shownPeriod(all, month)).get(month),
    edit: (r, from, sent) => openPurchase(r, sent === true),
    restore: (r) =>
      decide('Counted again', (m) => {
        if (r.ownTo) delete m.ownTo?.[r.ownTo];
        for (const k of r.keys) delete m.notSpending?.[k];
      }),
    search: searchView,
    paidBack: (shown) =>
      paidBackView({
        report: shown,
        open: (r) => openPurchase(r),
        decisions: all.money,
        removeRule: (rule) => decide('Rule removed', (m) => (m.rules = m.rules.filter((r) => r !== rule))),
      }),
    have: whatYouHave(),
  };
});
/** Opens the account behind a card of the payday plan. One added by hand has no statements to show. */
function openerOf(name, with_) {
  const key = with_.accounts.find((a) => a.kind === 'card' && a.name === name)?.found;
  const account = key && state.ledger.accounts.find((a) => a.key === key);
  return account && ((e) => openAccount(account, e.currentTarget));
}
/** What is in your accounts, invested and owed, each with the accounts that make it. */
function whatYouHave() {
  const with_ = withLedger(state);
  const snap = snapshot(with_, recurring, transactions);
  const found = new Map((state.ledger?.accounts ?? []).map((a) => [a.key, a]));
  const row = (name, value, a) => ({
    name,
    value,
    ...(a && { open: (e) => openAccount(a, e.currentTarget), about: bankName(a.bank) }),
  });
  return [
    {
      kind: 'cash',
      name: 'In your accounts',
      value: snap.cash,
      accounts: with_.accounts
        .filter((a) => a.kind === 'bank' && !a.archived)
        .map((a) => row(a.name, a.balance, found.get(a.found))),
    },
    {
      kind: 'invested',
      name: 'Invested',
      value: with_.start,
      accounts: [...found.values()]
        .filter((a) => a.type === 'investment' && a.balance !== null)
        .map((a) => row(accountName(a), a.balance, a)),
    },
    { kind: 'other', name: 'Other assets', value: with_.other, accounts: [] },
    {
      kind: 'owed',
      name: 'Owed on cards',
      value: -snap.used,
      accounts: with_.accounts
        .filter((a) => a.kind === 'card' && !a.archived)
        .map((a) => row(a.name, -a.charges.reduce((n, c) => n + c.amount, 0), found.get(a.found))),
    },
  ].filter((x) => x.value);
}
function drawMonth(now) {
  const thisMonth = monthOf(today);
  const with_ = withLedger(state);
  const snap = snapshot(with_, recurring, transactions);
  const { cover } = now;
  const closed = [...cover.closed].sort();
  const month =
    place.month === 'all' || cover.known.includes(place.month)
      ? place.month
      : (closed.at(-1) ?? cover.known.at(-2) ?? thisMonth);
  return monthPage({
    now,
    month,
    thisMonth,
    list: needed(now),
    setMonth(value) {
      place.month = value;
      render();
      $('.turn button:not(:disabled)')?.focus();
    },
    close,
    add: addPdfs,
    one: shownPeriod(now, month),
    open: (r) => openPurchase(r),
    deep,
    worth: { total: snap.worth, rows: whatYouHave() },
    unknown: with_.unknown,
    soon: {
      cash: snap.cash,
      days: state.days,
      bills: snap.cards
        .flatMap((c) =>
          c.charges.map((x) => ({
            name: c.name,
            due: x.due,
            amount: x.amount,
            paid: x.paid ?? 0,
            open: openerOf(c.name, with_),
          })),
        )
        .filter((c) => c.due < today + state.days)
        .sort((a, b) => a.due - b.due),
    },
  });
}
function drawTodo(now) {
  const go = (step) => {
    place.step = step;
    render();
    $('.todo h1')?.focus();
  };
  return todoPage({
    now,
    list: needed(now),
    step: place.step,
    go,
    update,
    add: addPdfs,
    close,
    questions: asked(),
    candidates: payCandidates(state.ledger.movements),
    choosePay: (payers) => decide(payers.length ? 'Pay found' : 'Saved', (m) => (m.payers = payers)),
    nameShop: (key, category) =>
      decide(`${category}, from now on`, (m) => ((m.shops ??= {})[key] = category)),
    arrived: (r, yes) =>
      decide(yes ? 'Paid back' : 'Still owed', (m) => {
        if (yes)
          Object.assign(
            m,
            applyAnswer(m, [r], {
              set: [{ key: r.key, keys: r.keys, amount: r.due, by: r.by }],
              mine: [],
              rules: [],
            }),
          );
        else {
          const mine = r.keys.map((k) => m.owed[k]).find(Boolean);
          mine.not = [...(mine.not ?? []), r.arrived.key];
        }
      }),
    review: reviewing(now),
  });
}
/** The same figures for one month, or for all of them. */
function shownPeriod(all, period) {
  if (!period || period === 'all') return all.report;
  const from = Date.parse(`${period}-01T00:00:00Z`) / 86400000;
  let to = from + 27;
  while (monthOf(to + 1) === period) to++;
  return report({ ...all, only: undefined, from, today: Math.min(today, to) });
}
const answering = { says: '', before: null };
/** The ten-at-a-time review of what was paid back. */
function reviewing(now) {
  const { report: whole, money: decisions } = now;
  const change = async (next, says, before) => {
    state.money = next;
    Object.assign(answering, { says, before });
    await finish('Saved');
    ($('#answer') ?? $('.said button'))?.focus();
  };
  return {
    report: whole,
    decisions,
    state: answering,
    open: (r) => openPurchase(r),
    decide(next, answer) {
      const gained = report({ ...now, only: now.cover.closed, money: next });
      const byRule =
        gained.back.rows.filter((r) => r.why === 'rule').length -
        whole.back.rows.filter((r) => r.why === 'rule').length;
      const rule = answer.rules.length
        ? `Rule saved: it covers ${byRule} ${byRule === 1 ? 'purchase' : 'purchases'} so far`
        : '';
      const says = [answer.says, rule, `Paid back in all: ${money(gained.total.paidBack)}`]
        .filter(Boolean)
        .join('. ');
      change(next, `${says}.`, decisions);
    },
    undo: () => change(answering.before, '', null),
  };
}
const SHOWN = 60;
/** Every movement, by name or amount. */
function searchView() {
  const rows = transactions.filter((t) => !t.reversed);
  const list = h('div', { class: 'found-rows' });
  const count = h('p', { class: 'quiet', role: 'status' });
  const plain = (s) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const show = () => {
    const words = plain(input.value.trim());
    const digits = words.replace(/[$.\s]/g, '');
    const hits = rows.filter(
      (t) =>
        !words ||
        plain(t.name).includes(words) ||
        (/^\d+$/.test(digits) && String(t.amount).includes(digits)),
    );
    count.textContent = `${hits.length} ${hits.length === 1 ? 'movement' : 'movements'}${hits.length > SHOWN ? `, the latest ${SHOWN} shown` : ''}`;
    list.replaceChildren(
      ...hits
        .slice(0, SHOWN)
        .map((t) =>
          h(
            'div',
            { class: 'row line' },
            h(
              'span',
              {},
              t.name,
              h(
                'span',
                { class: 'quiet' },
                ` ${shortDay(t.date, true)}${t.mail ? `, ${bankName(t.mail)}` : ''}`,
              ),
            ),
            h('b', {}, `${t.credit ? '+' : ''}${money(t.amount)}`),
          ),
        ),
    );
  };
  const input = h('input', {
    type: 'search',
    id: 'search',
    autocomplete: 'off',
    placeholder: 'A shop, a person or an amount',
    oninput: show,
  });
  show();
  return h(
    'article',
    {},
    h('label', { for: 'search' }, 'Search every movement'),
    input,
    count,
    list,
    h(
      'button',
      { type: 'button', class: 'link', onclick: () => (location.hash = 'activity') },
      'Flagged charges and expenses you added by hand',
    ),
  );
}
const footer =
  '<footer>Encrypted on this device · Chilean pesos · Locks after 10 minutes without use</footer>';
function render() {
  $('#warning').textContent = locked
    ? $('#warning').textContent
    : state.payday <= today
      ? 'Payday reached. Edit your plan to set the next payday. Forecast temporarily uses one day.'
      : '';

  // Spending and what was paid back are behind the figures of This month.
  if (['#reimbursed', '#spending'].includes(location.hash)) history.replaceState(null, '', '#home');
  const now = current() ? figures() : null;
  news = new Set(now ? changedSince(now).map((c) => c.month) : []);
  const needs = now ? needed(now).length : 0;
  $('#needs').hidden = !needs;
  $('#needs').textContent = needs;
  const key = ['invest', 'activity', 'accounts', 'todo', 'upcoming'].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : 'home';
  document
    .querySelectorAll('nav a')
    .forEach((a) =>
      a.classList.toggle(
        'active',
        a.hash === '#' + ({ invest: 'home', upcoming: 'home', activity: 'home' }[key] ?? key),
      ),
    );
  if ((key === 'home' && now) || key === 'todo') {
    const end = h('div');
    end.innerHTML = footer;
    const page = !now
      ? h(
          'div',
          { class: 'wrap content' },
          h('h1', {}, 'To do'),
          h(
            'p',
            {},
            state.ledger
              ? 'Saldo now reads each statement with a template made for it. Update once to work everything out again.'
              : 'Update your accounts first: this page is worked out from your statements.',
          ),
          h('a', { class: 'link', href: '#accounts' }, 'Go to Accounts ↗'),
        )
      : key === 'home'
        ? drawMonth(now)
        : drawTodo(now);
    $('main').replaceChildren(page, end.firstChild);
    return;
  }
  if (key === 'accounts') {
    drawAccounts();
    return;
  }
  $('main').innerHTML =
    (key === 'home' || key === 'upcoming'
      ? overview()
      : `<div class="wrap content"><h1>${key === 'invest' ? 'Investments' : 'Activity'}</h1>${key === 'invest' ? invest() : activity()}</div>`) +
    footer;
}
const fields = {
  plan: [
    ['days', 'Days to payday', 1, 366],
    ['bills', 'One-off bills before payday'],
    ['reserve', 'Cash reserve'],
  ],
  balances: [['other', 'Other assets outside cash and investments']],
  bank: [['balance', 'Current balance', -1e10]],
  card: [
    ['limit', 'Credit limit', 1],
    ['close', 'Closing day', 1, 31],
    ['due', 'Payment day', 1, 31],
  ],
  pay: [['amount', 'Payment amount', 1]],
  budget: [
    ['budget', '30-day variable spending target', 1],
    ['income', 'Monthly take-home pay'],
  ],
  scenario: [
    ['start', 'Portfolio value'],
    ['monthly', 'Monthly deposit'],
    ['rate', 'Annual effective return (%)', -90, 50],
    ['years', 'Years', 1, 50],
  ],
  expense: [['amount', 'Amount', 1]],
  bill: [
    ['amount', 'Monthly amount', 1],
    ['day', 'Day of month', 1, 31],
  ],
};
const heading = {
  plan: 'Payday plan',
  balances: 'Other assets',
  bank: 'Bank account',
  pay: 'Record card payment',
  card: 'Credit card',
  budget: 'Monthly budget',
  scenario: 'Portfolio assumptions',
  expense: 'Add expense',
  bill: 'Recurring expense',
};
let mode, index, timer;
function notify(message) {
  $('#toast').textContent = '✓  ' + message;
  clearTimeout(timer);
  timer = setTimeout(() => ($('#toast').textContent = ''), 2800);
}
/** Your own answers move a month you closed without that being news. Only later bank data is. */
let news = new Set();
function acceptAnswers() {
  if (!state.ledger || !state.money?.closed) return;
  const now = figures();
  for (const { month } of changedSince(now))
    if (!news.has(month)) Object.assign(state.money, closeMonth({ ...now, money: state.money }, month));
}
async function finish(message) {
  acceptAnswers();
  if (!(await save())) {
    $('#editor').close();
    return;
  }
  $('#editor').close();
  render();
  deep.refresh();
  notify(message);
}
document.addEventListener('click', (e) => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (!action || locked) return;
  if (dayNumber() !== today) {
    loadProfile();
    render();
  }
  if (action.startsWith('include-')) {
    const t = transactions.find((t) => t.id === +action.split('-')[1]);
    t.excluded = !t.excluded;
    finish('Spending updated');
    return;
  }
  if (action.startsWith('review-')) {
    transactions.find((t) => t.id === Number(action.split('-')[1])).reviewed = true;
    finish('Charge reviewed');
    return;
  }
  const [kind, id] = action.split('-');
  index = id === undefined ? -1 : Number(id);
  mode = kind === 'new' ? 'bill' : kind;
  const item = state.accounts[index];
  if (mode === 'archive') {
    item.archived = true;
    finish('Account archived');
    return;
  }
  if (mode === 'restore') {
    item.archived = false;
    finish('Account restored');
    return;
  }
  if (mode === 'expense' && !state.accounts.some((a) => !a.archived && !a.remote)) {
    location.hash = 'accounts';
    notify('Add a bank account or card first');
    return;
  }
  const named = ['expense', 'bill', 'bank', 'card'].includes(mode);
  let values =
    mode === 'bill'
      ? recurring[index] || { day: 1 }
      : mode === 'bank' || mode === 'card'
        ? item || { balance: 0, close: 25, due: 10, opening: 0, unbilled: 0 }
        : mode === 'pay'
          ? {
              amount: sum(item.charges.filter((c) => c.close === undefined || c.close < today)) || debt(item),
            }
          : state;
  $('#formTitle').textContent = heading[mode] + (mode === 'pay' ? ' · ' + item.name : '');
  const choices = state.accounts
    .map((a, i) =>
      a.archived || a.remote || (mode === 'pay' && a.kind !== 'bank')
        ? ''
        : `<option value="${i}">${escapeText(a.name)} · ${a.kind === 'bank' ? money(a.balance) : money(a.limit - debt(a)) + ' credit'}</option>`,
    )
    .join('');
  $('#editor form section').innerHTML =
    '<p>Amounts in CLP</p>' +
    (named
      ? `<label>${mode === 'expense' ? 'Merchant' : mode === 'bill' ? 'Bill name' : 'Nickname'}<input required maxlength="50" name="merchant"></label>`
      : '') +
    (mode === 'expense' || mode === 'pay'
      ? `<label>${mode === 'pay' ? 'Pay from' : 'Account'}<select name="account">${choices}</select></label>`
      : '') +
    (mode === 'expense'
      ? `<label>Category<select name="cat">${categories
          .slice(0, 4)
          .map((v, i) => `<option value="${i}">${v}</option>`)
          .join('')}</select></label>`
      : '') +
    currentFields()
      .map(
        ([k, label]) =>
          `<label>${label}<input required name="${k}" inputmode="${k === 'rate' ? 'decimal' : 'numeric'}" value="${Number.isFinite(values[k]) ? values[k] : ''}"></label>`,
      )
      .join('') +
    (mode === 'card'
      ? '<p>Days 1–31. Purchases through closing day are due on the next payment day after closing. Existing balances keep their original dates. Use a nickname only.</p>'
      : mode === 'pay'
        ? '<p>Records an existing payment, oldest balance first. No money is sent.</p>'
        : mode === 'bank'
          ? '<p>Use a nickname only. Do not enter account numbers or credentials.</p>'
          : mode === 'bill'
            ? '<p>Due today counts as unpaid. Short months use their last day.</p>'
            : '') +
    (index >= 0 && mode === 'bill'
      ? '<button type="button" id="remove" class="warn">Remove bill</button>'
      : '');
  if (named) $('[name=merchant]').value = values.name || '';
  if ($('#remove'))
    $('#remove').onclick = () => {
      recurring.splice(index, 1);
      finish('Bill removed');
    };
  $('#editor form [role=alert]').textContent = '';
  $('#editor').showModal();
});
function currentFields() {
  return mode === 'card' && index < 0
    ? [
        ...fields.card,
        ['opening', 'Already billed · due next payment day'],
        ['unbilled', 'Unbilled purchases'],
      ]
    : fields[mode];
}
function readForm(event) {
  const form = $('#editor form'),
    data = new FormData(form),
    result = {};
  const alert = $('#editor form [role=alert]');
  alert.textContent = '';
  form.querySelectorAll('input').forEach((el) => el.removeAttribute('aria-invalid'));
  function fail(k, message) {
    form.elements[k].setAttribute('aria-invalid', 'true');
    alert.textContent = message;
    return null;
  }
  if (data.has('merchant') && !data.get('merchant').trim() && (!event || event.target.name === 'merchant'))
    return fail('merchant', 'Enter a name.');
  for (const [k, label, min = 0, max = 1e10] of currentFields()) {
    let raw = data.get(k).trim();
    if (event && !raw && event.target.name !== k) continue;
    if (k === 'rate') raw = raw.replace(',', '.');
    else if (max > 366) {
      raw = raw.replace(/^\$\s*/, '');
      if (/^-?\d{1,3}([., ])\d{3}(?:\1\d{3})*$/.test(raw)) raw = raw.replace(/[., ]/g, '');
    }
    const valid = k === 'rate' ? /^-?\d+(\.\d{1,2})?$/ : /^-?\d+$/;
    if (!valid.test(raw) || +raw < min || +raw > max)
      return fail(
        k,
        `${label} must be ${k === 'rate' ? 'a number' : 'a whole number'} from ${min.toLocaleString('es-CL')} to ${max.toLocaleString('es-CL')}.`,
      );
    result[k] = Number(raw);
  }
  if (
    ['card', 'bank'].includes(mode) &&
    state.accounts.some(
      (a, i) => i !== index && a.name.toLowerCase() === data.get('merchant').trim().toLowerCase(),
    )
  )
    return fail('merchant', 'Choose a unique nickname.');
  if (mode === 'card') {
    const used = index < 0 ? result.opening + result.unbilled : debt(state.accounts[index]);
    if (used > result.limit) return fail('limit', 'Balance exceeds the credit limit.');
  }
  const account = state.accounts[Number(data.get('account'))];
  if (mode === 'expense' && account.kind === 'card' && result.amount > account.limit - debt(account))
    return fail('amount', 'This exceeds available credit.');
  if (mode === 'pay' && (result.amount > account.balance || result.amount > debt(state.accounts[index])))
    return fail('amount', 'Payment exceeds available cash or the card balance.');
  return result;
}
$('#cancel').onclick = () => $('#editor').close();
$('#editor form').oninput = readForm;
$('#editor form').onsubmit = (e) => {
  e.preventDefault();
  if (dayNumber() !== today) {
    $('#editor').close();
    loadProfile();
    render();
    notify('Date changed. Reopen the form to enter today’s values.');
    return;
  }
  const values = readForm();
  if (!values) return;
  const data = new FormData(e.target);
  if (mode === 'expense') {
    const account = +data.get('account'),
      amount = values.amount;
    const source = state.accounts[account];
    let due;
    if (source.kind === 'card') due = charge(source, amount, today);
    else source.balance -= amount;
    transactions.unshift({
      id: transactions.reduce((max, t) => Math.max(max, t.id), -1) + 1,
      name: data.get('merchant').trim(),
      age: 0,
      date: today,
      due,
      account,
      amount,
      cat: +data.get('cat'),
    });
  } else if (mode === 'bank' || mode === 'card') {
    const { opening, unbilled, ...details } = values;
    const account = { ...details, kind: mode, name: data.get('merchant').trim() };
    if (index >= 0) Object.assign(state.accounts[index], account);
    else {
      if (mode === 'card') {
        account.charges = [];
        if (opening) account.charges.push({ amount: opening, due: nextDay(today, account.due) });
        if (unbilled) charge(account, unbilled, today);
      }
      state.accounts.push(account);
    }
  } else if (mode === 'pay') {
    const bank = +data.get('account');
    repay(state.accounts[bank], state.accounts[index], values.amount);
    state.payments.unshift({ bank, card: index, amount: values.amount, date: today });
  } else if (mode === 'bill') {
    recurring[index < 0 ? recurring.length : index] = { ...values, name: data.get('merchant').trim() };
  } else {
    Object.assign(state, values);
    if (mode === 'plan') state.payday = today + state.days;
  }
  finish(mode === 'expense' ? 'Expense added' : 'Changes saved');
};
function setTheme(dark) {
  document.body.classList.toggle('dark', dark);
  $('#theme').setAttribute('aria-pressed', dark);
  $('#theme').innerHTML = icon(
    dark
      ? 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0'
      : 'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',
  );
}

$('#theme').onclick = () => {
  const toggle = () => {
    store.dark = !document.body.classList.contains('dark');
    setTheme(store.dark);
    save();
  };
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion:reduce)').matches)
    document.startViewTransition(toggle);
  else toggle();
};
window.onhashchange = () => {
  if (session) {
    deep.close();
    render();
    window.scrollTo(0, 0);
  }
};

function manualAccounts() {
  const p = snapshot(state, recurring, transactions);
  const label = (day) =>
    new Date(day * 86400000).toLocaleDateString('en-GB', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  const name = (i) => escapeText(state.accounts[i].name);
  function bankRow(b) {
    const i = state.accounts.indexOf(b);
    return `<div class="line"><div class="row"><b class="row">${manualMark(b, 0)}${name(i)}</b>${money(b.balance)}</div>
   <div class="tools">${b.remote ? 'Fintoc · synced balance' : button('bank-' + i, 'Edit balance')}${!b.remote && b.balance === 0 ? button('archive-' + i, 'Archive') : ''}</div></div>`;
  }
  function cardRow(c) {
    const i = state.accounts.indexOf(c),
      used = debt(c),
      dates = cycle(c, today);
    const charges = [...c.charges].sort((a, b) => a.due - b.due);
    return `<article><div class="row"><h2>${manualMark(c, 1)}${name(i)}</h2>${button('card-' + i, 'Edit card')}</div>
   <h3>${money(c.limit - used)} <em>available</em></h3>
   <p>${money(used)} used of ${money(c.limit)} · ${((used / c.limit) * 100).toFixed(1)}%</p>${track(used, c.limit)}
   ${line('Closes', label(dates.close))}${line('Current cycle due', label(dates.due))}
   <p>Closes on day ${c.close} · Payment on day ${c.due}</p>
   ${charges.map((bucket) => line((bucket.close >= today ? 'Unbilled' : 'Billed') + ' · ' + label(bucket.due) + (bucket.due < today ? ' · Overdue' : bucket.due < today + state.days ? ' · Before payday' : ''), money(bucket.amount))).join('')}
   <div class="line">${used ? (p.banks.some((b) => !b.remote) ? button('pay-' + i, 'Record payment') : 'Add a bank account to record payments.') : button('archive-' + i, 'Archive')}</div></article>`;
  }
  const archived = state.accounts
    .map((a, i) => (a.archived ? line(name(i), button('restore-' + i, 'Restore')) : ''))
    .join('');
  if (!p.banks.length && !p.cards.length && !archived && !state.payments.length)
    return `<div class="tools">${button('bank', '＋ Add an account by hand')}${button('card', '＋ Add a card by hand')}</div>`;
  return `<h2 class="planTitle">Added by hand</h2>
 <div class="grid ledger"><article><div class="row"><h2>Bank accounts</h2>${button('bank', '＋ Add bank')}</div>
 <h3>${money(p.cash) + ' <em>liquid cash</em>'}</h3>
 ${p.banks.map(bankRow).join('') || '<p>Add a bank account or digital wallet.</p>'}</article>
 <article><div class="row"><h2>Credit cards</h2>${button('card', '＋ Add card')}</div>
 <h3>${money(p.credit) + ' <em>available</em>'}</h3>
 ${line('Total outstanding', money(p.used))}${line('Due before payday', money(p.payment))}</article></div>
 <div class="grid ledger">${p.cards.map(cardRow).join('')}</div>
 ${state.payments.length ? `<article><h2>Recorded payments</h2>${state.payments.map((t) => line(name(t.bank) + ' → ' + name(t.card) + '<p>' + label(t.date) + '</p>', money(t.amount))).join('')}</article>` : ''}
 ${archived ? `<details><summary>Archived accounts</summary>${archived}</details>` : ''}`;
}
window.addEventListener('focus', () => {
  if (session && today !== dayNumber() && !$('#editor').open && !updating) {
    loadProfile();
    render();
  }
});

function manualMark(item, type) {
  return `<span class="glyph">${icon(paths[type])}</span>`;
}

// Accounts found in your bank emails.
let updating = null,
  storageProblem = '';
/** What opens your PDFs: your ID number and the passwords you typed. They never leave the vault. */
const secrets = () => [...new Set([state.pdfId, ...(state.secrets ?? [])].filter(Boolean))];
async function addSecret(text) {
  if (secrets().includes(text)) return;
  (state.secrets ??= []).push(text);
  await save();
}
const leftOut = () => state.leftOut ?? [];
async function findDocument(ref) {
  const [id, index] = ref.split(':');
  const before = await hex(id + '#' + index); // how the previous Saldo named the same file
  return state.documents?.find((d) => d.ref === ref || d.ref === before);
}
async function storedBytes(ref) {
  const file = await findDocument(ref);
  return file ? statementBytes(file, session.key).catch(() => null) : null;
}
/** Writes everything at once and reads it back. On any problem the vault stays exactly as it was. */
async function commit(next) {
  const before = saved;
  const run = writes.then(async () => {
    if (locked || !session) throw Error('Saldo was locked. Nothing was changed.');
    const json = await Vault.seal(session, next);
    if (localStorage.getItem(storageKey) !== before || saved !== before)
      throw Error('Saldo changed in another tab. Reload, then update again.');
    const spare = localStorage.getItem(previousKey);
    const write = async () => {
      localStorage.setItem(storageKey, json);
      if (localStorage.getItem(storageKey) !== json) throw Error();
      await Vault.check(session, json);
    };
    try {
      await write().catch(() => {
        // The copy of the previous save takes as much room as the vault itself. It gives way first.
        localStorage.removeItem(previousKey);
        return write();
      });
    } catch {
      localStorage.setItem(storageKey, before);
      if (spare) localStorage.setItem(previousKey, spare);
      throw Error('There is no room left in this browser. Your accounts are as they were.');
    }
    try {
      localStorage.setItem(previousKey, before);
    } catch {
      localStorage.removeItem(previousKey);
    }
    saved = json;
    store = next;
    loadProfile();
  });
  writes = run.then(
    () => true,
    () => false,
  );
  return run;
}
async function saveBook(book, files, byHand = false) {
  learn(book.banks);
  const next = applyLedger(store, book);
  const documents = (next.personal.state.documents ??= []);
  for (const f of files) {
    if (!f.bytes || !f.state || f.state === 'other') continue;
    const known = await findDocument(f.ref);
    const entry = known
      ? documents.find((d) => d.name === known.name)
      : {
          name: crypto.randomUUID() + '.bin',
          from: f.name ?? f.from ?? '',
          date: f.day,
          ...(f.byHand && { byHand: true }),
        };
    if (!known) {
      try {
        await deviceFile(entry.name, await lockFile(session.key, f.bytes));
      } catch {
        throw Error('There is no room left in this browser. Your accounts are as they were.');
      }
      documents.push(entry);
    }
    Object.assign(entry, { ref: f.ref, open: f.state === 'read' });
    if (f.state === 'read') delete entry.problem;
    else entry.problem = f.state;
  }
  if (!byHand) next.personal.state.updated = Date.now();
  await commit(next);
}
/** Whether the PDFs of an email are already here, or it was looked at and had none to read. */
function knownMail(id) {
  const facts = current() ? state.ledger.facts : { others: [], statements: [] };
  return (
    (state.documents ?? []).some((d) => d.ref?.startsWith(`${id}:`)) ||
    facts.others.some((r) => r.startsWith(`${id}:`)) ||
    facts.statements.some((s) => s.ref.startsWith(`${id}:`))
  );
}
/** Whether the book already has what a PDF says. */
function inBook(ref) {
  if (!current()) return false;
  const { statements, payslips, others } = state.ledger.facts;
  return (
    others.includes(ref) ||
    statements.some((s) => s.ref.split('#')[0] === ref) ||
    Object.values(payslips).some((p) => p.refs.includes(ref))
  );
}
function update() {
  if (updating || !session || locked) return;
  const begin = () => {
    updating = openUpdate({
      previous: state.ledger ?? {},
      today: dayNumber(),
      // Saved here and not in the book yet: still locked, or read by an older Saldo.
      waiting: (state.documents ?? [])
        .filter(
          (d) => d.ref && !inBook(d.ref) && !leftOut().some((x) => x.toLowerCase().includes(d.bank || '\n')),
        )
        .map((d) => ({ ref: d.ref, from: d.from ?? '', day: d.date })),
      firstTime:
        !state.ledger && (transactions.length > 0 || state.accounts.length > 0 || !!state.documents?.length),
      secrets,
      addSecret,
      leftOut,
      stored: storedBytes,
      plan: (book) => planOf({ book, uses: uses(), today }),
      knownMail,
      hash: hex,
      known: async (ref) => !!(await findDocument(ref)),
      toFile: (book) =>
        (state.documents ?? [])
          .map((d) => ({ ref: d.ref, statement: book.facts.statements.find((s) => s.ref === d.ref) }))
          .filter((d) => d.statement),
      save: saveBook,
      backup: downloadBackup,
      touch: resetIdle,
      needs: () => (state.ledger ? needed().length : 0),
      summary: (book) => {
        const gaps = book.facts.statements.filter((s) => s.gap).length;
        const end = gaps
          ? `${gaps} ${gaps === 1 ? 'has' : 'have'} an amount their bank does not itemise, shown as its own line.`
          : 'Every statement adds up.';
        return `${book.accounts.length} ${book.accounts.length === 1 ? 'account' : 'accounts'} from ${book.facts.statements.length} statements. ${end}`;
      },
      done() {
        storageProblem = '';
        render();
        if (cloud.user)
          backUp({ store, session, saveStore: save })
            .then(() => notify('Private copy updated'))
            .catch((e) => {
              storageProblem = e.message;
              render();
            });
      },
      closed() {
        updating = null;
        release?.();
        render();
        $('#update')?.focus();
      },
    });
    render();
  };
  let release;
  if (!navigator.locks) return begin();
  // Google's window must open inside this click, so the pop-up starts now and gives way if another tab holds the lock.
  begin();
  navigator.locks.request('saldo-update', { ifAvailable: true }, (lock) => {
    if (!lock) {
      updating?.close();
      notify('An update is already running in another tab');
      return;
    }
    return new Promise((done) => (release = done));
  });
}
function addPdfs() {
  if (updating || !session || locked) return;
  if (state.ledger && !current()) return update(); // everything is read again first
  const engine = createEngine({
    previous: state.ledger ?? {},
    today: dayNumber(),
    secrets,
    leftOut,
  });
  const sheet = addSheet({
    engine,
    addSecret,
    hash: hex,
    today: dayNumber(),
    save: (book, files) => saveBook(book, files, true),
    touch: resetIdle,
    close: () => sheet.close(),
  });
  updating = { close: () => sheet.close() };
  sheet.addEventListener('close', () => {
    engine.stop();
    updating = null;
    sheet.remove();
    render();
    $('#addPdf')?.focus();
  });
  document.body.append(sheet);
  sheet.showModal();
}
/** The way this version works out the book. MADE in run.py says the same. */
const MADE = 10;
/** An earlier version worked the book out differently. The same facts give the new one. */
async function bringUpToDate() {
  if (!current() || state.ledger.made === MADE || updating) return;
  const engine = createEngine({
    previous: state.ledger,
    today: state.ledger.read ?? dayNumber(),
    secrets,
    leftOut,
  });
  notify('Working it out…');
  try {
    await engine.start();
    await commit(applyLedger(store, await engine.finish()));
    notify('Your accounts were worked out again');
  } catch (e) {
    notify(e.message);
  } finally {
    engine.stop();
  }
  render();
}
async function answerManual(index, key) {
  state.accounts[index].same = key;
  await finish(key === 'different' ? 'Kept as two accounts' : 'Counted once');
}
async function downloadStatement(ref) {
  const bytes = await storedBytes(ref.split('#')[0]);
  if (bytes) download(new Blob([bytes], { type: 'application/pdf' }), 'statement.pdf');
  else notify('This PDF is not on this device');
}
function openAccount(account, from) {
  const statements = state.ledger.facts.statements
    .filter((s) => isOf(s, account, state.ledger.moved))
    .sort((a, b) => b.end - a.end);
  let sheet;
  const close = () => sheet.close();
  sheet = detail(account, {
    ledger: state.ledger,
    statements,
    close,
    today,
    download: downloadStatement,
    async leaveOut() {
      const name = bankName(account.bank);
      if (
        !confirm(
          `Leave ${name} out? Its accounts go from every figure, and its next statements are not read.`,
        )
      )
        return;
      sheet.close();
      state.leftOut = [...leftOut(), name];
      const book = structuredClone(state.ledger);
      const gone = book.facts.statements.filter((s) => s.bank === account.bank);
      book.facts.statements = book.facts.statements.filter((s) => s.bank !== account.bank);
      book.facts.others = [...new Set([...book.facts.others, ...gone.map((s) => s.ref.split('#')[0])])];
      state.ledger = { ...book, made: 0 };
      await finish(`${name} left out`);
      bringUpToDate();
    },
  });
  sheet.addEventListener('close', () => {
    sheet.remove();
    from?.focus?.();
  });
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) close();
  });
  const show = () => {
    document.body.append(sheet);
    sheet.showModal();
  };
  const picture = from?.querySelector('.card');
  if (!document.startViewTransition || !picture) return show();
  // The card you pressed becomes the one in the detail.
  picture.style.viewTransitionName = 'card';
  document
    .startViewTransition(() => {
      picture.style.viewTransitionName = '';
      show();
      sheet.querySelector('.card').style.viewTransitionName = 'card';
    })
    .finished.then(() => {
      const c = sheet.querySelector('.card');
      if (c) c.style.viewTransitionName = '';
    });
}
function safePlace() {
  const documents = state.documents ?? [];
  const message = h(
    'p',
    { class: 'quiet', role: 'status' },
    cloud.user
      ? `Connected. ${documents.filter((d) => d.uploaded).length} of ${documents.length} statements copied.`
      : '',
  );
  const say = (e) => {
    message.textContent = e.message ?? e;
  };
  const rut = h('input', {
    type: 'password',
    id: 'rutSaved',
    autocomplete: 'off',
    placeholder: secrets().length ? 'Add another' : '12.345.678-5',
  });
  const email = h('input', { type: 'email', id: 'cloudEmail', autocomplete: 'email' });
  const copies = h('div', { class: 'buttons' });
  const act = (work) => async (e) => {
    e.target.disabled = true;
    try {
      await work();
    } catch (x) {
      say(x);
    } finally {
      e.target.disabled = false;
    }
  };
  return h(
    'details',
    { class: 'safe' },
    h('summary', {}, `Statements and private copy · ${documents.length} saved`),
    h(
      'div',
      { class: 'pair' },
      h(
        'section',
        {},
        h('h3', {}, 'What opens your PDFs'),
        h('label', { for: 'rutSaved' }, 'ID number or password'),
        rut,
        h(
          'p',
          { class: 'quiet' },
          `${secrets().length} saved. They stay in this vault, out of every private copy.`,
        ),
        leftOut().length > 0 &&
          h(
            'p',
            { class: 'quiet' },
            `Left out: ${leftOut().join(', ')}. `,
            h(
              'button',
              {
                type: 'button',
                onclick: act(async () => {
                  state.leftOut = [];
                  if (state.ledger) state.ledger.version = 0; // the next update reads them too
                  await finish('The next update brings them back');
                }),
              },
              'Bring them back',
            ),
          ),
        h(
          'button',
          {
            type: 'button',
            onclick: act(async () => {
              const value = rut.value.trim();
              if (value.length < 4) return say('Enter your ID number or a PDF password.');
              await addSecret(value);
              rut.value = '';
              notify('Saved in your vault');
            }),
          },
          'Save',
        ),
      ),
      h(
        'section',
        {},
        h('h3', {}, 'Private copy'),
        cloud.user
          ? [
              h('p', { class: 'quiet' }, 'Encrypted before it leaves this device. Updated after each run.'),
              h(
                'div',
                { class: 'buttons' },
                h(
                  'button',
                  {
                    type: 'button',
                    onclick: act(async () => {
                      await backUp({ store, session, saveStore: save });
                      say('Copy made and checked.');
                    }),
                  },
                  'Copy now',
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    onclick: act(async () => {
                      copies.replaceChildren(
                        ...(await listBackups()).map((name) =>
                          h(
                            'button',
                            {
                              type: 'button',
                              onclick: act(async () => download(await readBackup(name), name)),
                            },
                            new Date(+name.slice(6, 19)).toLocaleString('en-GB') + ' ↓',
                          ),
                        ),
                      );
                    }),
                  },
                  'Earlier copies',
                ),
              ),
              copies,
            ]
          : [
              h('label', { for: 'cloudEmail' }, 'Owner’s email'),
              email,
              h(
                'p',
                { class: 'quiet' },
                'Optional. You get a sign-in link; open it in this browser and keep this tab open.',
              ),
              h(
                'button',
                {
                  type: 'button',
                  onclick: act(async () => {
                    if (!email.value || !email.reportValidity()) return say('Enter a valid email.');
                    await sendLink(email.value.trim());
                    say('Link sent. Open it in this browser.');
                  }),
                },
                'Send me a link',
              ),
            ],
        message,
      ),
    ),
  );
}
function drawAccounts() {
  const page = accountsPage({
    ledger: current() ? state.ledger : null,
    outdated: !!state.ledger && !current(),
    statements: safePlace(),
    open: openAccount,
    update,
    add: addPdfs,
    coverage: current()
      ? coverageGrid(coverage({ ledger: state.ledger, today, from: firstDay(), unused, onDemand }))
      : null,
    busy: !!updating,
    uses: uses(),
    setUse,
    today,
    storageProblem,
    updatedAt: state.updated
      ? new Date(state.updated).toLocaleString('en-GB', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '',
  });
  const byHand = h('div', { class: 'byhand' });
  byHand.innerHTML = manualAccounts();
  const end = h('div');
  end.innerHTML = footer;
  page.querySelector('.safe').before(byHand);
  $('main').replaceChildren(h('div', { class: 'wrap content' }, page), end.firstChild);
}
listenForLink((problem) => {
  if (!session || locked) return;
  storageProblem = problem?.message ?? '';
  notify(problem ? 'Private storage did not connect' : 'Private storage connected');
  render();
});

let session,
  writes = Promise.resolve(),
  idle,
  restoring = false;
const previousKey = 'saldo.previous';
function save() {
  const copy = structuredClone(store);
  writes = writes.then(async () => {
    if (locked || !session) return false;
    try {
      const json = await Vault.seal(session, copy);
      if (localStorage.getItem(storageKey) !== saved) {
        block('Vault changed in another tab. Reload before editing.');
        return false;
      }
      const spare = localStorage.getItem(previousKey);
      try {
        if (saved) localStorage.setItem(previousKey, saved);
        localStorage.setItem(storageKey, json);
      } catch {
        // Without room for both, the vault matters more than the copy of the previous save.
        localStorage.removeItem(previousKey);
        try {
          localStorage.setItem(storageKey, json);
        } catch (error) {
          if (spare) localStorage.setItem(previousKey, spare);
          throw error;
        }
      }
      saved = json;
      return true;
    } catch {
      block('Save failed. Check browser storage. Your last saved vault is unchanged.');
      return false;
    }
  });
  return writes;
}
function showGate() {
  try {
    if (window.top !== window.self || !crypto.subtle) throw Error();
    saved = localStorage.getItem(storageKey);
    const legacy = localStorage.getItem('saldo.v1');
    const create = !saved && !restoring;
    $('#prompt').textContent = restoring
      ? 'Restore backup'
      : saved
        ? 'Unlock your vault'
        : legacy
          ? 'Protect your ledger'
          : 'Create your vault';
    $('#guidance').textContent = restoring
      ? 'Enter the backup passphrase. Restoring replaces this browser’s ledger.'
      : saved
        ? 'Enter your passphrase to open this browser’s vault.'
        : (legacy ? 'Your local ledger will be encrypted in place. ' : 'This vault lives on this device. ') +
          'Use at least 14 characters. Keep your passphrase and a backup. There is no password recovery.';
    $('#confirmLine').hidden = !create;
    $('#repeat').required = create;
    $('#password').autocomplete = create ? 'new-password' : 'current-password';
    $('#enter').textContent = restoring ? 'Restore' : create ? 'Create encrypted vault' : 'Unlock';
    $('#previous').hidden = !localStorage.getItem(previousKey);
  } catch {
    $('#error').textContent = 'Open directly in a secure browser with storage enabled.';
    $('#enter').disabled = true;
  }
}
$('#file').onchange = () => {
  restoring = $('#file').files.length ? 'file' : false;
  showGate();
};
$('#previous').onclick = () => {
  restoring = 'previous';
  showGate();
};
$('#unlock').onsubmit = async (e) => {
  e.preventDefault();
  const password = $('#password').value;
  const error = $('#error');
  error.textContent = 'Opening…';
  $('#enter').disabled = true;
  try {
    const legacy = localStorage.getItem('saldo.v1');
    if (restoring || saved) {
      const file = $('#file').files[0];
      if (restoring === 'file' && (!file || file.size > 10000000)) throw Error();
      const raw =
        restoring === 'file' ? await file.text() : restoring ? localStorage.getItem(previousKey) : saved;
      const result = await Vault.open(password, raw);
      if (restoring && legacy && !saved) {
        error.textContent = 'Protect your existing ledger before replacing it.';
        session = null;
        return;
      }
      if (
        restoring &&
        (saved || legacy) &&
        !confirm('Replace the current ledger? Download a backup first if you need to keep it.')
      ) {
        error.textContent = 'Restore canceled.';
        return;
      }
      store = result.value;
      session = result.session;
      if (restoring) delete store.pairing;
    } else {
      if (password.length < 14 || password !== $('#repeat').value) {
        error.textContent = 'Use at least 14 characters and match both entries.';
        return;
      }
      session = await Vault.create(password);
      store = legacy
        ? JSON.parse(legacy)
        : {
            active: 'personal',
            personal: emptyProfile(),
          };
    }
    // Older vaults also held invented accounts to try Saldo with.
    delete store.demo;
    store.active = 'personal';
    // Chosen before Saldo could remember it: these wallets were to be left out.
    const mine = store.personal.state;
    if (mine.ledger && mine.ledger.version !== VERSION) mine.leftOut ??= ['Copec Pay', 'Prex'];
    // Mercado Pago was left out until it joined the institutions Saldo reads.
    if (!mine.listed) {
      mine.leftOut = mine.leftOut?.filter((x) => x !== 'Mercado Pago');
      mine.listed = true;
    }
    loadProfile();
    if (!saved || restoring) {
      if (!(await save())) throw Error();
      await Vault.open(password, localStorage.getItem(storageKey));
      if (legacy && legacy === localStorage.getItem('saldo.v1')) localStorage.removeItem('saldo.v1');
    }
    $('#unlock').reset();
    setTheme(store.dark ?? matchMedia('(prefers-color-scheme:dark)').matches);
    render();
    document.body.classList.remove('sealed');
    resetIdle();
    bringUpToDate();
  } catch {
    session = null;
    error.textContent = locked
      ? 'Storage unavailable or changed. Reload and check free space.'
      : 'Could not open vault. Check passphrase and backup.';
  } finally {
    $('#enter').disabled = false;
  }
};
async function downloadBackup() {
  if (!session || locked) return;
  const copy = structuredClone(store);
  delete copy.pairing;
  const text = await Vault.seal(session, copy);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = 'saldo-' + new Date().toISOString().replaceAll(':', '-') + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
$('#backup').onclick = downloadBackup;
async function lockVault() {
  updating?.close();
  $('dialog.sheet')?.close();
  forgetAccess();
  disconnect();
  document.body.classList.add('sealed');
  $('#editor').close();
  await writes;
  session = null;
  location.reload();
}
$('#lock').onclick = lockVault;
function resetIdle() {
  if (!session) return;
  clearTimeout(idle);
  idle = setTimeout(lockVault, 600000);
}
for (const event of ['keydown', 'pointerdown', 'scroll'])
  window.addEventListener(event, resetIdle, { passive: true });
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
showGate();
