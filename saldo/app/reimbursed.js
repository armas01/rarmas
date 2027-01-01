// What was paid back to you, and the ten-at-a-time review that finds the rest.
import { applyAnswer, hintsFor, readAnswer } from './answers.js';
import { bankName } from './banks.js';
import { h, money, shortDay } from './dom.js';
import { monthName, plural, purchase, sumLine, table } from './spend.js';

const AT_ONCE = 10;
const SMALL = 0.02; // of everything bought: below this, going on is not worth it
const WHY = { you: '', rule: 'Your rule', payslip: 'Your payslip' };
const share = (part, whole) =>
  whole ? `${((part / whole) * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%` : '–';

/** state: { text, says, error, undo }, kept by the page between drawings. */
export function review({ report, decisions, state, decide, undo, open }) {
  const rows = report.open.slice(0, AT_ONCE);
  const left = report.open.reduce((n, r) => n + r.own, 0);
  const enough = rows.length > 0 && left < report.total.gross * SMALL;
  const input = h('input', {
    id: 'answer',
    autocomplete: 'off',
    value: state.text ?? '',
    placeholder: '1,2,4 reimbursed',
    'aria-describedby': 'answerHelp answerError',
  });
  const error = h('p', { class: 'error', id: 'answerError', role: 'alert' }, state.error ?? '');
  const apply = (answer) => decide(applyAnswer(decisions, rows, answer), answer);
  const submit = (e) => {
    e.preventDefault();
    const answer = readAnswer(input.value, rows);
    if (answer.error) {
      error.textContent = answer.error;
      input.setAttribute('aria-invalid', 'true');
      return;
    }
    apply(answer);
  };
  return h(
    'article',
    { class: 'review' },
    h('h2', {}, rows.length ? 'Were any of these paid back?' : 'Every purchase is settled'),
    state.says &&
      h(
        'p',
        { class: 'said', role: 'status' },
        state.says,
        h('button', { type: 'button', onclick: undo }, 'Undo'),
      ),
    rows.length > 0 && [
      enough
        ? h(
            'p',
            { class: 'quiet' },
            `You can stop here: the ${plural(report.open.length, 'purchase')} left add up to only ${money(left)}.`,
          )
        : h(
            'p',
            { class: 'quiet' },
            `Your ${rows.length} dearest without an answer, of ${report.open.length}.`,
          ),
      h(
        'ol',
        { class: 'purchases' },
        rows.map((r, i) => {
          const hint = hintsFor(r, report.rows, report.received);
          const row = purchase(r, open, i + 1);
          if (hint) row.querySelector('.about').append(h('span', { class: 'hint' }, hint));
          return row;
        }),
      ),
      h(
        'form',
        { class: 'answer', onsubmit: submit, novalidate: true },
        h('label', { for: 'answer' }, 'Your answer'),
        h('div', {}, input, h('button', { class: 'primary' }, 'Save answer')),
        error,
        h(
          'p',
          { class: 'quiet', id: 'answerHelp' },
          'Also “3: 50k from friends”, “2 by work; 5 mine”, “4 owed by Ana” or “fuel is always reimbursed”. Without an amount it counts in full.',
        ),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'rest',
          onclick: () =>
            apply({
              set: [],
              mine: rows,
              rules: [],
              says: `${plural(rows.length, 'purchase')} marked as yours`,
            }),
        },
        rows.length === 1
          ? 'It was mine'
          : `All ${rows.length} were mine${report.open.length > rows.length ? ', show the next' : ''}`,
      ),
    ],
  );
}

/** What was paid back, for the Spending page. Finding more of it happens in To do. */
export function paidBackView({ report, open, decisions, removeRule }) {
  const { back, total, received, owed } = report;
  const fromPeople = back.rows.filter((r) => r.why !== 'payslip').reduce((n, r) => n + r.paidBack, 0);
  const sentToYou = received.reduce((n, r) => n + r.amount, 0);
  const rules = decisions.rules ?? [];
  const ruleName = (r) => r.category ?? `Shops called “${r.shop}”`;
  return h(
    'div',
    {},
    h(
      'div',
      { class: 'headline' },
      h('p', { class: 'big' }, money(total.paidBack)),
      h(
        'p',
        {},
        `was paid back to you, ${share(total.paidBack, total.gross)} of the ${money(total.gross)} you bought.`,
      ),
      back.unmatched > 0 &&
        h(
          'p',
          { class: 'quiet' },
          `Your payslips hold ${money(back.unmatched)} more of wellbeing that fits no gym purchase. Set the gym’s category in Spending and it will match.`,
        ),
    ),
    report.open.length > 0 &&
      h(
        'p',
        {},
        h(
          'a',
          { class: 'link', href: '#todo' },
          `${plural(report.open.length, 'purchase')} without an answer. Go through them in To do`,
        ),
      ),
    owed.rows.length > 0 &&
      h(
        'article',
        {},
        h('h2', {}, 'Owed to you'),
        h('p', { class: 'quiet' }, 'Still counted as your spend until it arrives.'),
        h(
          'ol',
          { class: 'purchases' },
          owed.rows.map((r) => {
            const row = purchase({ ...r, own: r.due }, () => open(r));
            row.querySelector('.about .quiet').textContent = [
              shortDay(r.day, true),
              r.by && `by ${r.by}`,
              r.arrived && 'it seems to have arrived',
            ]
              .filter(Boolean)
              .join(', ');
            return row;
          }),
        ),
        sumLine('Owed to you', owed.total, true),
      ),
    h(
      'div',
      { class: 'grid' },
      h(
        'article',
        {},
        h('h2', {}, 'By month'),
        total.gross
          ? table(
              ['Month', 'Bought', 'Paid back', 'Share'],
              report.months
                .filter((m) => m.gross || m.paidBack)
                .map((m) => [
                  monthName(m.month, 'short'),
                  money(m.gross),
                  money(m.paidBack),
                  share(m.paidBack, m.gross),
                ]),
              ['Total', money(total.gross), money(total.paidBack), share(total.paidBack, total.gross)],
              'Bought and paid back by month of purchase',
            )
          : h('p', { class: 'quiet' }, 'Nothing bought in this period.'),
      ),
      h(
        'article',
        {},
        h('h2', {}, 'Who paid you back'),
        back.people.length
          ? back.people.map((p) =>
              sumLine(`${p.name || 'Not said'}, ${plural(p.times, 'purchase')}`, p.amount),
            )
          : h('p', { class: 'quiet' }, 'Nobody yet. Answer To do and it fills in.'),
        back.people.length > 0 && sumLine('Paid back to you', total.paidBack, true),
      ),
    ),
    h(
      'article',
      {},
      h('h2', {}, 'What was paid back'),
      back.rows.length
        ? h(
            'ol',
            { class: 'purchases' },
            back.rows.map((r) => {
              const row = purchase({ ...r, own: r.paidBack, paidBack: 0 }, () => open(r));
              row.querySelector('.about .quiet').textContent = [
                shortDay(r.day, true),
                r.paidBack < r.bought ? `of ${money(r.bought)}` : 'in full',
                r.by,
                WHY[r.why],
              ]
                .filter(Boolean)
                .join(', ');
              return row;
            }),
          )
        : h('p', { class: 'quiet' }, 'Nothing marked yet.'),
    ),
    received.length > 0 &&
      h(
        'article',
        {},
        h('h2', {}, 'Money others sent you'),
        h(
          'p',
          { class: 'quiet' },
          `Deposits that are not your pay. They may be what you were paid back, so compare: ${money(sentToYou)} arrived, and you marked ${money(fromPeople)} as paid back outside your payslip.`,
        ),
        h(
          'details',
          {},
          h('summary', {}, plural(received.length, 'deposit')),
          received.map((r) =>
            h(
              'div',
              { class: 'row line' },
              h('span', {}, `${r.shop || bankName(r.account.split(':')[0])}, ${shortDay(r.day, true)}`),
              h('b', {}, money(r.amount)),
            ),
          ),
        ),
      ),
    rules.length > 0 &&
      h(
        'article',
        {},
        h('h2', {}, 'Always paid back'),
        rules.map((r) =>
          h(
            'div',
            { class: 'row line' },
            h('span', {}, [ruleName(r), r.by && `by ${r.by}`].filter(Boolean).join(', ')),
            h(
              'button',
              {
                type: 'button',
                'aria-label': `Remove the rule for ${ruleName(r)}`,
                onclick: () => removeRule(r),
              },
              'Remove',
            ),
          ),
        ),
      ),
  );
}
