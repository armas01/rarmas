// To do: what Saldo needs from you, one question at a time.
import { inShort } from './receipts.js';
import { bankName } from './banks.js';
import { CATEGORIES } from './categories.js';
import { h, money, shortDay } from './dom.js';
import { changedSince, shopsToName, unclearShops } from './flow.js';
import { askPay, monthName, nameOf, plural } from './spend.js';
import { review } from './reimbursed.js';

const SENDERS_AT_ONCE = 8;
const SHOPS_AT_ONCE = 6;
const TITLES = {
  changed: 'A month you closed has changed',
  locked: 'Open locked statements',
  pay: 'Find your pay',
  senders: 'Say what people sent you money for',
  arrived: 'Money you were owed arrived',
  back: 'Find what was paid back',
  unclear: 'Name unclear shops',
  bring: 'Get a statement no one sends you',
  missing: 'Add missing statements',
};
/** What a deposit can be: [as it is kept, in words]. */
export const SENT = [
  ['in', 'Money for me'],
  ['back', 'It pays me back'],
  ['mine', 'My own money'],
  ['pay', 'My pay'],
];
const titleOf = (t) => (t.month ? `${TITLES[t.kind]} in ${monthName(t.month)}` : TITLES[t.kind]);

/** Shops nobody could name, the dearest first. One answer settles each. With `worth` 0, all of them. */
export function shopsView(report, name, worth) {
  const shops = worth === 0 ? unclearShops(report) : shopsToName(report);
  return [
    h('p', {}, 'One answer covers every purchase from that shop, past and future.'),
    h(
      'ul',
      { class: 'shops' },
      shops.slice(0, SHOPS_AT_ONCE).map((s) =>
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
              `${plural(s.times, 'purchase')}, ${money(s.total)}, last on ${shortDay(s.last.day)}${s.receipt ? `. Receipt: ${inShort(s.receipt)}` : ''}`,
            ),
          ),
          h(
            'select',
            {
              'aria-label': `What is ${s.name}?`,
              onchange: (e) => e.target.value && name(s.key, e.target.value),
            },
            h('option', { value: '' }, 'Choose…'),
            CATEGORIES.filter((c) => c !== 'Unclear' && c !== 'Fees').map((c) => h('option', {}, c)),
          ),
        ),
      ),
    ),
  ];
}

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
    pay: () => askPay(app.candidates, app.choosePay),
    senders: () => [
      h(
        'p',
        {},
        'Until you say, it counts as money that came in. One answer covers every deposit from that person, past and future.',
      ),
      h(
        'ul',
        { class: 'shops' },
        app.senders.slice(0, SENDERS_AT_ONCE).map((s) =>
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
                `${plural(s.times, 'deposit')}, ${money(s.total)}, last on ${shortDay(s.last, true)}`,
              ),
            ),
            h(
              'select',
              {
                'aria-label': `What is the money from ${s.name}?`,
                onchange: (e) => e.target.value && app.nameSender(s.key, e.target.value),
              },
              h('option', { value: '' }, 'Choose…'),
              SENT.map(([value, label]) => h('option', { value }, label)),
            ),
          ),
        ),
      ),
    ],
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
    unclear: () => shopsView(report, app.nameShop),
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
      { class: 'todo' },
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
        h('a', { class: 'link', href: '#money' }, 'See your money'),
      ),
    );
  return h(
    'div',
    { class: 'todo' },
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
