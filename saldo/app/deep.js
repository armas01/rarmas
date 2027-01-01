// Behind every figure: a sheet that opens layer by layer, from a total down to one purchase, and back.
import { bankName } from './banks.js';
import { shopKey } from './categories.js';
import { h, money, shortDay } from './dom.js';
import { monthOf } from './report.js';
import { kept, monthName, nameOf, percent, plural, purchase, remarks, sumLine } from './spend.js';

const ALL = 'all';
const LONG = 60;
const sum = (list, of) => list.reduce((n, x) => n + of(x), 0);
export const periodName = (month) => (month === ALL ? 'All closed months' : monthName(month));
const rowsOf = (report) => report.months.flatMap((m) => m.rows);

/** The sheet. `context()` gives the figures as they are now, so a correction shows at once in every layer. */
export function createDeep(context) {
  const layers = [];
  let dialog = null;

  function draw(focus) {
    const views = layers.map((view) => view(app));
    const { title, figure, note, body } = views.at(-1);
    const back = views.length > 1;
    const at = dialog.scrollTop;
    dialog.replaceChildren(
      h(
        'header',
        {},
        back
          ? h(
              'button',
              {
                type: 'button',
                class: 'back',
                'aria-label': `Back to ${views.at(-2).title}`,
                onclick: app.back,
              },
              '‹',
            )
          : h('span'),
        h('h2', { id: 'deepTitle', tabindex: '-1' }, title),
        h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: app.close }, '×'),
      ),
      figure !== undefined && h('p', { class: 'figure' }, figure),
      note && h('p', { class: 'quiet' }, note),
      h('div', { class: 'layer' }, body),
    );
    for (const gone of [...dialog.childNodes].filter((n) => n.nodeType === 3)) gone.remove();
    dialog.scrollTop = focus ? 0 : at;
    if (focus) dialog.querySelector('#deepTitle').focus({ preventScroll: true });
  }
  const app = {
    get now() {
      return context();
    },
    open(view) {
      layers.push(view);
      if (!dialog) {
        dialog = h('dialog', { class: 'sheet deep', 'aria-labelledby': 'deepTitle' });
        // The second click of a double click lands on what the first one opened. It is not a choice.
        dialog.addEventListener('click', (e) => e.detail > 1 && e.stopPropagation(), true);
        dialog.addEventListener('click', (e) => e.target === dialog && app.close());
        dialog.addEventListener('close', () => {
          dialog.remove();
          dialog = null;
          layers.length = 0;
        });
        document.body.append(dialog);
        dialog.showModal();
      }
      draw(true);
    },
    /** The same view for another month, in place. */
    swap(view) {
      layers[layers.length - 1] = view;
      draw(true);
    },
    back() {
      layers.pop();
      draw(true);
    },
    close: () => dialog?.close(),
    refresh: () => dialog && draw(false),
  };
  return app;
}

/** A row that opens what is behind it. `value`: an amount, or words when there is none. */
export const drill = (label, value, open, about) =>
  h(
    'button',
    { type: 'button', class: 'drill', onclick: open },
    h('span', {}, h('strong', {}, label), about && h('span', { class: 'quiet' }, about)),
    h('b', {}, typeof value === 'string' ? value : money(value)),
  );

/** One small bar for each closed month. `value` gives null for a month nobody knows. Pressing one shows the same thing in that month. */
function trend(app, month, value, view) {
  const months = [...app.now.report.months].reverse();
  if (months.length < 2) return null;
  const bars = months.map((m) => ({ month: m.month, value: value(m) }));
  const most = Math.max(1, ...bars.map((b) => Math.abs(b.value)));
  const known = bars.filter((b) => b.value !== null);
  const average = sum(known, (b) => b.value) / Math.max(1, known.length);
  return h(
    'div',
    { class: 'trend' },
    h(
      'p',
      { class: 'quiet' },
      known.length ? `${money(average)} in an average month` : 'No month is known yet',
    ),
    h(
      'div',
      { role: 'group', 'aria-label': 'By month' },
      bars.map((b) =>
        h(
          'button',
          {
            type: 'button',
            'aria-label': `${monthName(b.month)}: ${b.value === null ? 'not known' : money(b.value)}`,
            title: `${monthName(b.month, 'short')}: ${b.value === null ? 'not known' : money(b.value)}`,
            'aria-current': b.month === month ? 'true' : false,
            onclick: () => app.swap(view(b.month)),
          },
          h('i', {
            class: b.value < 0 ? 'minus' : '',
            style: `height:${b.value ? Math.max(3, (Math.abs(b.value) / most) * 100) : 0}%`,
          }),
          h('span', {}, monthName(b.month, 'short').slice(0, 1)),
        ),
      ),
    ),
  );
}
const empty = (text = 'Nothing here.') => h('p', { class: 'quiet' }, text);
const list = (rows) => h('ol', { class: 'purchases' }, rows);

/** Movements by who is on the other side. One that appears once is shown itself. */
function byShop(rows, one, many) {
  const groups = new Map();
  for (const r of rows) {
    const key = shopKey(r.shop) || r.key;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return list(
    [...groups]
      .map(([key, mine]) => ({ key, mine, total: sum(mine, (r) => r.own) }))
      .sort((a, b) => b.total - a.total)
      .map(({ key, mine, total }) =>
        mine.length === 1
          ? one(mine[0])
          : h(
              'li',
              {},
              drill(nameOf(mine[0]), total, () => many(key, nameOf(mine[0])), plural(mine.length, 'time')),
            ),
      ),
  );
}

/** What a period's own spend is made of, the largest first. It adds up to it. */
export const partsOfSpend = (r) =>
  [
    ...r.categories.map((c) => ({ name: c.name, value: c.own, kind: 'category' })),
    { name: 'Sent to people', value: r.total.sent, kind: 'sent' },
    { name: 'Account fees', value: r.total.fees, kind: 'fees' },
  ]
    .filter((p) => p.value)
    .sort((a, b) => b.value - a.value);

export const partView = ({ kind, name }, month) =>
  kind === 'sent' ? sentView(month) : kind === 'fees' ? itemsView('fees', month) : categoryView(name, month);

export const spentView = (month) => (app) => {
  const r = app.now.of(month);
  return {
    title: 'What you spent',
    figure: money(r.total.spend),
    note: periodName(month),
    body: [
      trend(app, month, (m) => m.spend, spentView),
      partsOfSpend(r).map((p) => drill(p.name, p.value, () => app.open(partView(p, month)))),
      sumLine('Own spend', r.total.spend, true),
      h(
        'div',
        { class: 'buttons' },
        h('button', { type: 'button', onclick: () => app.open(purchasesView(month)) }, 'Every purchase'),
        h('button', { type: 'button', onclick: () => app.open(addsUpView(month)) }, 'How it adds up'),
      ),
      remarks(r),
    ],
  };
};

/** Cards paid without a statement to read: their purchases are in no figure, and it has to be said. */
export const blindNote = ({ blind }) =>
  blind.total > 0 &&
  h(
    'p',
    { class: 'hint' },
    `${money(blind.total)} went to a card whose statements Saldo does not have. What you bought with it is missing here.`,
  );

export const addsUpView = (month) => (app) => {
  const { total } = app.now.of(month);
  const line = (label, value, view) =>
    value ? drill(label, value, () => app.open(view)) : sumLine(label, value);
  return {
    title: 'How own spend adds up',
    note: periodName(month),
    body: [
      line('Card and debit purchases', total.gross, purchasesView(month)),
      line('Refunds', -total.refunds, itemsView('refunds', month)),
      drill('Paid back to you', -total.paidBack, () => app.open(backView(month))),
      line('Sent to other people', total.sent, sentView(month)),
      line('Account fees', total.fees, itemsView('fees', month)),
      sumLine('Own spend', total.spend, true),
      total.cards > 0 && [
        h('h3', { class: 'minor' }, 'Not part of it'),
        drill(
          'Paid to your cards',
          total.cards,
          () => app.open(itemsView('cards', month)),
          'Debt, not spending',
        ),
      ],
      blindNote(app.now.of(month)),
      total.espp + total.wellbeing > 0 &&
        h(
          'p',
          { class: 'quiet' },
          `From your payslip: ${money(total.espp)} of ESPP counts as pay and as invested, and ${money(total.wellbeing)} of wellbeing is taken out of your pay.`,
        ),
    ],
  };
};

export const categoryView = (name, month) => (app) => {
  const r = app.now.of(month);
  const c = r.categories.find((x) => x.name === name);
  const rows = rowsOf(r).filter((x) => x.category === name);
  const inMonth = (m) =>
    sum(
      m.rows.filter((x) => x.category === name),
      (x) => x.own,
    );
  return {
    title: name,
    figure: money(c?.own ?? 0),
    note: `${periodName(month)}, ${plural(rows.length, 'purchase')}`,
    body: [
      trend(app, month, inMonth, (m) => categoryView(name, m)),
      name === 'Unclear' &&
        empty(
          'Nothing in their names says what these were. Open one and choose; it applies to the whole shop.',
        ),
      rows.length
        ? byShop(
            rows,
            (x) => purchase(x, app.now.edit),
            (key, shop) => app.open(shopView(key, shop, month)),
          )
        : empty('Nothing bought.'),
      c?.refunded > 0 && drill('Refunds', -c.refunded, () => app.open(itemsView('refunds', month))),
    ],
  };
};

export const shopView = (key, name, month) => (app) => {
  const mine = (r) => rowsOf(r).filter((x) => (shopKey(x.shop) || x.key) === key);
  const rows = mine(app.now.of(month)).sort((a, b) => b.day - a.day);
  const others = mine(app.now.report)
    .filter((x) => month !== ALL && monthOf(x.day) !== month)
    .sort((a, b) => b.day - a.day);
  return {
    title: name,
    figure: money(sum(rows, (x) => x.own)),
    note: `${periodName(month)}, ${plural(rows.length, 'purchase')}`,
    body: [
      trend(
        app,
        month,
        (m) =>
          sum(
            m.rows.filter((x) => (shopKey(x.shop) || x.key) === key),
            (x) => x.own,
          ),
        (m) => shopView(key, name, m),
      ),
      rows.length ? list(rows.map((x) => purchase(x, app.now.edit))) : empty('Nothing bought here.'),
      others.length > 0 &&
        h(
          'details',
          {},
          h('summary', {}, `${plural(others.length, 'purchase')} in other months`),
          list(others.slice(0, LONG).map((x) => purchase(x, app.now.edit))),
        ),
    ],
  };
};

export const purchasesView = (month) => (app) => {
  const r = app.now.of(month);
  const rows = rowsOf(r).sort((a, b) => b.own - a.own || b.day - a.day);
  return {
    title: 'Every purchase',
    figure: money(r.total.ownCard + r.total.refunds),
    note: `${periodName(month)}, ${plural(rows.length, 'purchase')}, the dearest first. What was paid back is already taken out.`,
    body: rows.length
      ? [
          list(rows.slice(0, LONG).map((x, i) => purchase(x, app.now.edit, i + 1))),
          rows.length > LONG &&
            h(
              'details',
              {},
              h('summary', {}, `${rows.length - LONG} smaller ones`),
              list(rows.slice(LONG).map((x, i) => purchase(x, app.now.edit, LONG + i + 1))),
            ),
        ]
      : empty('No purchases.'),
  };
};

const transfer = (r) => ({ ...r, category: 'Transfer', dollars: 0, paidBack: 0 });
export const sentView = (month) => (app) => {
  const r = app.now.of(month);
  const edit = (x, from) => app.now.edit(x, from, true);
  return {
    title: 'Sent to people',
    figure: money(r.total.sent),
    note: `${periodName(month)}. Transfers between your own accounts are never here. If one is, open it and say so.`,
    body: [
      trend(app, month, (m) => m.sent, sentView),
      r.sent.length
        ? byShop(
            r.sent.map(transfer),
            (x) => purchase(x, edit),
            (key, name) =>
              app.open((inner) => {
                const mine = inner.now.of(month).sent.filter((x) => (shopKey(x.shop) || x.key) === key);
                return {
                  title: name,
                  figure: money(sum(mine, (x) => x.own)),
                  note: `${periodName(month)}, ${plural(mine.length, 'transfer')}`,
                  body: mine.length
                    ? list(mine.map((x) => purchase(transfer(x), edit)))
                    : empty('These are not counted as spending.'),
                };
              }),
          )
        : empty('Nothing was sent to other people.'),
      r.dismissed.length > 0 &&
        h(
          'details',
          {},
          h('summary', {}, `Not counted, because you said so: ${r.dismissed.length}`),
          r.dismissed.map((x) =>
            h(
              'div',
              { class: 'row line' },
              h(
                'span',
                {},
                `${nameOf(x)}, ${shortDay(x.day, true)}, ${money(x.value)}${x.ownTo ? ', your own account' : ''}`,
              ),
              h('button', { type: 'button', onclick: () => app.now.restore(x) }, 'Count it again'),
            ),
          ),
        ),
    ],
  };
};

const ITEMS = {
  fees: ['Account fees', 'What your banks charged, as printed on their statements.'],
  refunds: ['Refunds', 'Money shops gave back. It is taken out of what you spent.'],
  invested: ['Invested', 'Money put into investments, less what came out. It is never spending.'],
  pay: ['Your pay', 'The deposits that are your pay.'],
  cards: [
    'Paid to your cards',
    'Never part of what you spent: the purchases are, in the month you made them.',
  ],
};
export const itemsView = (kind, month) => (app) => {
  const r = app.now.of(month);
  const [title, about] = ITEMS[kind];
  return {
    title,
    figure: money(r.total[kind]),
    note: `${periodName(month)}. ${about}`,
    body: [
      trend(
        app,
        month,
        (m) => m[kind],
        (m) => itemsView(kind, m),
      ),
      r.items[kind].length
        ? r.items[kind].map((x) =>
            sumLine(
              `${x.shop || 'No name given'}, ${shortDay(x.day, true)}${x.account ? `, ${bankName(x.account.split(':')[0])}` : ''}`,
              x.value,
            ),
          )
        : empty(),
      sumLine(title, r.total[kind], true),
    ],
  };
};

export const leftView = (month) => (app) => {
  const { total, months } = app.now.of(month);
  const all = kept(months);
  return {
    title: 'What you kept',
    figure: money(all.saved),
    note: `${periodName(month)}, ${percent(all.rate)} of your pay.`,
    body: [
      drill('Your pay', all.pay, () => app.open(itemsView('pay', month))),
      drill('Own spend', -(all.pay - all.saved), () => app.open(spentView(month))),
      sumLine('Kept', all.saved, true),
      total.invested !== 0 && [
        drill('Of it, invested', total.invested, () => app.open(itemsView('invested', month))),
        sumLine('Left in your accounts', all.saved - total.invested),
      ],
    ],
  };
};

export const dayView = (day, month) => (app) => {
  const r = app.now.of(month);
  const on = (x) => new Date(x.day * 86400000).getUTCDate() === day;
  const bought = rowsOf(r).filter(on);
  const sent = r.sent.filter(on);
  const rest = [
    ...r.items.fees.filter(on),
    ...r.items.refunds.filter(on).map((x) => ({ ...x, value: -x.value })),
  ];
  return {
    title: `${day} ${monthName(month)}`,
    figure: money(r.months[0]?.days[day] ?? 0),
    note: 'What you spent that day.',
    body: [
      list([
        ...bought.map((x) => purchase(x, app.now.edit)),
        ...sent.map((x) => purchase(transfer(x), (y, from) => app.now.edit(y, from, true))),
      ]),
      rest.map((x) => sumLine(x.shop || 'Fee', x.value)),
      !bought.length && !sent.length && !rest.length && empty('Nothing that day.'),
    ],
  };
};

export const backView = (month) => (app) => ({
  title: 'Paid back to you',
  note: periodName(month),
  body: app.now.paidBack(app.now.of(month)),
});
export const searchView = (app) => ({ title: 'Find a movement', body: app.now.search() });

/** What is in your accounts, invested or owed, account by account. */
export const haveView = (kind) => (app) => {
  const { name, value, accounts } = app.now.have.find((x) => x.kind === kind);
  return {
    title: name,
    figure: money(value),
    note: 'As printed on each account’s last statement.',
    body: accounts.length
      ? accounts.map((a) => (a.open ? drill(a.name, a.value, a.open, a.about) : sumLine(a.name, a.value)))
      : empty(),
  };
};

/** The parts that add up to what a month added to your savings. */
export const SAVED = [
  ['added', 'Put into investments'],
  ['cash', 'Left in your accounts'],
  ['cards', 'Change in what you owe on cards'],
];
const SAID = {
  net: [
    'Added to your savings',
    'Measured on your statements: what you invested, plus how much your accounts grew, less how much your card debt grew.',
  ],
  added: ['Put into investments', 'Deposits less withdrawals. What they earned is apart.'],
  cash: [
    'Left in your accounts',
    'What came in less what went out of your checking accounts in pesos, by their statements.',
  ],
  cards: [
    'Change in what you owe on cards',
    'Below zero, you bought more with your cards than you paid them.',
  ],
  earned: [
    'What your savings earned',
    'The change in value that you did not put in yourself, and the interest your bank paid.',
  ],
};
/** Some investment said what the month gave, or a bank paid interest. Otherwise zero would be a guess. */
export const earnedKnown = (s) =>
  s.interest > 0 || !s.investments.length || s.investments.some((i) => i.earned !== null);
export const savedView =
  (month, part = 'net') =>
  (app) => {
    const s = app.now.savings(month);
    const [title, about] = SAID[part];
    const account = (key) => app.now.ledger.accounts.find((a) => a.key === key);
    const name = (key) => app.now.nameOf(account(key));
    const open = (key) => (e) => app.now.openAccount(account(key), e.currentTarget);
    const nothing = (list, of) => list.every((x) => !of(x));
    const bodies = {
      net: () => [
        SAVED.map(([p, label]) => drill(label, s[p], () => app.open(savedView(month, p)))),
        sumLine(title, s.net, true),
      ],
      added: () =>
        nothing(s.investments, (i) => i.added)
          ? empty('Nothing went in or out.')
          : s.investments.map((i) => [
              drill(
                name(i.key),
                i.added,
                open(i.key),
                i.fromBank && 'By your bank: its own statement is not here yet',
              ),
              i.items.length > 0 &&
                h(
                  'details',
                  {},
                  h('summary', {}, plural(i.items.length, 'movement')),
                  i.items.map((x) =>
                    sumLine(`${shortDay(x.day, true)}${x.shop ? `, ${x.shop}` : ''}`, x.value),
                  ),
                ),
            ]),
      cash: () => s.accounts.map((a) => drill(name(a.key), a.change, open(a.key))),
      cards: () =>
        s.debts.length ? s.debts.map((d) => drill(name(d.key), d.change, open(d.key))) : empty('No cards.'),
      earned: () => [
        s.investments.map((i) =>
          i.earned === null
            ? h(
                'div',
                { class: 'row line' },
                h('span', {}, name(i.key)),
                h(
                  'b',
                  { class: 'quiet' },
                  app.now.onDemand(account(i.key)) ? 'Month not known' : 'Not here yet',
                ),
              )
            : drill(name(i.key), i.earned, open(i.key)),
        ),
        s.interest > 0 && sumLine('Interest paid by your bank', s.interest),
        earnedKnown(s) && sumLine('Earned', s.earned, true),
        app.now.ledger.accounts.some((a) => a.type === 'investment' && a.gain !== null) && [
          h('h3', { class: 'minor' }, 'In all, up to now'),
          app.now.ledger.accounts
            .filter((a) => a.type === 'investment' && a.gain !== null)
            .map((a) =>
              drill(
                name(a.key),
                a.gain,
                open(a.key),
                `Since ${shortDay(a.since, true)}, on ${money(a.put_in)} put in`,
              ),
            ),
        ],
        s.investments.some((i) => i.earned === null && app.now.onDemand(account(i.key))) &&
          empty(
            'Fintual tells its value only when you ask for its certificates. Ask for both about once a month, and each month’s earnings appear here.',
          ),
      ],
    };
    return {
      title,
      figure: part === 'earned' && !earnedKnown(s) ? 'Not known yet' : money(s[part]),
      note: `${periodName(month)}. ${about}`,
      body: [
        trend(
          app,
          month,
          (m) => {
            const one = app.now.savings(m.month);
            return part === 'earned' && !earnedKnown(one) ? null : one[part];
          },
          (m) => savedView(m, part),
        ),
        bodies[part](),
      ],
    };
  };
