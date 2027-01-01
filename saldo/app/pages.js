// This month and To do: where you are, and what Saldo needs from you. One question at a time.
import { CATEGORIES } from './categories.js';
import { h, money, shortDay } from './dom.js';
import { changedSince, monthState, unclearShops } from './flow.js';
import { askPay, leftOut, monthName, monthTable, nameOf, percent, plural, sumsUp } from './spend.js';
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
              { type: 'button', class: 'primary', onclick: () => app.close(c.month) },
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
      leftOut(report, app.accept),
    ],
    which: () => app.questions,
    pay: () => askPay(app.candidates, app.choosePay),
    arrived: () =>
      report.owed.rows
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
        unclearShops(report)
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
        `${plural(current.count, 'statement')} ${current.count === 1 ? 'is' : 'are'} missing. Download ${current.count === 1 ? 'it' : 'them'} from your bank and add the PDF, or leave it in Drive, in the bank’s folder.`,
      ),
      h(
        'div',
        { class: 'buttons' },
        h('button', { type: 'button', class: 'primary', onclick: app.add }, 'Add a PDF'),
        h('a', { class: 'link', href: '#accounts' }, 'See which ones'),
      ),
    ],
    value: () => [
      h('p', {}, 'Fintual sends no statements, so its value comes from you about once a month.'),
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
              h('span', {}, TITLES[t.kind]),
              h('b', {}, String(t.count)),
            ),
          ),
        ),
      ),
      h(
        'section',
        { class: 'now', 'aria-label': TITLES[current.kind] },
        current.kind !== 'back' && h('h2', {}, TITLES[current.kind]),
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

/** app: { now, month, setMonth, list, worth, unknown, soon: { bills, cash, days }, close } */
export function monthPage(app) {
  const { now, month, list } = app;
  const { report } = now;
  const months = report.months.map((m) => m.month);
  const row = report.months.find((m) => m.month === month);
  const at = months.indexOf(month);
  const running = month === app.thisMonth;
  const state = row && monthState(now, month);
  const step = (to, label, sign) =>
    h(
      'button',
      { type: 'button', 'aria-label': label, disabled: !months[to], onclick: () => app.setMonth(months[to]) },
      sign,
    );
  const waiting = list.reduce((n, t) => n + t.count, 0);
  return h(
    'div',
    { class: 'spend' },
    h(
      'div',
      { class: 'hero' },
      h(
        'div',
        { class: 'wrap banner' },
        h(
          'div',
          {},
          h(
            'div',
            { class: 'turn' },
            step(at + 1, 'Earlier month', '‹'),
            h(
              'h1',
              { 'aria-live': 'polite' },
              row ? `${monthName(month)}${running ? ', so far' : ''}` : 'This month',
            ),
            step(at - 1, 'Later month', '›'),
          ),
          h(
            'div',
            { class: 'big' },
            !row
              ? 'Nothing yet'
              : row.pay && !running
                ? row.saved < 0
                  ? `${money(-row.saved)} over your pay`
                  : `${percent(row.rate)} kept`
                : `${money(row.spend)} spent`,
          ),
          row &&
            h(
              'div',
              { class: 'assets plain' },
              h('div', {}, 'Pay', h('b', {}, row.pay ? money(row.pay) : running ? 'Not yet' : 'Not found')),
              h('div', {}, 'Own spend', h('b', {}, money(row.spend))),
              h('div', {}, 'Saved', h('b', {}, row.pay ? money(row.saved) : '–')),
              h('div', {}, 'Invested', h('b', {}, money(row.invested))),
              h('div', {}, 'Paid back to you', h('b', {}, money(row.paidBack))),
            ),
        ),
        h(
          'div',
          { class: 'glass' },
          h('h2', {}, list.length ? 'Saldo needs you' : 'Nothing needs you'),
          h('h3', {}, list.length ? plural(waiting, 'thing') : 'All answered'),
          h(
            'span',
            {},
            list.length
              ? `First: ${TITLES[list[0].kind].toLowerCase()}`
              : 'Your figures are as complete as your statements allow.',
          ),
          list.length > 0 && h('p', {}, h('a', { class: 'pill', href: '#todo' }, 'Go to To do')),
        ),
      ),
    ),
    h(
      'div',
      { class: 'wrap content' },
      row &&
        !running &&
        h(
          'div',
          { class: `closing${state.ready && !state.closed ? ' ready' : ''}` },
          h(
            'p',
            {},
            state.closed
              ? `You closed ${monthName(month)} on ${shortDay(state.closed.day, true)}.`
              : state.ready
                ? `${monthName(month)} is complete: its statements are in and its questions answered.`
                : `To close ${monthName(month)} you still need ${state.left.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`,
          ),
          state.ready &&
            !state.closed &&
            h(
              'button',
              { type: 'button', class: 'primary', onclick: () => app.close(month) },
              `Close ${monthName(month)}`,
            ),
        ),
      h(
        'div',
        { class: 'grid' },
        h(
          'article',
          {},
          h('h2', {}, 'Before payday'),
          app.soon.bills.map((b) =>
            h(
              'div',
              { class: 'row line' },
              h('span', {}, `${b.name}, ${b.due < now.today ? 'was due ' : ''}${shortDay(b.due)}`),
              h('b', {}, money(b.amount)),
            ),
          ),
          !app.soon.bills.length && h('p', { class: 'quiet' }, 'No card bill is due before payday.'),
          h(
            'div',
            { class: 'row line total' },
            h('span', {}, 'In your accounts'),
            h('b', {}, money(app.soon.cash)),
          ),
          h('a', { class: 'link', href: '#upcoming' }, `Payday plan, ${plural(app.soon.days, 'day')} to go`),
        ),
        h(
          'article',
          {},
          h('h2', {}, 'Net worth'),
          h('h3', { class: 'worth' }, money(app.worth)),
          h(
            'p',
            {},
            app.unknown
              ? `${plural(app.unknown, 'account')} without a value ${app.unknown === 1 ? 'is' : 'are'} left out.`
              : 'Accounts and investments, less what your cards owe.',
          ),
          h('a', { class: 'link', href: '#accounts' }, 'See your accounts'),
        ),
      ),
      monthTable(report, app.thisMonth),
      sumsUp(report),
    ),
  );
}
