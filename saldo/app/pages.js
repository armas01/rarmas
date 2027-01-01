// This month and To do: where you are, and what Saldo needs from you. One question at a time.
import { CATEGORIES } from './categories.js';
import { againstUsual, monthBars, pace, splitOfPay, usualPace, worthBars } from './charts.js';
import { h, money, shortDay } from './dom.js';
import { changedSince, shopsToName } from './flow.js';
import {
  askPay,
  kept,
  leftOut,
  monthName,
  monthTable,
  nameOf,
  percent,
  plural,
  purchase,
  sumLine,
} from './spend.js';
import { review } from './reimbursed.js';

const SHOPS_AT_ONCE = 6;
const TITLES = {
  changed: 'A month you closed has changed',
  locked: 'Open locked statements',
  wrong: 'Statements that do not add up',
  which: 'Which card or account was it?',
  pay: 'Find your pay',
  arrived: 'Money you were owed arrived',
  back: 'Find what was paid back',
  unclear: 'Name unclear shops',
  missing: 'Add missing statements',
  value: 'Update Fintual’s value',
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
        `${plural(current.count, 'statement')} could not be opened. Update again and type the password your bank’s email mentions.`,
      ),
      h('button', { type: 'button', class: 'primary', onclick: app.update }, 'Update my accounts'),
    ],
    wrong: () => [
      h('p', {}, 'They stay out of your figures until you accept them.'),
      ...leftOut(report, app.accept),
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
    missing: () => [
      h(
        'p',
        {},
        'Without these, their months stay open. Download each one from your bank and add the PDF, or leave it in Drive, in the bank’s folder.',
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
              h('span', { class: 'quiet' }, g.months.map((m) => monthName(m, 'short')).join(', ')),
            ),
          ),
        ),
      ),
      h('button', { type: 'button', class: 'primary', onclick: app.add }, 'Add a PDF'),
    ],
    value: () => [
      h(
        'p',
        {},
        'Ask for a “Certificado de Inversión” in Fintual’s app and update: Saldo reads it from your email. Or type the value here.',
      ),
      h('button', { type: 'button', class: 'primary', onclick: app.openFintual }, 'Enter today’s value'),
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
  unseen: 'you use it, but Saldo has no statement of it',
  later: 'its next statement has not arrived yet',
  before: 'the statement before its first one was not read',
  wrong: 'a statement does not add up',
};
const TOP_CATEGORIES = 6;
const daysIn = (month) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate();

/** What this month took by category against the other closed months. The rows add up to its own spend. */
export function categoriesAgainstUsual(one, all, others) {
  const list = (r) => [
    ...r.categories.map((c) => [c.name, c.own]),
    ['Sent to people', r.total.sent],
    ['Account fees', r.total.fees],
  ];
  const whole = new Map(list(all));
  const mine = list(one)
    .filter(([, v]) => v)
    .sort((a, b) => b[1] - a[1]);
  const usual = (name, value) => (others ? Math.max(0, (whole.get(name) ?? 0) - value) / others : null);
  const rows = mine
    .slice(0, TOP_CATEGORIES)
    .map(([name, value]) => ({ name, value, usual: usual(name, value) }));
  const rest = mine.slice(TOP_CATEGORIES);
  if (rest.length)
    rows.push({
      name: 'Everything else',
      value: rest.reduce((n, [, v]) => n + v, 0),
      usual: null,
    });
  return rows;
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

/** app: { now, month, one (the month's own report), thisMonth, setMonth, list, worth, unknown, soon, close, add, open } */
export function monthPage(app) {
  const { now, month, list, one } = app;
  const { report, cover } = now;
  const months = [...cover.known].reverse();
  const closed = cover.closed.has(month);
  const row = closed
    ? (report.months.find((m) => m.month === month) ?? {
        ...{
          pay: 0,
          spend: 0,
          saved: 0,
          rate: null,
          invested: 0,
          gross: 0,
          refunds: 0,
          paidBack: 0,
          sent: 0,
          fees: 0,
        },
        ...{ espp: 0, wellbeing: 0, days: {}, top: [] },
      })
    : null;
  const at = months.indexOf(month);
  const others = report.months.filter((m) => m.month !== month);
  const before = kept(others);
  const needs = cover.needs[month] ?? [];
  const step = (to, label, sign) =>
    h(
      'button',
      { type: 'button', 'aria-label': label, disabled: !months[to], onclick: () => app.setMonth(months[to]) },
      sign,
    );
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
    : !row.pay
      ? `${money(row.spend)} spent`
      : row.saved < 0
        ? `${money(-row.saved)} over your pay`
        : `${percent(row.rate)} kept`;
  const story = !row
    ? 'Saldo only works out a month once every statement that covers it is in.'
    : !row.pay
      ? 'Your pay for this month was not found, so there is no savings rate.'
      : `You were paid ${money(row.pay)} and spent ${money(row.spend)}.${before.rate === null ? '' : ` Your other closed months kept ${percent(before.rate)}.`}`;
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
            step(at + 1, 'Earlier month', '‹'),
            h('h1', { 'aria-live': 'polite' }, monthName(month)),
            step(at - 1, 'Later month', '›'),
          ),
          list.length > 0 &&
            h(
              'a',
              { class: 'pill', href: '#todo' },
              `To do: ${titleOf(list[0]).replace(/^./, (c) => c.toLowerCase())}`,
            ),
        ),
        h('div', { class: 'big' }, headline),
        h('p', { class: 'story' }, story),
        row && splitOfPay(row),
        !row && [
          needs.length > 0 &&
            h(
              'ul',
              { class: 'needs' },
              needs.map((n) =>
                h('li', {}, h('strong', {}, `${n.name}${n.last4 ? ` ${n.last4}` : ''}`), `: ${WHY[n.why]}`),
              ),
            ),
          month !== app.thisMonth &&
            h(
              'div',
              { class: 'buttons' },
              needs.some((n) => /missing|unseen/.test(n.why)) &&
                h('button', { type: 'button', class: 'primary', onclick: app.add }, 'Add a PDF'),
              h('button', { type: 'button', onclick: () => app.close([month]) }, 'Close it as it is'),
            ),
        ],
        row &&
          needs.length > 0 &&
          h(
            'p',
            { class: 'story' },
            `You closed it without ${needs.map((n) => n.name).join(', ')}, so it may be missing purchases.`,
          ),
      ),
    ),
    h(
      'div',
      { class: 'wrap content' },
      h(
        'article',
        {},
        h('h2', {}, report.months.length ? 'Pay and own spend' : 'Your months'),
        report.months.length > 0 && monthBars({ rows: bars, current: month, choose: app.setMonth }),
        openMonths(app),
      ),
      h(
        'div',
        { class: 'grid even' },
        row && [
          h(
            'article',
            {},
            h('h2', {}, `Where ${monthName(month).split(' ')[0]} went`),
            row.spend
              ? againstUsual(categoriesAgainstUsual(one, report, others.length))
              : h('p', { class: 'quiet' }, 'Nothing was spent.'),
            h(
              'a',
              { class: 'link', href: '#spending', onclick: () => app.spendingOf(month) },
              'See every purchase',
            ),
          ),
          h(
            'article',
            {},
            h('h2', {}, 'As the month went by'),
            pace({
              days: row.days,
              length: daysIn(month),
              usual: usualPace(others, daysIn(month)),
              name: monthName(month),
            }),
          ),
          h(
            'article',
            {},
            h('h2', {}, 'What cost most'),
            row.top.length
              ? h(
                  'ol',
                  { class: 'purchases' },
                  row.top.map((r, i) => purchase(r, app.open, i + 1)),
                )
              : h('p', { class: 'quiet' }, 'No purchases.'),
            h(
              'details',
              {},
              h('summary', {}, 'How own spend adds up'),
              sumLine('Card and debit purchases', row.gross),
              sumLine('Refunds', -row.refunds),
              sumLine('Paid back to you', -row.paidBack),
              sumLine('Sent to other people', row.sent),
              sumLine('Account fees', row.fees),
              sumLine('Own spend', row.spend, true),
              row.espp + row.wellbeing > 0 &&
                h(
                  'p',
                  { class: 'quiet' },
                  `From your payslip: ${money(row.espp)} of ESPP counts as pay and as invested, and ${money(row.wellbeing)} of wellbeing is taken out of your pay.`,
                ),
            ),
          ),
        ],
        h(
          'article',
          {},
          h('h2', {}, 'What you have'),
          h('p', { class: 'worth' }, money(app.worth.total)),
          worthBars(app.worth.rows),
          h(
            'p',
            { class: 'quiet' },
            `As printed on your last statements${app.unknown ? `. ${plural(app.unknown, 'account')} without a value ${app.unknown === 1 ? 'is' : 'are'} left out` : ''}.`,
          ),
          app.soon.bills.length > 0 && [
            h('h3', { class: 'minor' }, 'Before payday'),
            app.soon.bills.map((b) =>
              h(
                'div',
                { class: 'row line' },
                h(
                  'span',
                  {},
                  `${b.name}, ${b.paid >= b.amount ? 'paid' : `${b.due < now.today ? 'was due' : 'due'} ${shortDay(b.due)}`}`,
                ),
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
          monthTable(report),
        ),
    ),
  );
}
