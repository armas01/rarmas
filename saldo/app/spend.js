// Spending, and the tables This month shares: what report.js worked out, and where you correct it. Nothing here does sums of its own.
import { bankName, typeName } from './banks.js';
import { CATEGORIES } from './categories.js';
import { dollars, h, money, shortDay } from './dom.js';

export const monthName = (month, style = 'long') =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-GB', {
    month: style,
    year: 'numeric',
    timeZone: 'UTC',
  });
export const percent = (rate) =>
  rate === null ? '–' : `${(rate * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%`;
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const nameOf = (r) => r.shop || `${bankName(r.account.split(':')[0])} · no name given`;

export function table(head, rows, foot, caption) {
  const row = (cells, tag, over = {}) =>
    h(
      'tr',
      over,
      cells.map((c, i) =>
        h(
          i ? tag : 'th',
          {
            ...(i ? {} : { scope: tag === 'th' ? 'col' : 'row' }),
            ...(i && tag === 'th' ? { scope: 'col' } : {}),
            'data-label': tag === 'td' ? head[i] : false,
          },
          c,
        ),
      ),
    );
  return h(
    'table',
    { class: 'sums' },
    h('caption', { class: 'sr' }, caption),
    h('thead', {}, row(head, 'th')),
    h(
      'tbody',
      {},
      rows.map((r) => row(r, 'td')),
    ),
    foot && h('tfoot', {}, row(foot, 'td')),
  );
}

/** Asked once: only you know which deposit is your pay. */
export function askPay(candidates, choose) {
  return h(
    'div',
    { class: 'ask' },
    h('p', {}, 'Which of these deposits is your pay? Without it there is no savings rate.'),
    h(
      'div',
      {},
      candidates
        .slice(0, 4)
        .map((c) =>
          h(
            'button',
            { type: 'button', onclick: () => choose([c.key]) },
            c.times > 1
              ? `${c.name} · ${c.times} deposits of about ${money(c.total / c.times)}`
              : `${c.name} · ${money(c.total)}`,
          ),
        ),
      h('button', { type: 'button', onclick: () => choose([]) }, 'None of these'),
    ),
  );
}

/** By how much a statement misses its own balance, when it prints enough to tell. */
function offBy(s) {
  if (s.adds_up !== false || s.opening == null || s.closing == null || s.added != null) return '';
  const gap = s.opening + s.rows.reduce((n, r) => n + r.amount, 0) - s.closing;
  return gap ? `off by ${s.currency === 'USD' ? dollars(Math.abs(gap)) : money(Math.abs(gap))}` : '';
}
/** Statements left out of the figures, by account: one answer can cover all of an account's. */
export function leftOut(report, accept) {
  const by = new Map();
  for (const s of report.leftOut) {
    const key = [s.bank, s.type, s.last4, s.adds_up === false].join(':');
    by.set(key, [...(by.get(key) ?? []), s]);
  }
  return [...by.values()].map((all) => {
    const [{ bank, type, last4, adds_up }] = all;
    const why =
      adds_up === false
        ? 'do not match the balance they print'
        : 'have a page in dollars that does not add up';
    return h(
      'details',
      { class: 'leftout', open: by.size === 1 },
      h(
        'summary',
        {},
        `${bankName(bank)} ${typeName(type).toLowerCase()}${last4 ? ` ${last4}` : ''}: ${plural(all.length, 'statement')}`,
      ),
      h('p', {}, `Their movements ${why}.`),
      h(
        'ul',
        { class: 'papers' },
        all
          .sort((a, b) => b.end - a.end)
          .map((s) =>
            h(
              'li',
              {},
              h('span', {}, [`Closed ${shortDay(s.end, true)}`, offBy(s)].filter(Boolean).join(', ')),
              h(
                'button',
                {
                  type: 'button',
                  'aria-label': `Count the one closed ${shortDay(s.end, true)}`,
                  onclick: () => accept([s.ref]),
                },
                'Count it',
              ),
            ),
          ),
      ),
      all.length > 1 &&
        h(
          'button',
          { type: 'button', onclick: () => accept(all.map((s) => s.ref)) },
          `Count all ${all.length}`,
        ),
    );
  });
}
const remarks = (report) =>
  [
    report.approximate &&
      'Purchases in dollars are converted with the rate on your BICE statement, so they are approximate.',
    report.unconverted > 0 &&
      `${dollars(report.unconverted)} of purchases are missing: no exchange rate has been read yet.`,
  ]
    .filter(Boolean)
    .map((text) => h('p', { class: 'quiet' }, text));

/** What was kept over several months. A month without pay says nothing about it. */
export function kept(months) {
  const paid = months.filter((m) => m.pay > 0);
  const pay = paid.reduce((n, m) => n + m.pay, 0);
  const saved = paid.reduce((n, m) => n + m.saved, 0);
  return { pay, saved, rate: pay ? saved / pay : null };
}
export function monthTable(report) {
  const most = Math.max(1, ...report.months.map((m) => m.spend));
  const all = kept(report.months);
  return h(
    'article',
    {},
    h('h2', {}, 'Month by month'),
    report.months.length
      ? table(
          ['Month', 'Pay', 'Own spend', 'Saved', 'Rate', 'Invested'],
          report.months.map((m) => [
            monthName(m.month, 'short'),
            m.pay ? money(m.pay) : '–',
            h(
              'span',
              { class: 'amount' },
              money(m.spend),
              h(
                'span',
                { class: 'bar', 'aria-hidden': 'true' },
                h('i', { style: `width:${Math.max(0, (m.spend / most) * 100)}%` }),
              ),
            ),
            m.pay ? money(m.saved) : '–',
            percent(m.rate),
            money(m.invested),
          ]),
          [
            'Total',
            all.pay ? money(all.pay) : '–',
            money(report.total.spend),
            all.pay ? money(all.saved) : '–',
            percent(all.rate),
            money(report.total.invested),
          ],
          'Pay, own spend, savings and investments by month',
        )
      : h('p', { class: 'quiet' }, 'No movements yet. Update your accounts first.'),
    report.months.some((m) => !m.pay) &&
      all.pay > 0 &&
      h('p', { class: 'quiet' }, 'What you saved counts only the months whose pay is known.'),
    remarks(report),
  );
}
export const purchase = (r, open, rank) =>
  h(
    'li',
    {},
    h(
      'button',
      { type: 'button', class: 'purchase', 'data-key': r.key, onclick: (e) => open(r, e.currentTarget) },
      rank && h('span', { class: 'rank' }, String(rank)),
      h(
        'span',
        { class: 'about' },
        h('strong', {}, nameOf(r)),
        h(
          'span',
          { class: 'quiet' },
          [
            shortDay(r.day, true),
            r.category,
            r.dollars > 0 && dollars(r.dollars),
            r.paidBack > 0 && `${money(r.paidBack)} paid back`,
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      ),
      h('b', {}, money(r.own)),
    ),
  );
export const sumLine = (label, value, total) =>
  h('div', { class: `row line${total ? ' total' : ''}` }, h('span', {}, label), h('b', {}, money(value)));

export const periodPicker = (months, period, setPeriod, closed) =>
  h(
    'label',
    { class: 'period' },
    h('span', { class: 'sr' }, 'Period'),
    h(
      'select',
      { onchange: (e) => setPeriod(e.target.value) },
      h('option', { value: '' }, `All ${plural(closed.size, 'closed month')}`),
      months.map((m) =>
        h(
          'option',
          { value: m, selected: m === period },
          `${monthName(m)}${closed.has(m) ? '' : ', still open'}`,
        ),
      ),
    ),
  );

const TABS = [
  ['top', 'Top spends'],
  ['months', 'By month'],
  ['categories', 'Categories'],
  ['back', 'Paid back'],
  ['sent', 'Sent to people'],
  ['all', 'Search'],
];

export function spendingPage({
  report,
  months,
  closed,
  period,
  setPeriod,
  tab,
  setTab,
  open,
  restore,
  paidBack,
  search,
}) {
  const { total, rest } = report;
  const views = {
    top: () => [
      h(
        'p',
        { class: 'quiet' },
        'What cost you most, once refunds and what was paid back are taken out. Press one to correct it.',
      ),
      h(
        'ol',
        { class: 'purchases' },
        report.top.map((r, i) => purchase(r, open, i + 1)),
      ),
      rest.count > 0 &&
        h(
          'details',
          {},
          h('summary', {}, `Everything else: ${plural(rest.count, 'purchase')}, ${money(rest.own)}`),
          rest.categories.map((c) => sumLine(c.name, c.own)),
        ),
      total.refunds > 0 && sumLine('Refunds', -total.refunds),
      sumLine('Own card and debit spend', total.ownCard, true),
    ],
    months: () =>
      report.months.map((m, i) =>
        h(
          'details',
          { open: i === 0, class: 'month' },
          h('summary', {}, h('span', {}, monthName(m.month)), h('b', {}, money(m.ownCard))),
          h(
            'ol',
            { class: 'purchases' },
            m.top.map((r, n) => purchase(r, open, n + 1)),
          ),
          m.others > 0 &&
            sumLine(
              `Everything else: ${plural(m.rows.filter((r) => r.own > 0).length - m.top.length, 'purchase')}`,
              m.others,
            ),
          m.refunds > 0 && sumLine('Refunds', -m.refunds),
          sumLine('Total', m.ownCard, true),
        ),
      ),
    categories: () => [
      h('p', { class: 'quiet' }, 'A purchase stays Unclear until its name, or you, say what it was.'),
      table(
        ['Category', 'Bought', 'Refunds', 'Paid back', 'Own cost'],
        report.categories.map((c) => [
          c.name,
          money(c.bought),
          money(c.refunded),
          money(c.paidBack),
          money(c.own),
        ]),
        ['Total', money(total.gross), money(total.refunds), money(total.paidBack), money(total.ownCard)],
        'What was bought, refunded and paid back in each category',
      ),
    ],
    sent: () => [
      h('p', { class: 'quiet' }, 'Transfers to other people count as spending until you say they do not.'),
      h(
        'ol',
        { class: 'purchases' },
        report.sent.map((r) => purchase({ ...r, category: 'Transfer', dollars: 0, paidBack: 0 }, open)),
      ),
      sumLine('Sent to other people', total.sent, true),
      report.dismissed.length > 0 &&
        h(
          'details',
          {},
          h('summary', {}, `Not counted, because you said so: ${report.dismissed.length}`),
          report.dismissed.map((r) =>
            h(
              'div',
              { class: 'row line' },
              h('span', {}, `${nameOf(r)} · ${shortDay(r.day, true)} · ${money(r.value)}`),
              h('button', { type: 'button', onclick: () => restore(r) }, 'Count it again'),
            ),
          ),
        ),
    ],
  };
  return h(
    'div',
    { class: 'wrap content spend' },
    h(
      'div',
      { class: 'row topline' },
      h('h1', {}, 'Spending'),
      periodPicker(months, period, setPeriod, closed),
    ),
    period
      ? !closed.has(period) &&
          h(
            'p',
            { class: 'flag wide' },
            `${monthName(period)} is still open: some of its statements are not in, so these figures are partial.`,
          )
      : !closed.size &&
          h(
            'p',
            { class: 'flag wide' },
            'No month is closed yet. Choose one above to see what has been read of it.',
          ),
    report.leftOut.length > 0 &&
      h(
        'p',
        {},
        h(
          'a',
          { class: 'link', href: '#todo' },
          `${plural(report.leftOut.length, 'statement')} left out because ${report.leftOut.length === 1 ? 'it does' : 'they do'} not add up. Review in To do`,
        ),
      ),
    h(
      'div',
      { class: 'tabs', role: 'group', 'aria-label': 'View' },
      TABS.map(([key, name]) =>
        h(
          'button',
          { type: 'button', 'aria-pressed': String(tab === key), onclick: () => setTab(key) },
          name,
        ),
      ),
    ),
    tab === 'back'
      ? paidBack()
      : tab === 'all'
        ? search()
        : h(
            'article',
            {},
            report.months.length
              ? views[tab]()
              : h('p', { class: 'quiet' }, 'Nothing here yet. Update your accounts first.'),
            remarks(report),
          ),
  );
}

/** What one purchase was. `save` receives { category, always, paidBack, notSpending }. */
export function purchaseSheet(r, { save, close, sent }) {
  const back = h('input', {
    id: 'paidBack',
    inputmode: 'numeric',
    autocomplete: 'off',
    value: r.paidBack ? String(r.paidBack) : '',
    placeholder: '0',
    'aria-describedby': 'paidBackHelp',
  });
  const category = h(
    'select',
    { id: 'category' },
    CATEGORIES.map((c) => h('option', { selected: c === r.category }, c)),
  );
  const always = h('input', { type: 'checkbox', id: 'always', checked: !!r.shop, disabled: !r.shop });
  const by = h('input', {
    id: 'paidBy',
    autocomplete: 'off',
    maxlength: 40,
    value: r.by ?? '',
    placeholder: 'Friends, work…',
  });
  const error = h('p', { class: 'error', role: 'alert' });
  const submit = (e) => {
    e.preventDefault();
    if (sent) return;
    const digits = back.value.replace(/[\s$.]/g, '');
    if (digits && !/^\d{1,12}$/.test(digits))
      return (error.textContent = 'Enter a whole amount in pesos, such as 25.000.');
    if (Number(digits) > r.bought)
      return (error.textContent = `It cannot be more than the purchase: ${money(r.bought)}.`);
    save({
      category: category.value === r.category ? null : category.value,
      always: always.checked,
      paidBack:
        Number(digits || 0) === r.paidBack && by.value.trim() === (r.by ?? '') ? null : Number(digits || 0),
      by: by.value.trim(),
    });
  };
  return h(
    'dialog',
    { class: 'sheet', 'aria-labelledby': 'purchaseTitle' },
    h('h2', { id: 'purchaseTitle' }, nameOf(r)),
    h(
      'p',
      { class: 'quiet' },
      `${money(r.bought ?? r.own)} · ${shortDay(r.day, true)} · ${bankName(r.account.split(':')[0])}`,
    ),
    h(
      'form',
      { onsubmit: submit, novalidate: true },
      !sent && [
        h('label', { for: 'category' }, 'What was it?'),
        category,
        r.shop && h('label', { class: 'check', for: 'always' }, always, 'Every purchase from this shop'),
        h('label', { for: 'paidBack' }, 'How much was paid back to you?'),
        back,
        h('p', { class: 'quiet', id: 'paidBackHelp' }, 'It is taken out of your own spend.'),
        h('label', { for: 'paidBy' }, 'Who paid you back?'),
        by,
      ],
      error,
      h(
        'div',
        { class: 'buttons' },
        !sent && h('button', { class: 'primary' }, 'Save'),
        h('button', { type: 'button', onclick: () => save({ notSpending: true }) }, 'This was not spending'),
        h('button', { type: 'button', onclick: close }, 'Cancel'),
      ),
    ),
  );
}

const CELL = {
  found: ['●', 'Read'],
  empty: ['○', 'Read, no movements'],
  wrong: ['!', 'Does not add up'],
  missing: ['✕', 'Missing'],
  later: ['·', 'Not issued yet'],
  none: ['', 'Nothing expected'],
};
export function coverageGrid(c) {
  if (!c.rows.length) return null;
  const short = (m) =>
    new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  return h(
    'section',
    { class: 'coverage', id: 'coverage' },
    h('h2', {}, 'Statements read'),
    h(
      'p',
      { class: 'quiet' },
      c.missing
        ? `${plural(c.missing, 'statement')} missing. If your bank does not email it, download it there and add the PDF.`
        : 'Every statement expected so far has been read.',
    ),
    h(
      'div',
      { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Statements by account and month' },
      h(
        'table',
        {},
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            h('th', { scope: 'col' }, 'Account'),
            c.months.map((m) => h('th', { scope: 'col' }, short(m))),
          ),
        ),
        h(
          'tbody',
          {},
          c.rows.map((r) =>
            h(
              'tr',
              {},
              h('th', { scope: 'row' }, r.name, r.last4 && h('span', { class: 'quiet' }, ` ${r.last4}`)),
              r.cells.map((x, i) =>
                h(
                  'td',
                  { class: `is-${x}`, title: `${monthName(c.months[i])}: ${CELL[x][1]}` },
                  h('span', { 'aria-hidden': 'true' }, CELL[x][0]),
                  h('span', { class: 'sr' }, CELL[x][1]),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
    h(
      'p',
      { class: 'quiet key' },
      ['found', 'empty', 'wrong', 'missing', 'later'].map((k) =>
        h('span', {}, h('b', { class: `is-${k}`, 'aria-hidden': 'true' }, CELL[k][0]), ` ${CELL[k][1]}`),
      ),
    ),
  );
}
