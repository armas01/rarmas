// What is happening in one account, drawn. Everything comes from its statements; what they do not tell is said.
import { art } from './art.js';
import { bankName, kindName } from './banks.js';
import { dollars, h, money, shortDay } from './dom.js';
import { personIn } from './flows.js';
import { isCard, monthOf, nextMonth } from './report.js';
import { brief, color, grid, plot } from './measure.js';
import { shortMonth, spanOf, titleOf } from './periods.js';
import { accountName, isValued } from './ledger.js';
import { bankTotal, ending } from './accounts.js';

const dayOf = (month) => Date.parse(`${month}-01T00:00:00Z`) / 86400000;
const TOUCH = 4; // days between two statements that still follow each other
const add = (list, of) => list.reduce((n, x) => n + of(x), 0);

/** The balance after each movement, statement by statement. A break where one is missing. */
export function balances(statements, movements) {
  const runs = [];
  let last = null;
  for (const s of [...statements]
    .filter((x) => x.opening !== null && x.closing !== null)
    .sort((a, b) => a.end - b.end)) {
    const from = s.start ?? s.end - 30;
    if (!last || from - last.end > TOUCH) runs.push([{ day: from, balance: s.opening }]);
    const run = runs.at(-1);
    let balance = s.opening;
    for (const m of movements
      .filter((x) => x.day >= from && x.day <= s.end && (!last || x.day > last.end || from === x.day))
      .sort((a, b) => a.day - b.day)) {
      balance += m.amount;
      run.push({ day: m.day, balance, m });
    }
    if (run.at(-1).balance !== s.closing || run.at(-1).day !== s.end)
      run.push({ day: s.end, balance: s.closing });
    last = s;
  }
  return runs;
}

function ticks(from, to, x, height) {
  let out = '';
  const many = (to - from) / 31;
  for (let month = monthOf(from), k = 0; dayOf(month) <= to; month = nextMonth(month), k++) {
    const day = dayOf(month);
    if (day >= from && (many < 8 || k % 2 === 0))
      out += `<line class="t" x1="${x(day)}" x2="${x(day)}" y1="${height - 24}" y2="${height - 18}"/><text x="${x(day) + 4}" y="${height - 4}">${shortMonth(month)}</text>`;
  }
  return out;
}
function bars(items, flow, words, open) {
  const top = Math.max(1, ...items.map((x) => x.value));
  return h(
    'ul',
    { class: 'rows' },
    items.slice(0, 8).map((x) =>
      h(
        'li',
        {},
        h(
          open ? 'button' : 'div',
          {
            type: open && 'button',
            class: `rw ${open ? '' : 'plain'}`,
            style: `--c:${color(flow)}`,
            onclick: open && (() => open(x)),
          },
          h('strong', {}, x.name),
          h('em'),
          h('b', {}, words(x.value)),
          h('i', { class: 'bar', style: `width:${(x.value / top) * 100}%` }),
        ),
      ),
    ),
    items.length > 8 &&
      h(
        'li',
        {},
        h(
          'div',
          { class: 'rw more plain' },
          h('strong', {}, `${items.length - 8} more`),
          h('em'),
          h('b', {}, words(add(items.slice(8), (x) => x.value))),
        ),
      ),
  );
}
const together = (list, name, value) => {
  const by = new Map();
  for (const x of list) by.set(name(x), (by.get(name(x)) ?? 0) + value(x));
  return [...by].map(([n, v]) => ({ name: n, value: v })).sort((a, b) => b.value - a.value);
};
const equation = (...bits) =>
  h(
    'p',
    { class: 'eq' },
    bits.map((b) => (typeof b === 'string' ? h('i', {}, b) : h('b', { class: b[1] }, b[0]))),
  );
const whoOf = (m) =>
  m.own
    ? 'Between your accounts'
    : m.kind === 'payment'
      ? 'Card payments'
      : personIn(m.shop) || kindName(m.kind);

function bankView(a, { statements, movements, from, to, when }) {
  const words = a.currency === 'USD' ? dollars : money;
  const runs = balances(statements, movements)
    .map((r) => r.filter((p) => p.day >= from && p.day <= to))
    .filter((r) => r.length);
  if (!runs.length) return [h('p', { class: 'quiet' }, `No statement of ${when} has been read.`)];
  const all = runs.flat();
  const inside = movements.filter((m) => m.day >= from && m.day <= to);
  const before = balances(statements, movements)
    .flat()
    .filter((p) => p.day < from)
    .at(-1);
  const start =
    before && runs.length === 1
      ? before.balance
      : runs[0][0].m
        ? runs[0][0].balance - runs[0][0].m.amount
        : runs[0][0].balance;
  const end = all.at(-1).balance;
  const [came, went] = [inside.filter((m) => m.amount > 0), inside.filter((m) => m.amount < 0)];
  const short = (v) => (a.currency === 'USD' ? dollars(v).replace(/,\d\d$/, '') : brief(v));
  return [
    h('p', { class: 'lead' }, `${when}: it started with ${words(start)} and ended with ${words(end)}.`),
    plot(
      250,
      (width, height) => {
        const x = (d) => ((d - from) / Math.max(1, to - from)) * width;
        const values = [start, ...all.map((p) => p.balance)];
        const [low, high] = [Math.min(0, ...values), Math.max(...values, 1)];
        const y = (v) => height - 26 - ((v - low) / ((high - low) * 1.08)) * (height - 40);
        let body = grid(width, low, high, y, short);
        runs.forEach((run, i) => {
          let d = `M${x(i ? run[0].day : from)} ${y(i ? run[0].balance : start)}`;
          for (const p of run) d += `H${x(p.day)}V${y(p.balance)}`;
          const stop = i === runs.length - 1 ? Math.max(x(run.at(-1).day), 1) : x(run.at(-1).day);
          body += `<path class="area" d="${d}H${stop}V${y(low)}H${x(i ? run[0].day : from)}Z"/><path class="${i ? '' : 'line'} bal" d="${d}"/>`;
        });
        return {
          body: body + ticks(from, to, x, height),
          points: all.filter((p) => p.m).map((p) => ({ x: x(p.day), ...p })),
        };
      },
      (p) =>
        p
          ? `${shortDay(p.day)}: ${whoOf(p.m)}, ${p.m.amount > 0 ? '+' : ''}${words(p.m.amount)}. Balance ${words(p.balance)}.`
          : `Each step is a movement. Point at one to read it, or use the arrow keys.${runs.length > 1 ? ' The line breaks where a statement is missing.' : ''}`,
      'Balance through time',
    ),
    equation(
      [words(start)],
      '+',
      [words(add(came, (m) => m.amount)), 'in'],
      'in −',
      [words(-add(went, (m) => m.amount)), 'spend'],
      'out =',
      [words(end)],
    ),
    start + add(inside, (m) => m.amount) !== end &&
      h('p', { class: 'quiet' }, 'These do not add up because a statement in between is missing.'),
    h(
      'div',
      { class: 'two even' },
      h(
        'section',
        {},
        h('h2', {}, 'Came in from'),
        came.length
          ? bars(
              together(came, whoOf, (m) => m.amount),
              'in',
              words,
            )
          : h('p', { class: 'quiet' }, 'Nothing.'),
      ),
      h(
        'section',
        {},
        h('h2', {}, 'Went out to'),
        went.length
          ? bars(
              together(went, whoOf, (m) => -m.amount),
              'spend',
              words,
            )
          : h('p', { class: 'quiet' }, 'Nothing.'),
      ),
    ),
    went.some((m) => m.kind === 'payment') &&
      h(
        'p',
        { class: 'quiet' },
        'Paying a card shows here because it leaves this account. It is not counted in what you spent: the purchases already are.',
      ),
  ];
}

function cardView(a, { statements, entries, from, to, when, go }) {
  const cycles = statements
    .filter((s) => s.end >= from && (s.start ?? s.end - 30) <= to)
    .sort((p, q) => p.end - q.end)
    .map((s) => ({ from: s.start ?? s.end - 30, to: s.end, due: s.due, billed: s.billed }));
  const bought = entries.filter((e) => e.day >= from && e.day <= to && e.row);
  const total = add(bought, (e) => e.row.bought);
  const parts = statements
    .flatMap((s) => s.rows)
    .filter((r) => r.kind === 'purchase' && r.total && Math.abs(r.total - Math.abs(r.amount)) > 2);
  const most = Math.max(1, ...cycles.map((c) => c.billed ?? 0));
  return [
    h(
      'p',
      { class: 'lead' },
      bought.length
        ? `You bought ${money(total)} with it in ${when}. Each purchase counts whole, on the day you made it.`
        : `You bought nothing with it in ${when}.`,
    ),
    cycles.length > 0 &&
      plot(
        250,
        (width, height) => {
          const first = cycles[0].from;
          const last = Math.max(cycles.at(-1).to + 18, (cycles.at(-1).due ?? 0) + 2);
          const x = (d) => ((d - first) / (last - first)) * width;
          const runs = cycles.map((c) => {
            let sum = 0;
            const list = entries
              .filter((e) => e.row && e.day >= c.from && e.day <= c.to)
              .sort((p, q) => p.day - q.day);
            return { c, list: list.map((e) => ({ e, sum: (sum += e.row.bought) })) };
          });
          const high = Math.max(1, ...runs.flatMap((r) => r.list.map((p) => p.sum)));
          const y = (v) => height - 26 - (v / (high * 1.14)) * (height - 50);
          const points = [];
          let body = grid(width, 0, high, y);
          runs.forEach(({ c, list }, i) => {
            const [x0, x1] = [x(c.from), x(c.to)];
            body += `<rect class="cyc${i % 2 ? ' odd' : ''}" x="${x0}" y="0" width="${x1 - x0}" height="${height - 24}"/>`;
            let d = `M${x0} ${y(0)}`;
            for (const p of list) {
              d += `H${x(p.e.day)}V${y(p.sum)}`;
              points.push({ x: x(p.e.day), ...p });
            }
            body += `<path class="${i === runs.length - 1 ? 'line' : ''} buy" d="${d}H${x1}"/><line class="shut" x1="${x1}" x2="${x1}" y1="14" y2="${height - 24}"/>`;
            if (runs.length < 5)
              body += `<text x="${x1 - 6}" y="11" text-anchor="end">closes ${shortDay(c.to)}</text>`;
            if (c.due && c.due <= last && runs.length < 5)
              body += `<circle class="due" cx="${x(c.due)}" cy="${height - 24}" r="6"/><text x="${x(c.due) - 9}" y="${height - 32}" text-anchor="end">due ${shortDay(c.due)}</text>`;
          });
          return { body: body + ticks(first, last, x, height), points };
        },
        (p) =>
          p
            ? `${shortDay(p.e.day)}: ${p.e.who}, ${money(p.e.row.bought)}. ${money(p.sum)} since the last closing.`
            : 'Each step is a purchase. The line starts again when the card closes.',
        'Purchases adding up in each billing cycle',
      ),
    h(
      'div',
      { class: 'two' },
      h(
        'section',
        {},
        h('h2', {}, 'What you bought with it'),
        bought.length
          ? bars(
              together(
                bought,
                (e) => e.group,
                (e) => e.row.bought,
              ),
              'spend',
              money,
              (x) => go({ page: 'money', account: '', path: ['spend', x.name] }),
            )
          : h('p', { class: 'quiet' }, 'Nothing in this period.'),
      ),
      h(
        'div',
        {},
        cycles.length > 0 &&
          h(
            'section',
            {},
            h('h2', {}, 'What each statement billed'),
            h(
              'ul',
              { class: 'rows' },
              [...cycles]
                .reverse()
                .map((c) =>
                  h(
                    'li',
                    {},
                    h(
                      'div',
                      { class: 'rw entry plain', style: `--c:${color('spend')}` },
                      h('strong', {}, `Closed ${shortDay(c.to, true)}`),
                      h('b', {}, c.billed === null ? 'Not printed' : money(c.billed)),
                      h('em', {}, c.due ? `due ${shortDay(c.due)}` : ''),
                      h('i', { class: 'bar', style: `width:${(Math.max(0, c.billed ?? 0) / most) * 100}%` }),
                    ),
                  ),
                ),
            ),
          ),
        a.limit > 0 &&
          a.used !== null &&
          h(
            'section',
            {},
            h('h2', {}, 'Limit'),
            h(
              'div',
              {
                class: 'meter',
                role: 'img',
                'aria-label': `${Math.round((a.used / a.limit) * 100)}% of the limit used`,
              },
              h('span', { style: `width:${Math.min(100, Math.max(0, (a.used / a.limit) * 100))}%` }),
            ),
            h('p', { class: 'quiet' }, `${money(a.used)} used of ${money(a.limit)} on ${shortDay(a.as_of)}.`),
          ),
        parts.length > 0 &&
          h(
            'section',
            {},
            h('h2', {}, 'In instalments'),
            bars(
              together(
                parts,
                (r) => r.shop,
                (r) => 0 - r.amount,
              ),
              'spend',
              money,
            ),
            h(
              'p',
              { class: 'quiet' },
              'What your statements have charged so far of purchases in instalments.',
            ),
          ),
      ),
    ),
  ];
}

function valueView(a, { statements, months, when }) {
  const pension = a.type === 'pension';
  const full = [...statements].sort((p, q) => p.end - q.end);
  const byEnd = new Map();
  for (const s of full.filter((x) => x.closing !== null))
    byEnd.set(s.end, { ...byEnd.get(s.end), ...s, opening: byEnd.get(s.end)?.opening ?? s.opening });
  const values = [...byEnd.values()];
  const flow = pension ? 'text' : 'inv';
  const earned =
    a.gain === null || a.gain === undefined
      ? ''
      : ` You put in ${money(a.put_in)}, and it ${a.gain >= 0 ? 'earned' : 'lost'} ${money(Math.abs(a.gain))}${a.until ? ` from ${shortDay(a.since, true)} to ${shortDay(a.until, true)}` : a.since ? ` since ${shortDay(a.since, true)}` : ''}.`;
  const lead = h(
    'p',
    { class: 'lead' },
    a.balance === null ? 'Its value has not been read yet.' : `Worth ${money(a.balance)}.${earned}`,
    pension && ' It is not counted in what you have or in what you save.',
  );
  if (!values.length) return [lead];
  const lists = full.filter((s) => s.closing === null && s.rows.length);
  // What had been put in by each date: from the list of deposits, or adding each statement's.
  let put = values[0].opening;
  const flows = lists.at(-1)?.rows ?? null;
  const points = values.map((s) => {
    if (flows)
      return {
        day: s.end,
        value: s.closing,
        put: add(
          flows.filter((r) => r.day <= s.end),
          (r) => r.amount,
        ),
      };
    put = !pension && put !== null && s.added !== null && s.added !== undefined ? put + s.added : null;
    return { day: s.end, value: s.closing, put };
  });
  const told = points.every((p) => p.put !== null);
  const chart =
    points.length > 1
      ? plot(
          260,
          (width, height) => {
            const x = (i) => 46 + (i / (points.length - 1)) * (width - 60);
            const nums = points.flatMap((p) => (told ? [p.value, p.put] : [p.value]));
            const [low, high] = [Math.min(...nums) * 0.97, Math.max(...nums)];
            const y = (v) => height - 26 - ((v - low) / ((high - low) * 1.1 || 1)) * (height - 40);
            const line = (k) => points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p[k])}`).join('');
            const on = points
              .map((p, i) => (months.includes(monthOf(p.day)) ? x(i) : null))
              .filter((v) => v !== null);
            const each = width < 600 ? 3 : 1;
            return {
              body:
                (on.length
                  ? `<rect class="chosen" x="${on[0] - 14}" y="0" width="${on.at(-1) - on[0] + 28}" height="${height - 24}"/>`
                  : '') +
                grid(width, low, high, y) +
                (told
                  ? `<path class="gain" d="${line('value')}${[...points]
                      .reverse()
                      .map((p, i) => `L${x(points.length - 1 - i)} ${y(p.put)}`)
                      .join('')}Z"/><path class="put" d="${line('put')}"/>`
                  : '') +
                `<path class="line val" d="${line('value')}"/>` +
                points
                  .map(
                    (p, i) =>
                      `<circle class="dot" cx="${x(i)}" cy="${y(p.value)}" r="4"/>${i % each ? '' : `<text x="${x(i)}" y="${height - 4}" text-anchor="middle">${shortMonth(monthOf(p.day))}</text>`}`,
                  )
                  .join(''),
              points: points.map((p, i) => ({ x: x(i), ...p })),
            };
          },
          (p) =>
            p
              ? `${shortDay(p.day, true)}: worth ${money(p.value)}${told ? `, ${money(p.put)} put in, so ${money(p.value - p.put)} ${p.value >= p.put ? 'earned' : 'lost'}` : ''}.`
              : told
                ? 'Solid line: what it is worth. Dashed: what you put in. The space between them is what it earned.'
                : 'What it was worth on each statement.',
          'Value through time',
        )
      : told && [
          bars(
            [
              { name: 'What you put in', value: points[0].put },
              { name: 'What it is worth', value: points[0].value },
            ],
            'inv',
            money,
          ),
          h(
            'p',
            { class: 'quiet' },
            'There is one value so far. With the next one, its path through time appears here.',
          ),
        ];
  const exact = values.filter(
    (s) => s.opening !== null && s.opening !== undefined && s.added !== null && s.added !== undefined,
  );
  const inside = exact.filter((s) => months.includes(monthOf(s.end)));
  const joined =
    inside.length > 0 && inside.every((s, i) => !i || Math.abs(s.opening - inside[i - 1].closing) <= 5);
  let sums = null;
  if (joined) {
    const [start, end, into] = [inside[0].opening, inside.at(-1).closing, add(inside, (s) => s.added)];
    const gain = end - start - into;
    sums = equation(
      `${when}:`,
      [money(start)],
      into < 0 ? '−' : '+',
      [money(Math.abs(into))],
      into < 0 ? 'taken out' : 'put in',
      gain < 0 ? '−' : '+',
      [money(Math.abs(gain))],
      gain < 0 ? 'lost =' : 'earned =',
      [money(end)],
    );
  }
  const rows = values.filter((s) => months.includes(monthOf(s.end))).reverse();
  return [
    h('div', { style: `--c:${color(flow)}`, class: 'valued' }, lead, chart, sums),
    rows.length > 0 &&
      h(
        'section',
        {},
        h('h2', {}, 'Statement by statement'),
        h(
          'ul',
          { class: 'rows' },
          rows.map((s) => {
            const known =
              s.opening !== null && s.opening !== undefined && s.added !== null && s.added !== undefined;
            const gain = known ? s.closing - s.opening - s.added : null;
            const into = s.added ? `${money(Math.abs(s.added))} ${s.added < 0 ? 'taken out' : 'put in'}` : '';
            return h(
              'li',
              {},
              h(
                'div',
                { class: 'rw entry plain' },
                h('strong', {}, shortDay(s.end, true)),
                h('b', {}, money(s.closing)),
                h(
                  'em',
                  {},
                  [into, known && `${money(Math.abs(gain))} ${gain >= 0 ? 'earned' : 'lost'}`]
                    .filter(Boolean)
                    .join(' · '),
                ),
              ),
            );
          }),
        ),
      ),
    !exact.length &&
      points.length > 1 &&
      h('p', { class: 'quiet' }, 'Its statements do not say what it earned in each period.'),
  ];
}

const MOVES = 12;
/** app: { account, ledger, statements, entries, at, go, closed, download, leaveOut, all, showAll, today } */
export function accountPage(app) {
  const { account: a, at, statements, ledger } = app;
  const span = spanOf(at.month, at.unit);
  const to = Math.min(
    dayOf(nextMonth(span.at(-1))) - 1,
    Math.max(...statements.map((s) => s.end), dayOf(span[0])),
  );
  const from = dayOf(span[0]);
  const movements = ledger.movements.filter((m) => m.account === a.key);
  const when = titleOf(at.month, at.unit);
  const context = {
    ...app,
    from,
    to: isCard(a.key) ? dayOf(nextMonth(span.at(-1))) - 1 : Math.max(to, from),
    months: span,
    when,
    movements,
    entries: app.entries.filter((e) => e.account === a.key),
  };
  const view = isCard(a.key)
    ? cardView(a, context)
    : isValued(a)
      ? valueView(a, context)
      : bankView(a, context);
  const big = bankTotal(a, app.today);
  const list = movements
    .filter((m) => m.day >= from && m.day < dayOf(nextMonth(span.at(-1))))
    .sort((p, q) => q.day - p.day);
  const shown = app.all ? list : list.slice(0, MOVES);
  const words = a.currency === 'USD' ? dollars : money;
  const papers = statements.filter((s) => span.includes(monthOf(s.end))).sort((p, q) => q.end - p.end);
  return [
    h(
      'div',
      { class: 'hero account' },
      art(a),
      h(
        'div',
        {},
        h('h1', {}, accountName(a)),
        h('p', {}, [bankName(a.bank), ending(a)].filter(Boolean).join(' · ')),
      ),
      h('div', { class: 'now' }, h('p', { class: 'big' }, big[0]), h('p', { class: 'quiet' }, big[1])),
    ),
    isValued(a) || statements.some((x) => x.end >= from && (x.start ?? x.end) < dayOf(nextMonth(span.at(-1))))
      ? view
      : h('p', { class: 'quiet' }, `Nothing has been read for ${when} yet.`),
    !isValued(a) &&
      list.length > 0 &&
      h(
        'section',
        { class: 'all' },
        h('h2', {}, 'Every movement'),
        h(
          'ul',
          { class: 'rows' },
          shown.map((m) =>
            h(
              'li',
              {},
              h(
                'div',
                { class: 'rw entry plain' },
                h('strong', {}, whoOf(m)),
                h('b', { class: m.amount > 0 ? 'in' : '' }, `${m.amount > 0 ? '+' : ''}${words(m.amount)}`),
                h(
                  'em',
                  {},
                  [
                    shortDay(m.day, true),
                    kindName(m.kind),
                    m.shop?.toLowerCase() !== whoOf(m).toLowerCase() && m.shop,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                ),
              ),
            ),
          ),
        ),
        shown.length < list.length &&
          h(
            'button',
            { type: 'button', class: 'more', onclick: app.showAll },
            `Show ${list.length - shown.length} more`,
          ),
      ),
    h(
      'details',
      { class: 'papersOf' },
      h('summary', {}, `${papers.length} ${papers.length === 1 ? 'statement' : 'statements'} of this period`),
      h(
        'ul',
        { class: 'papers' },
        papers.map((s) =>
          h(
            'li',
            {},
            h('span', {}, `Closed ${shortDay(s.end, true)}`),
            h('button', { type: 'button', onclick: () => app.download(s.ref) }, 'Download PDF'),
          ),
        ),
      ),
      h(
        'button',
        { type: 'button', class: 'rest', onclick: app.leaveOut },
        `Leave ${bankName(a.bank)} out of Saldo`,
      ),
    ),
  ];
}
