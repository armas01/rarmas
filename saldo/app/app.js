import { addSheet } from './add.js';
import { accountPage } from './accountpage.js';
import { accountsPage } from './accounts.js';
import { applyAnswer } from './answers.js';
import { bankName, learn } from './banks.js';
import { shopKey } from './categories.js';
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
import { dollars, h, money, shortDay } from './dom.js';
import { createEngine } from './engine.js';
import { changedSince, closeMonth, todo } from './flow.js';
import { flowsOf, personIn, sendersToAsk } from './flows.js';
import { completeness } from './insights.js';
import { USABLE } from './institutions.js';
import { applyLedger, isOf } from './ledger.js';
import { move, places, still } from './measure.js';
import { FLOWS, insidePage, savedPage, moneyPage, counted } from './moneypage.js';
import { SENT, shopsView, todoPage } from './pages.js';
import { UNITS, spanOf, stepped, titleOf } from './periods.js';
import { planOf } from './plan.js';
import { paidBackView } from './reimbursed.js';
import { coverage, monthOf, payCandidates, payerKey, report } from './report.js';
import { inShort, settled, toLookFor, withReceipts } from './receipts.js';
import { coverageGrid, depositSheet, plural, purchaseSheet } from './spend.js';
import { forgetAccess, openUpdate } from './update.js';
import { Vault } from './vault.js';

const $ = (s) => document.querySelector(s);
const storageKey = 'saldo.v2';
const dayNumber = (d = new Date()) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
let saved = null,
  store,
  state,
  today,
  locked = false;
/** The lists are from an older Saldo, which kept what was typed by hand. They stay in the vault. */
const emptyProfile = () => ({ state: { accounts: [], payments: [] }, recurring: [], transactions: [] });
function block(message) {
  locked = true;
  $('#warning').textContent = message;
}
function loadProfile() {
  ({ state } = store.personal);
  today = dayNumber();
  learn(state.ledger?.banks);
}
window.addEventListener('storage', (e) => {
  if (e.key === storageKey || e.key === null) block('Data changed in another tab. Reload before editing.');
});
const icon = (path) =>
  `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`;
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
/** What a deposit was: money for you, yours already, your pay, or someone paying you back. */
function openDeposit(e) {
  const d = e.deposit;
  const key = payerKey(d.shop);
  const kept = state.money ?? {};
  const was = e.keys.map((k) => kept.deposits?.[k]).find(Boolean) ?? kept.senders?.[key] ?? 'in';
  const sheet = depositSheet(d, {
    name: e.who ?? (personIn(d.shop) || 'Name not printed'),
    kinds: SENT,
    now: was,
    close: () => sheet.close(),
    save({ as, always }) {
      sheet.close();
      decide('Saved', (m) => sayDeposit(m, { keys: e.keys, key, as, always }), e.key);
    },
  });
  sheet.addEventListener('close', () => sheet.remove());
  document.body.append(sheet);
  sheet.showModal();
}
function sayDeposit(m, { keys = [], key, as, always }) {
  for (const k of keys) delete m.deposits?.[k];
  if (always && m.senders) delete m.senders[key];
  if (as === 'pay') {
    m.payers = [...new Set([...(m.payers ?? []), key])];
    return;
  }
  if (always && key) (m.senders ??= {})[key] = as;
  else for (const k of keys) (m.deposits ??= {})[k] = as;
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
/** Everything the pages are drawn from, worked out once for each drawing. */
function figures() {
  const ledger = {
    ...state.ledger,
    movements: withReceipts(state.ledger.movements, state.receipts?.found),
  };
  const all = { ledger, money: state.money ?? {}, today, from: firstDay(), unused, onDemand };
  const cover = coverage(all);
  const flows = flowsOf(all);
  const closed = [...cover.closed].sort();
  const gaps = Object.fromEntries(
    closed.filter((m) => all.money.closed?.[m] !== undefined && cover.needs[m]?.length).map((m) => [m, true]),
  );
  return {
    ...all,
    cover,
    flows,
    data: { list: flows.list, closed, known: cover.known, gaps },
    every: flows.whole,
    report: report({ ...all, only: cover.closed }),
    senders: sendersToAsk(flows, all.money),
  };
}
const needed = (now = figures()) => todo(now);
const close = (months) =>
  decide(months.length > 1 ? `${months.length} months closed` : 'Month closed', (m) => {
    const now = figures();
    for (const month of months) Object.assign(m, closeMonth({ ...now, money: m }, month));
  });

// Where you are. The address says it, so Back and a reload come to the same place.
const at = { page: 'money', month: '', unit: 'M', path: [], account: '' };
const showing = { step: '', all: false };
function readPlace() {
  const [page, ...rest] = location.hash.slice(1).split('/').map(decodeURIComponent);
  Object.assign(at, {
    page: ['accounts', 'todo', 'search'].includes(page) ? page : 'money',
    path: [],
    account: '',
  });
  if (at.page === 'accounts') at.account = rest.shift() ?? '';
  if (at.page === 'todo' || at.page === 'search') return;
  const [month, unit, ...path] = rest;
  if (/^\d{4}-\d\d$/.test(month)) at.month = month;
  if (unit in UNITS) at.unit = unit;
  if (at.page === 'money') at.path = path;
}
function address() {
  const period = [at.month, at.unit];
  const parts = at.page === 'money' ? ['money', ...(at.month ? period : []), ...at.path] : [at.page];
  if (at.page === 'accounts' && at.account) parts.push(at.account, ...period);
  return `#${parts.map(encodeURIComponent).join('/')}`;
}
const TWICE = 600; // ms
let pressed = 0;
/** The second click of a double click is the same wish, and not one for what has just opened. */
document.addEventListener(
  'click',
  (e) => {
    if (e.detail < 2 || Date.now() - pressed > TWICE) return;
    e.stopPropagation();
    e.preventDefault();
  },
  true,
);
/** Every way to another page, part, period or account. One click or a double click do the same. */
function go(patch, from) {
  pressed = Date.now();
  const was = { ...at, path: [...at.path] };
  const before = places($('main'));
  Object.assign(at, patch);
  if ('path' in patch || 'account' in patch || 'page' in patch) showing.all = false;
  const moved = was.page !== at.page || was.account !== at.account || was.path.join() !== at.path.join();
  // Another period is the same place.
  history[moved ? 'pushState' : 'replaceState'](null, '', address());
  render();
  if (at.page === 'money' && was.page === 'money')
    move($('main'), before, { from: was.path, to: at.path, pressed: from?.place });
  if (moved) {
    window.scrollTo(0, 0);
    $('main').focus({ preventScroll: true });
  }
}
const parent = () =>
  at.page === 'money' && at.path.length
    ? { path: at.path.slice(0, -1) }
    : at.page === 'accounts' && at.account
      ? { account: '' }
      : at.page !== 'money'
        ? { page: 'money', path: [], account: '' }
        : null;
window.onpopstate = () => {
  if (!session) return;
  document.querySelectorAll('dialog.sheet[open]').forEach((d) => d.close());
  const was = { page: at.page, path: [...at.path] };
  const before = places($('main'));
  readPlace();
  showing.all = false;
  render();
  if (at.page === 'money' && was.page === 'money') move($('main'), before, { from: was.path, to: at.path });
};
document.addEventListener('click', (e) => {
  const link = e.target.closest?.('a[href^="#"]');
  if (!link || !session || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  const [page] = link.getAttribute('href').slice(1).split('/');
  go({ page, path: [], account: '' });
});
window.addEventListener('keydown', (e) => {
  if (!session || document.querySelector('dialog[open]') || e.target.matches?.('input, select, textarea'))
    return;
  if (e.key === 'Escape' && parent()) go(parent());
  if (e.key === '/') {
    e.preventDefault();
    go({ page: 'search', path: [], account: '' });
  }
});

/** Up one level, to the bigger picture of the period you are looking at. */
const backButton = () => {
  const up = parent();
  if (!up) return false;
  const name = up.path?.length
    ? up.path.length > 1
      ? up.path.at(-1)
      : FLOWS[up.path[0]]
    : up.page || at.page === 'money'
      ? 'Money'
      : 'Accounts';
  return h(
    'button',
    { type: 'button', class: 'back', onclick: () => go(parent()) },
    h('span', { 'aria-hidden': 'true' }, '‹'),
    ` Back to ${name}`,
  );
};
function periodBar(now) {
  const { known } = now.data;
  const step = (n) => {
    const to = spanOf(stepped(at.month, at.unit, n), at.unit).filter((m) => known.includes(m));
    return h(
      'button',
      {
        type: 'button',
        class: 'step',
        'aria-label': n < 0 ? 'Earlier' : 'Later',
        disabled: !to.length,
        onclick: () => go({ month: to.at(-1) }),
      },
      n < 0 ? '←' : '→',
    );
  };
  const [strong, rest] = completeness(now.data, at);
  const open = spanOf(at.month, at.unit).filter(
    (m) => known.includes(m) && !now.data.closed.includes(m) && m < monthOf(today),
  );
  return h(
    'div',
    { class: 'period' },
    backButton(),
    h('div', { class: 'when' }, step(-1), h('p', { class: 'title' }, titleOf(at.month, at.unit)), step(1)),
    h(
      'div',
      { class: 'units', role: 'radiogroup', 'aria-label': 'Period' },
      h('i', { style: `transform:translateX(${Object.keys(UNITS).indexOf(at.unit) * 100}%)` }),
      Object.entries(UNITS).map(([unit, name]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': String(unit === at.unit),
            onclick: () => go({ unit }),
          },
          name,
        ),
      ),
    ),
    h('p', { class: 'status' }, strong && h('b', {}, `${strong} `), rest),
    open.length > 0 && openMonths(now, open),
  );
}
const WHY = {
  missing: 'its statement is missing',
  misread: 'its statement was found, but Saldo misread it',
  later: 'its next statement has not arrived yet',
  before: 'the statement before its first one was not read',
};
/** What keeps a month open, and closing it all the same. */
const openMonths = (now, months) =>
  h(
    'details',
    { class: 'openmonths' },
    h('summary', {}, months.length > 1 ? 'What keeps them open' : 'What keeps it open'),
    months.map((m) =>
      h(
        'section',
        {},
        h('h3', {}, titleOf(m, 'M')),
        h(
          'ul',
          {},
          now.cover.needs[m].map((n) =>
            h('li', {}, h('strong', {}, `${n.name}${n.last4 ? ` ${n.last4}` : ''}`), `: ${WHY[n.why]}`),
          ),
        ),
        h('button', { type: 'button', onclick: () => close([m]) }, `Close ${titleOf(m, 'M')} as it is`),
      ),
    ),
    months.length > 1 &&
      h('button', { type: 'button', onclick: () => close(months) }, `Close all ${months.length} as they are`),
  );

/** Money that was left out because of something you said, and how to bring it back. */
function leftAside(title, list, again) {
  return (
    list.length > 0 &&
    h(
      'details',
      { class: 'aside' },
      h('summary', {}, `${title} (${list.length})`),
      h(
        'ul',
        { class: 'papers' },
        list.map((x) =>
          h(
            'li',
            {},
            h(
              'span',
              {},
              h('strong', {}, personIn(x.shop) || 'Name not printed'),
              h('span', { class: 'quiet' }, `${shortDay(x.day, true)}, ${money(x.value ?? x.amount)}`),
            ),
            h('button', { type: 'button', onclick: () => again(x) }, 'Change'),
          ),
        ),
      ),
    )
  );
}
function drawMoney(now) {
  const months = spanOf(at.month, at.unit);
  const app = {
    data: now.data,
    flows: now.flows,
    at,
    go,
    months: now.data.known,
    all: showing.all,
    showAll() {
      showing.all = true;
      render();
    },
    opens: (e) => !!(e.row || e.deposit),
    openEntry: (e) => (e.deposit ? openDeposit(e) : openPurchase(e.row, e.sent === true)),
  };
  const [flow, group] = at.path;
  const here = (x) => counted(now.data, months).includes(monthOf(x.day));
  if (flow === 'kept') return savedPage(app);
  if (flow === 'back') {
    const shown = report({ ...now, only: new Set(counted(now.data, months)) });
    return [
      h('h1', { class: 'spend' }, 'Paid back to you'),
      paidBackView({
        report: shown,
        open: (r) => openPurchase(r),
        decisions: now.money,
        removeRule: (rule) => decide('Rule removed', (m) => (m.rules = m.rules.filter((r) => r !== rule))),
      }),
    ];
  }
  if (!flow) {
    const owed = now.every.owed.total;
    app.later =
      owed > 0 &&
      h(
        'p',
        { class: 'later' },
        h(
          'button',
          { type: 'button', onclick: () => go({ path: ['back'] }) },
          `${money(owed)} is owed to you`,
        ),
        ' and still counts as what you spent.',
      );
    return moneyPage(app);
  }
  if (flow === 'spend' && group === 'Unclear' && at.path.length === 2)
    app.note = h(
      'section',
      { class: 'note' },
      h('h2', {}, 'Say what a shop is'),
      shopsView(report({ ...now, only: new Set(counted(now.data, months)) }), nameShop, 0),
    );
  const page = insidePage(app);
  if (flow === 'spend' && !group) {
    const back = now.every.rows.filter((r) => here(r)).reduce((n, r) => n + r.paidBack, 0);
    page.push(
      back > 0 &&
        h(
          'p',
          { class: 'later' },
          h(
            'button',
            { type: 'button', onclick: () => go({ path: ['back'] }) },
            `${money(back)} was paid back to you`,
          ),
          ' and is already out of these figures.',
        ),
      leftAside('Not counted as spending, because you said so', now.every.dismissed.filter(here), (r) =>
        decide('Counted again', (m) => {
          if (r.ownTo) delete m.ownTo?.[r.ownTo];
          for (const k of r.keys) delete m.notSpending?.[k];
        }),
      ),
    );
  }
  if (flow === 'in' && !group)
    page.push(
      leftAside(
        'Not counted: it pays you back, or it was already yours',
        [...now.flows.back, ...now.flows.mine].filter(here),
        (d) => openDeposit({ deposit: d, keys: d.keys, key: d.key }),
      ),
    );
  return page;
}
const nameShop = (key, category) =>
  decide(`${category}, from now on`, (m) => ((m.shops ??= {})[key] = category));
function drawTodo(now) {
  const go = (step) => {
    showing.step = step;
    render();
    $('.todo h1')?.focus();
  };
  return todoPage({
    now,
    list: needed(now),
    step: showing.step,
    go,
    update,
    add: addPdfs,
    close,
    candidates: payCandidates(state.ledger.movements),
    choosePay: (payers) => decide(payers.length ? 'Pay found' : 'Saved', (m) => (m.payers = payers)),
    nameShop,
    senders: now.senders,
    nameSender: (key, as) =>
      decide('Saved', (m) => {
        const keys = now.flows.list
          .filter((e) => e.deposit && payerKey(e.deposit.shop) === key)
          .flatMap((e) => e.keys);
        sayDeposit(m, { keys, key, as, always: true });
      }),
    arrived: (r, yes) =>
      decide(yes ? 'Paid back' : 'Still owed', (m) => {
        if (yes) for (const k of r.arrived.keys) (m.deposits ??= {})[k] = 'back';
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
const plainText = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
/** Every movement, by name or amount. */
function searchView() {
  const rows = withReceipts(state.ledger.movements, state.receipts?.found).sort((a, b) => b.day - a.day);
  const list = h('ul', { class: 'rows' });
  const count = h('p', { class: 'quiet', role: 'status' });
  const show = () => {
    const words = plainText(input.value.trim());
    const digits = words.replace(/[$.\s]/g, '');
    const hits = rows.filter(
      (m) =>
        !words ||
        plainText(m.shop).includes(words) ||
        m.receipt?.items.some((i) => plainText(i.name).includes(words)) ||
        (/^\d+$/.test(digits) && String(Math.abs(m.amount)).includes(digits)),
    );
    count.textContent = `${plural(hits.length, 'movement')}${hits.length > SHOWN ? `, the latest ${SHOWN} shown` : ''}`;
    list.replaceChildren(
      ...hits.slice(0, SHOWN).map((m) =>
        h(
          'li',
          {},
          h(
            'button',
            {
              type: 'button',
              class: 'rw entry',
              onclick: () => go({ page: 'accounts', account: m.account, month: monthOf(m.day), unit: 'M' }),
            },
            h('strong', {}, personIn(m.shop) || 'Name not printed'),
            h('b', {}, `${m.amount > 0 ? '+' : ''}${(m.currency === 'USD' ? dollars : money)(m.amount)}`),
            h(
              'em',
              {},
              [shortDay(m.day, true), bankName(m.account.split(':')[0]), m.receipt && inShort(m.receipt)]
                .filter(Boolean)
                .join(' · '),
            ),
          ),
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
  setTimeout(() => input.focus());
  return [
    h('h1', {}, 'Find a movement'),
    h('label', { for: 'search' }, 'Name or amount'),
    input,
    count,
    list,
  ];
}
const ask = (title, text) => [
  h('h1', {}, title),
  h('p', {}, text),
  h('a', { class: 'link', href: '#accounts' }, 'Go to Accounts'),
];
function render() {
  if (!locked) $('#warning').textContent = '';
  const now = current() ? figures() : null;
  news = new Set(now ? changedSince(now).map((c) => c.month) : []);
  const needs = now ? needed(now).length : 0;
  $('#needs').hidden = !needs;
  $('#needs').textContent = needs;
  const account =
    at.page === 'accounts' && at.account && now && state.ledger.accounts.find((a) => a.key === at.account);
  if (at.account && !account) at.account = '';
  if (
    now &&
    !now.data.known.includes(at.month) &&
    !spanOf(at.month || '2000-01', at.unit).some((m) => now.data.known.includes(m))
  )
    at.month = now.data.closed.at(-1) ?? now.data.known.at(-2) ?? monthOf(today);
  for (const a of document.querySelectorAll('nav a'))
    if (a.hash === `#${at.page}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  let page;
  if (at.page === 'accounts')
    page = account ? [periodBar(now), drawAccount(account, now)] : [backButton(), drawAccounts(now)];
  else if (!now)
    page = state.ledger
      ? ask(
          'Update once',
          'Saldo now reads each statement with a template made for it. Update once to work everything out again.',
        )
      : ask(
          'Your money, from your statements',
          'Update your accounts first: everything here is worked out from your statements.',
        );
  else if (at.page === 'search') page = [backButton(), searchView()];
  else if (at.page === 'todo') page = [backButton(), drawTodo(now)];
  else page = [periodBar(now), drawMoney(now)];
  const drop = (x) => x !== null && x !== undefined && x !== false;
  $('main').className = `wrap page on-${at.page}`;
  $('main').replaceChildren(...page.flat(Infinity).filter(drop));
}
function drawAccount(account, now) {
  return accountPage({
    account,
    ledger: state.ledger,
    statements: papersOf(account),
    entries: now.flows.list,
    at,
    go,
    today,
    all: showing.all,
    showAll() {
      showing.all = true;
      render();
    },
    download: downloadStatement,
    leaveOut: () => leaveOut(account),
  });
}
let timer;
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
  if (!(await save())) return;
  render();
  notify(message);
}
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
window.addEventListener('focus', () => {
  if (session && today !== dayNumber() && !document.querySelector('dialog[open]') && !updating) {
    loadProfile();
    render();
  }
});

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
      firstTime: !state.ledger && !!state.documents?.length,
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
      purchases: (book) => toLookFor(book.movements, state.receipts, { from: firstDay() }),
      keepReceipts: async (found, asked) => {
        const kept = (state.receipts ??= { found: {}, looked: {} });
        Object.assign(kept.found, found);
        for (const key of settled(asked, found, today)) kept.looked[key] = true;
        await save();
      },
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
async function downloadStatement(ref) {
  const bytes = await storedBytes(ref.split('#')[0]);
  if (bytes) download(new Blob([bytes], { type: 'application/pdf' }), 'statement.pdf');
  else notify('This PDF is not on this device');
}
const papersOf = (account) =>
  state.ledger.facts.statements
    .filter((s) => isOf(s, account, state.ledger.moved))
    .sort((a, b) => b.end - a.end);
/** The card you pressed becomes the one on its page. */
function openAccount(account, from) {
  const papers = papersOf(account);
  const has = (month) => papers.some((p) => monthOf(p.end) === month);
  // Where there is something to see.
  const month =
    !papers.length || spanOf(at.month || monthOf(today), at.unit).some(has)
      ? at.month
      : monthOf(papers[0].end);
  const open = () => go({ page: 'accounts', account: account.key, month });
  const picture = from?.querySelector('.card');
  if (!document.startViewTransition || !picture || still()) return void open();
  picture.style.viewTransitionName = 'card';
  document
    .startViewTransition(() => {
      picture.style.viewTransitionName = '';
      open();
      const mine = $('main .hero .card');
      if (mine) mine.style.viewTransitionName = 'card';
    })
    .finished.then(() => {
      const mine = $('main .hero .card');
      if (mine) mine.style.viewTransitionName = '';
    });
}
async function leaveOut(account) {
  const name = bankName(account.bank);
  if (!confirm(`Leave ${name} out? Its accounts go from every figure, and its next statements are not read.`))
    return;
  state.leftOut = [...leftOut(), name];
  const book = structuredClone(state.ledger);
  const gone = book.facts.statements.filter((s) => s.bank === account.bank);
  book.facts.statements = book.facts.statements.filter((s) => s.bank !== account.bank);
  book.facts.others = [...new Set([...book.facts.others, ...gone.map((s) => s.ref.split('#')[0])])];
  state.ledger = { ...book, made: 0 };
  at.account = '';
  history.replaceState(null, '', address());
  await finish(`${name} left out`);
  bringUpToDate();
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
function drawAccounts(now) {
  return accountsPage({
    ledger: now ? state.ledger : null,
    outdated: !!state.ledger && !now,
    statements: safePlace(),
    papersOf,
    open: openAccount,
    update,
    add: addPdfs,
    coverage: now ? coverageGrid(now.cover) : null,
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
    readPlace();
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
