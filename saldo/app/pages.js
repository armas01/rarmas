// This month and To do: where you are, and what Saldo needs from you. One question at a time.
import { bankName } from './banks.js';
import { CATEGORIES, shopKey } from './categories.js';
import { againstUsual, monthBars, pace, splitOfPay, usualPace, worthBars } from './charts.js';
import {
  SAVED,
  addsUpView,
  backView,
  blindNote,
  dayView,
  earnedKnown,
  drill,
  haveView,
  itemsView,
  leftView,
  partsOfSpend,
  partView,
  periodName,
  purchasesView,
  savedView,
  searchView,
  shopView,
  spentView,
} from './deep.js';
import { h, money, shortDay } from './dom.js';
import { changedSince, shopsToName } from './flow.js';
import { askPay, kept, monthName, monthTable, nameOf, percent, plural, purchase } from './spend.js';
import { review } from './reimbursed.js';

const SHOPS_AT_ONCE = 6;
const TITLES = {
  changed: 'A month you closed has changed',
  locked: 'Open locked statements',
  which: 'Is this the same account?',
  pay: 'Find your pay',
  arrived: 'Money you were owed arrived',
  back: 'Find what was paid back',
  unclear: 'Name unclear shops',
  bring: 'Get a statement no one sends you',
  missing: 'Add missing statements',
};
const titleOf = (t) => (t.month ? `${TITLES[t.kind]} in ${monthName(t.month)}` : TITLES[t.kind]);

/** app: { now (ledger, report, cover, money, today), list, step, go, questions, ...actions } */
export function todoPage(app) {
  const { now, list } = app;
  const { report } = now;
  const at = Math.max(
    0,
    list.findIndex((t) => t.kind === app.step),
  );
  const current = list[at];
  const views = {
    changed: () =>
      changedSince(now).map((c) =>
        h(
          'div',
          { class: 'ask' },
          h(
            'p',
            {},
            `${monthName(c.month)}: own spend went from ${money(c.was.spend)} to ${money(c.now.spend)}, and what you saved from ${money(c.was.saved)} to ${money(c.now.saved)}.`,
          ),
          h(
            'div',
            {},
            h(
              'button',
              { type: 'button', class: 'primary', onclick: () => app.close([c.month]) },
              'Close it with the new figures',
            ),
          ),
        ),
      ),
    locked: () => [
      h(
        'p',
        {},
        `${plural(current.count, 'statement')} could not be opened. Update again and type the password its email mentions. Saldo remembers it.`,
      ),
      h('button', { type: 'button', class: 'primary', onclick: app.update }, 'Update my accounts'),
    ],
    which: () => app.questions,
    pay: () => askPay(app.candidates, app.choosePay),
    arrived: () =>
      now.every.owed.rows
        .filter((r) => r.arrived)
        .map((r) =>
          h(
            'div',
            { class: 'ask' },
            h(
              'p',
              {},
              `${r.arrived.shop || 'Someone'} sent you ${money(r.arrived.amount)} on ${shortDay(r.arrived.day)}. ${r.by || 'Someone'} owed you that for ${nameOf(r)}. Is it the same money?`,
            ),
            h(
              'div',
              {},
              h(
                'button',
                { type: 'button', class: 'primary', onclick: () => app.arrived(r, true) },
                'Yes, paid back',
              ),
              h('button', { type: 'button', onclick: () => app.arrived(r, false) }, 'No, something else'),
            ),
          ),
        ),
    back: () => review(app.review),
    unclear: () => [
      h('p', {}, 'One answer covers every purchase from that shop, past and future.'),
      h(
        'ul',
        { class: 'shops' },
        shopsToName(report)
          .slice(0, SHOPS_AT_ONCE)
          .map((s) =>
            h(
              'li',
              {},
              h(
                'span',
                { class: 'about' },
                h('strong', {}, s.name),
                h(
                  'span',
                  { class: 'quiet' },
                  `${plural(s.times, 'purchase')}, ${money(s.total)}, last on ${shortDay(s.last.day)}`,
                ),
              ),
              h(
                'select',
                {
                  'aria-label': `What is ${s.name}?`,
                  onchange: (e) => e.target.value && app.nameShop(s.key, e.target.value),
                },
                h('option', { value: '' }, 'Choose…'),
                CATEGORIES.filter((c) => c !== 'Unclear' && c !== 'Fees').map((c) => h('option', {}, c)),
              ),
            ),
          ),
      ),
    ],
    bring: () => [
      h('p', {}, 'These do not come by themselves, and a new one should be out.'),
      h(
        'ul',
        { class: 'papers' },
        now.cover.bring.map((b) =>
          h(
            'li',
            {},
            h(
              'span',
              {},
              h('strong', {}, `${bankName(b.bank)}: ${b.name}${b.last4 ? ` ${b.last4}` : ''}`),
              h(
                'span',
                { class: 'quiet' },
                b.ask
                  ? `Ask for its two certificates in the app, Certificado de Inversión and Certificado de Transacciones. They arrive by email and the next update reads them. The last value is from ${shortDay(b.since, true)}.`
                  : `Download it from the bank’s site and add the PDF, or leave it in Drive, inside Personal/statements. The last one you brought closed on ${shortDay(b.since, true)}.`,
              ),
            ),
          ),
        ),
      ),
      h('button', { type: 'button', class: 'primary', onclick: app.add }, 'Add a PDF'),
    ],
    missing: () => [
      h(
        'p',
        {},
        'Without these, their months stay open. Download each one and add the PDF, or leave it in Drive, inside Personal/statements.',
      ),
      h(
        'ul',
        { class: 'papers' },
        now.cover.gaps.map((g) =>
          h(
            'li',
            {},
            h(
              'span',
              {},
              h('strong', {}, `${g.name}${g.last4 ? ` ${g.last4}` : ''}`),
              h(
                'span',
                { class: 'quiet' },
                `${g.months.map((m) => monthName(m, 'short')).join(', ')}${g.byHand ? `. ${bankName(g.bank)} does not email this one` : ''}`,
              ),
            ),
          ),
        ),
      ),
      h('button', { type: 'button', class: 'primary', onclick: app.add }, 'Add a PDF'),
    ],
  };
  if (!current)
    return h(
      'div',
      { class: 'wrap content todo' },
      h('h1', { tabindex: '-1' }, 'To do'),
      h(
        'article',
        { class: 'clear' },
        h('h2', {}, 'Nothing needs you'),
        h('p', {}, 'Your figures are as complete as your statements allow.'),
        app.review.state.says &&
          h(
            'p',
            { class: 'said', role: 'status' },
            app.review.state.says,
            h('button', { type: 'button', onclick: app.review.undo }, 'Undo'),
          ),
        h('a', { class: 'link', href: '#home' }, 'See this month'),
      ),
    );
  return h(
    'div',
    { class: 'wrap content todo' },
    h('h1', { tabindex: '-1' }, 'To do'),
    h('p', { class: 'quiet' }, 'In the order that changes your figures most.'),
    h(
      'div',
      { class: 'desk' },
      h(
        'ol',
        { class: 'queue' },
        list.map((t, i) =>
          h(
            'li',
            {},
            h(
              'button',
              { type: 'button', 'aria-current': i === at ? 'step' : false, onclick: () => app.go(t.kind) },
              h('span', {}, titleOf(t)),
              h('b', {}, String(t.count)),
            ),
          ),
        ),
      ),
      h(
        'section',
        { class: 'now', 'aria-label': titleOf(current) },
        current.kind !== 'back' && h('h2', {}, titleOf(current)),
        views[current.kind](),
        list.length > 1 &&
          h(
            'button',
            { type: 'button', class: 'later', onclick: () => app.go(list[(at + 1) % list.length].kind) },
            'Skip for now',
          ),
      ),
    ),
  );
}

const WHY = {
  missing: 'its statement is missing',
  misread: 'its statement was found, but Saldo misread it',
  later: 'its next statement has not arrived yet',
  before: 'the statement before its first one was not read',
};
const TOP_CATEGORIES = 6;
const WORTH_SAYING = 0.03; // of the month's spend: a smaller change is noise
const CHANGES = 4;
const SHOPS_SHOWN = 5;
const MOST_SHOWN = 5;
const daysIn = (month) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate();

/** What this month took by part against the other closed months, and everything that differs. The rows add up to its own spend. */
export function againstOthers(one, all, others) {
  const whole = new Map(partsOfSpend(all).map((p) => [p.name, p]));
  const mine = partsOfSpend(one).map((p) => {
    const rest = (whole.get(p.name)?.value ?? p.value) - p.value;
    return { ...p, usual: others ? Math.max(0, rest) / others : null };
  });
  const here = new Set(mine.map((p) => p.name));
  const absent = others
    ? [...whole.values()]
        .filter((p) => !here.has(p.name))
        .map((p) => ({ ...p, value: 0, usual: Math.max(0, p.value) / others }))
    : [];
  const rows = mine.slice(0, TOP_CATEGORIES);
  const rest = mine.slice(TOP_CATEGORIES);
  if (rest.length)
    rows.push({ name: 'Everything else', value: rest.reduce((n, p) => n + p.value, 0), usual: null });
  const spend = Math.max(1, one.total.spend);
  const changes = [...mine, ...absent]
    .filter((p) => p.usual !== null && Math.abs(p.value - p.usual) >= spend * WORTH_SAYING)
    .map((p) => ({ ...p, by: p.value - p.usual }))
    .sort((a, b) => Math.abs(b.by) - Math.abs(a.by))
    .slice(0, CHANGES);
  return { rows, changes };
}
/** The shops a period went back to, by what they took in all. */
export function shopsOf(report) {
  const by = new Map();
  for (const r of report.months.flatMap((m) => m.rows)) {
    const key = shopKey(r.shop);
    if (!key || r.own <= 0) continue;
    const s = by.get(key) ?? by.set(key, { key, name: r.shop, times: 0, total: 0 }).get(key);
    s.times++;
    s.total += r.own;
  }
  return [...by.values()]
    .filter((s) => s.times > 1)
    .sort((a, b) => b.total - a.total)
    .slice(0, SHOPS_SHOWN);
}

/** The months you can look at, newest first, with what keeps each open one open. */
function openMonths(app) {
  const { cover } = app.now;
  const list = cover.known.filter((m) => m < app.thisMonth && !cover.closed.has(m)).reverse();
  if (!list.length) return null;
  return h(
    'details',
    { class: 'openmonths', open: !cover.closed.size },
    h('summary', {}, `${plural(list.length, 'month')} still open, left out of every figure`),
    h(
      'ul',
      { class: 'papers' },
      list.map((m) =>
        h(
          'li',
          {},
          h(
            'span',
            {},
            h('strong', {}, monthName(m)),
            h(
              'span',
              { class: 'quiet' },
              cover.needs[m].length
                ? cover.needs[m].map((n) => `${n.name}${n.last4 ? ` ${n.last4}` : ''}`).join(', ')
                : 'No statements yet',
            ),
          ),
          h(
            'button',
            { type: 'button', 'aria-label': `See ${monthName(m)}`, onclick: () => app.setMonth(m) },
            'See why',
          ),
        ),
      ),
    ),
    list.length > 1 &&
      h('button', { type: 'button', onclick: () => app.close(list) }, `Close all ${list.length} as they are`),
  );
}

/** What the month added to your savings and what they earned. Each line opens what is behind it. */
function savingsCard({ now, deep }, month) {
  const s = now.savings(month);
  const since = now.ledger.accounts.filter((a) => a.type === 'investment' && a.gain !== null);
  return h(
    'article',
    {},
    h('h2', {}, 'Your savings'),
    h('p', { class: 'worth' }, money(Math.abs(s.net))),
    h(
      'p',
      { class: 'quiet' },
      `${s.net < 0 ? 'taken from them' : 'added'} in ${month === 'all' ? 'all closed months' : monthName(month)}`,
    ),
    SAVED.map(([part, label]) => drill(label, s[part], () => deep.open(savedView(month, part)))),
    h('h3', { class: 'minor' }, 'What it earned'),
    drill(
      month === 'all' ? 'In these months' : 'This month',
      earnedKnown(s) ? s.earned : 'Not known yet',
      () => deep.open(savedView(month, 'earned')),
      earnedKnown(s) &&
        s.investments.some((i) => i.earned === null) &&
        'Without those whose statement is not here yet',
    ),
    since.map((a) =>
      drill(
        a.product || bankName(a.bank),
        a.gain,
        () => deep.open(savedView(month, 'earned')),
        `Since ${shortDay(a.since, true)}, on ${money(a.put_in)} put in`,
      ),
    ),
  );
}

/** app: { now, month ('all' for every closed month), one (its own report), thisMonth, setMonth, list, worth, unknown, soon, close, add, open, deep } */
export function monthPage(app) {
  const { now, month, list, one, deep } = app;
  const { report, cover } = now;
  const all = month === 'all';
  const months = [...cover.known].reverse();
  const closed = all || cover.closed.has(month);
  const row = closed ? one.total : null;
  const mine = all ? null : one.months.find((m) => m.month === month);
  const at = months.indexOf(month);
  const others = all ? [] : report.months.filter((m) => m.month !== month);
  const before = kept(others);
  const own = all ? kept(report.months) : { pay: row?.pay, saved: row?.saved, rate: row?.rate ?? null };
  const needs = cover.needs[month] ?? [];
  const go = (view) => () => deep.open(view);
  const step = (to, label, sign) =>
    h(
      'button',
      { type: 'button', 'aria-label': label, disabled: !months[to], onclick: () => app.setMonth(months[to]) },
      sign,
    );
  const figure = (value, view) =>
    h('button', { type: 'button', class: 'num', onclick: go(view) }, money(value));
  const short = (m) =>
    new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  const bars = cover.known.map((m) => {
    const x = report.months.find((r) => r.month === m);
    return {
      month: m,
      label: short(m),
      full: monthName(m),
      pay: x?.pay ?? 0,
      spend: x?.spend ?? 0,
      closed: cover.closed.has(m),
    };
  });
  const headline = !row
    ? month === app.thisMonth
      ? 'Under way'
      : 'Still open'
    : !own.pay
      ? `${money(row.spend)} spent`
      : own.saved < 0
        ? `${money(-own.saved)} over your pay`
        : `${percent(own.rate)} kept`;
  const story = !row
    ? ['Saldo only works out a month once every statement that covers it is in.']
    : !own.pay
      ? [
          'You spent ',
          figure(row.spend, spentView(month)),
          '. Your pay was not found, so there is no savings rate.',
        ]
      : [
          'You were paid ',
          figure(own.pay, itemsView('pay', month)),
          ' and spent ',
          figure(own.pay - own.saved, spentView(month)),
          '.',
          before.rate === null
            ? ''
            : before.rate < 0
              ? ' Your other closed months also went over their pay.'
              : ` Your other closed months kept ${percent(before.rate)}.`,
        ];
  const { rows: parts, changes } = row
    ? againstOthers(one, report, others.length)
    : { rows: [], changes: [] };
  const openPart = (p) => deep.open(p.kind ? partView(p, month) : spentView(month));
  const shops = row ? shopsOf(one) : [];
  const SPLIT = { spent: spentView, put: (m) => itemsView('invested', m), left: leftView };
  return h(
    'div',
    { class: 'spend' },
    h(
      'div',
      { class: 'hero' },
      h(
        'div',
        { class: 'wrap month' },
        h(
          'div',
          { class: 'topline' },
          h(
            'div',
            { class: 'turn' },
            step(all ? 0 : at + 1, 'Earlier month', '‹'),
            h('h1', { 'aria-live': 'polite' }, periodName(month)),
            step(all ? -1 : at - 1, 'Later month', '›'),
          ),
          h(
            'div',
            { class: 'buttons' },
            list.length > 0 &&
              h(
                'a',
                { class: 'pill', href: '#todo' },
                `To do: ${titleOf(list[0]).replace(/^./, (c) => c.toLowerCase())}`,
              ),
            h('button', { type: 'button', onclick: go(searchView) }, 'Find a movement'),
          ),
        ),
        row
          ? h(
              'button',
              { type: 'button', class: 'big', onclick: go(own.pay ? leftView(month) : spentView(month)) },
              headline,
            )
          : h('div', { class: 'big' }, headline),
        h('p', { class: 'story' }, story),
        row &&
          splitOfPay({ ...row, pay: own.pay, saved: own.saved, spend: own.pay - own.saved }, (k) =>
            deep.open(SPLIT[k](month)),
          ),
        !row && [
          needs.length > 0 &&
            h(
              'ul',
              { class: 'needs' },
              needs.map((n) =>
                h('li', {}, h('strong', {}, `${n.name}${n.last4 ? ` ${n.last4}` : ''}`), `: ${WHY[n.why]}`),
              ),
            ),
          h(
            'div',
            { class: 'buttons' },
            month !== app.thisMonth &&
              needs.some((n) => n.why === 'missing') &&
              h('button', { type: 'button', class: 'primary', onclick: app.add }, 'Add a PDF'),
            one.total.spend > 0 &&
              h('button', { type: 'button', onclick: go(spentView(month)) }, 'See what has been read so far'),
            month !== app.thisMonth &&
              h('button', { type: 'button', onclick: () => app.close([month]) }, 'Close it as it is'),
          ),
        ],
        row &&
          needs.length > 0 &&
          h(
            'p',
            { class: 'story' },
            `You closed it without ${
              needs.length > 3
                ? `the statements of ${needs.length} accounts`
                : needs.map((n) => n.name).join(', ')
            }, so it may be missing purchases.`,
          ),
      ),
    ),
    h(
      'div',
      { class: 'wrap content' },
      changes.length > 0 &&
        h(
          'article',
          { class: 'changes' },
          h('h2', {}, 'What was different'),
          h(
            'ul',
            {},
            changes.map((c) =>
              h(
                'li',
                {},
                h(
                  'button',
                  { type: 'button', class: c.by > 0 ? 'more' : 'less', onclick: () => openPart(c) },
                  h('span', {}, c.name),
                  h('b', {}, `${money(Math.abs(c.by))} ${c.by > 0 ? 'more' : 'less'}`),
                  h('span', { class: 'quiet' }, `${money(c.value)}, usually ${money(c.usual)}`),
                ),
              ),
            ),
          ),
        ),
      h(
        'article',
        {},
        h('h2', {}, report.months.length ? 'Pay and own spend' : 'Your months'),
        report.months.length > 0 && monthBars({ rows: bars, current: month, choose: app.setMonth }),
        report.months.length > 1 &&
          h(
            'button',
            {
              type: 'button',
              'aria-pressed': String(all),
              onclick: () => app.setMonth(all ? months[0] : 'all'),
            },
            all ? 'Back to one month' : `All ${report.months.length} closed months together`,
          ),
        openMonths(app),
      ),
      h(
        'div',
        { class: 'grid even' },
        row && [
          h(
            'article',
            {},
            h('h2', {}, all ? 'Where it went' : `Where ${monthName(month).split(' ')[0]} went`),
            row.spend ? againstUsual(parts, openPart) : h('p', { class: 'quiet' }, 'Nothing was spent.'),
            blindNote(one),
            h('button', { type: 'button', onclick: go(addsUpView(month)) }, 'How own spend adds up'),
          ),
          mine &&
            h(
              'article',
              {},
              h('h2', {}, 'As the month went by'),
              pace({
                days: mine.days,
                length: daysIn(month),
                usual: usualPace(others, daysIn(month)),
                name: monthName(month),
                open: (day) => deep.open(dayView(day, month)),
              }),
            ),
          h(
            'article',
            {},
            h('h2', {}, 'What cost most'),
            one.top.length
              ? [
                  h(
                    'ol',
                    { class: 'purchases' },
                    one.top.slice(0, MOST_SHOWN).map((r, i) => purchase(r, app.open, i + 1)),
                  ),
                  h('button', { type: 'button', onclick: go(purchasesView(month)) }, 'Every purchase'),
                ]
              : h('p', { class: 'quiet' }, 'No purchases.'),
          ),
          shops.length > 0 &&
            h(
              'article',
              {},
              h('h2', {}, 'Where you went back'),
              shops.map((s) =>
                drill(
                  s.name,
                  s.total,
                  go(shopView(s.key, s.name, month)),
                  `${s.times} times, ${money(s.total / s.times)} each`,
                ),
              ),
            ),
        ],
        row && savingsCard(app, month),
        h(
          'article',
          {},
          h('h2', {}, 'What you have'),
          h('p', { class: 'worth' }, money(app.worth.total)),
          worthBars(app.worth.rows, (r) => deep.open(haveView(r.kind))),
          h(
            'p',
            { class: 'quiet' },
            `As printed on your last statements${app.unknown ? `. ${plural(app.unknown, 'account')} without a value ${app.unknown === 1 ? 'is' : 'are'} left out` : ''}.`,
          ),
          now.ledger.accounts
            .filter((p) => p.type === 'pension' && p.balance !== null)
            .map((p) =>
              drill(
                'Your pension',
                p.balance,
                (e) => now.openAccount(p, e.currentTarget),
                `${bankName(p.bank)}, apart from the total`,
              ),
            ),
          now.every.owed.total > 0 &&
            drill('Owed to you', now.every.owed.total, go(backView('all')), 'Still counted as your spend'),
          app.soon.bills.length > 0 && [
            h('h3', { class: 'minor' }, 'Before payday'),
            app.soon.bills.map((b) =>
              b.open
                ? drill(
                    b.name,
                    b.amount,
                    b.open,
                    `${b.due < now.today ? 'Was due' : 'Due'} ${shortDay(b.due)}`,
                  )
                : h(
                    'div',
                    { class: 'row line' },
                    h('span', {}, `${b.name}, ${b.due < now.today ? 'was due' : 'due'} ${shortDay(b.due)}`),
                    h('b', {}, money(b.amount)),
                  ),
            ),
          ],
          h('a', { class: 'link', href: '#upcoming' }, `Payday plan, ${plural(app.soon.days, 'day')} to go`),
        ),
      ),
      report.months.length > 0 &&
        h(
          'details',
          { class: 'astable' },
          h('summary', {}, 'The closed months as a table'),
          monthTable(report, app.setMonth),
        ),
    ),
  );
}
