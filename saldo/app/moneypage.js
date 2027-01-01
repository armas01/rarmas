// The Money page: how much came in and from whom, what was spent, what was invested. And the inside of each part, down to one movement.
import { bankName } from './banks.js';
import { h, money, shortDay } from './dom.js';
import { explained, partsOf, sum } from './flows.js';
import { change, inside, usual } from './insights.js';
import { brief, color, history, lane, reading, share, strip } from './measure.js';
import { nameOfMonth, spanOf, titleOf } from './periods.js';

const FLOWS = { in: 'Came in', spend: 'Spent', inv: 'Invested' };
const OF = { in: 'what came in', spend: 'what you spent', inv: 'what you invested' };
const HEADS = { in: 'Who paid you', spend: 'What you spent on', inv: 'Where you invested' };
const TOLD = {
  in: ['By kind', 'From whom', 'Every deposit'],
  spend: ['By category', 'By shop', 'Every purchase'],
  inv: ['By fund', 'Put in and taken out', 'Every movement'],
};
const SMALL = 0.025; // of a bar: under this, parts are drawn together
const shade = (i) => `k${i < 2 ? i : 2 + (i % 2)}`;
/** Months to add up in a period: the complete ones, or what there is when none is. */
export const counted = ({ closed }, months) => {
  const full = months.filter((m) => closed.includes(m));
  return full.length ? full : months;
};
/** Who paid, whatever the kind of deposit. */
function payers(list) {
  const by = new Map();
  for (const e of list) {
    const one =
      by.get(e.who) ?? by.set(e.who, { name: e.who, value: 0, path: ['in', e.group, e.who] }).get(e.who);
    one.value += e.value;
  }
  return [...by.values()].sort((a, b) => b.value - a.value);
}

function rows(items, flow, total, { go, all, showAll, limit, about }) {
  const mixed = items.some((x) => x.value < 0);
  const top = Math.max(1, ...items.map((x) => Math.abs(x.value)));
  const shown = all ? items : items.slice(0, limit);
  const rest = items.slice(shown.length);
  return h(
    'ul',
    { class: 'rows' },
    shown.map((x) =>
      h(
        'li',
        {},
        h(
          'button',
          { type: 'button', class: 'rw', style: `--c:${color(flow)}`, onclick: () => go({ path: x.path }) },
          h('strong', {}, x.name),
          h('em', {}, mixed ? '' : share(x.value, total), about?.(x)),
          h('b', {}, money(x.value)),
          h('i', {
            class: `bar ${x.value < 0 ? 'neg' : ''}`,
            style: `width:${(Math.abs(x.value) / top) * 100}%`,
          }),
        ),
      ),
    ),
    rest.length > 0 &&
      h(
        'li',
        {},
        h(
          'button',
          { type: 'button', class: 'rw more', onclick: showAll },
          h('strong', {}, `${rest.length} more`),
          h('em'),
          h('b', {}, money(sum(rest))),
        ),
      ),
  );
}

/** app: { data: { list, closed }, flows, at: { month, unit, path }, go, months, all, showAll, openEntry, later } */
export function moneyPage(app) {
  const { data, at, go } = app;
  const months = spanOf(at.month, at.unit);
  const use = counted(data, months);
  const strips = app.months.map((month) => {
    const of = (flow) => sum(inside(data.list, [flow], [month]));
    return { month, in: of('in'), spend: of('spend'), inv: of('inv'), open: !data.closed.includes(month) };
  });
  const byMonth = strip(strips, { chosen: months, choose: (month) => go({ month }) });
  if (!data.list.some((e) => use.includes(e.month)))
    return [
      h('h1', { class: 'say' }, `Nothing has been read for ${titleOf(at.month, at.unit)} yet.`),
      h('p', { class: 'quiet' }, 'Its statements have not arrived. Until then there is nothing to add up.'),
      byMonth,
    ];
  const complete = use.some((m) => data.closed.includes(m));
  const of = (flow) => sum(inside(data.list, [flow], use));
  const [came, spent, invested] = [of('in'), of('spend'), of('inv')];
  const kept = came - spent - invested;
  const figure = (flow, value, end = '') =>
    h(
      'span',
      { class: 'fits' },
      h('button', { type: 'button', class: flow, onclick: () => go({ path: [flow] }) }, money(value)),
      end,
    );
  const when =
    at.unit === 'M'
      ? `In ${nameOfMonth(at.month)}`
      : `In ${titleOf(at.month, at.unit)}${complete && use.length < months.length ? ', so far,' : ''}`;
  const sentence = complete
    ? h(
        'h1',
        { class: 'say' },
        `${when} `,
        came ? [figure('in', came), ' came in.'] : 'nothing came in.',
        ' You spent ',
        figure('spend', spent),
        invested < 0 ? ' and took ' : ' and invested ',
        figure('inv', Math.abs(invested), invested < 0 ? '' : '.'),
        invested < 0 && ' out of your investments.',
        kept >= 0 ? ` You kept ${money(kept)}.` : ` That is ${money(-kept)} more than came in.`,
      )
    : h(
        'h1',
        { class: 'say' },
        `${when} you have spent `,
        figure('spend', spent),
        ' in the statements read so far. The rest is not known yet.',
      );

  const out = Math.max(0, -invested);
  const total = Math.max(came + out, spent + Math.max(0, invested), 1);
  const into = (path) => (el) => go({ path }, el);
  const sources = payers(inside(data.list, ['in'], use)).filter((p) => p.value > 0);
  const big = sources.filter((p) => p.value / total >= 0.012);
  const small = sources.filter((p) => p.value / total < 0.012);
  const top = [
    ...big.map((p, i) => ({
      ...p,
      key: p.path.join('|'),
      color: color('in'),
      cls: `k${Math.min(i, 3)}`,
      open: into(p.path),
    })),
    small.length && {
      name: `${small.length} smaller`,
      value: sum(small),
      key: 'small',
      color: color('in'),
      cls: 'k3',
      open: into(['in']),
    },
    out && {
      name: 'Out of investments',
      value: out,
      key: 'out',
      color: color('inv'),
      cls: 'k1',
      open: into(['inv']),
    },
    !came && {
      name: 'No pay read yet',
      note: 'Its statement is not here yet',
      value: total - out,
      key: 'none',
      cls: 'kept',
    },
  ].filter((p) => p && p.value > 0);
  const bottom = [
    {
      name: 'Spent',
      value: spent,
      key: 'spend',
      color: color('spend'),
      cls: 'k0',
      cue: 'spend',
      open: into(['spend']),
    },
    {
      name: 'Invested',
      value: invested,
      key: 'inv',
      color: color('inv'),
      cls: 'k0',
      cue: 'inv',
      open: into(['inv']),
    },
    came > 0 && { name: 'Kept', value: kept, key: 'kept', cls: 'kept', open: into(['kept']) },
  ].filter((p) => p && p.value > 0);
  const box = h('div', { class: 'measure' }, lane(top, total), lane(bottom, total));
  if (kept < 0 && came > 0) {
    const edge = ((came + out) / total) * 100;
    box.append(
      h('div', { class: 'edge', style: `left:${edge}%` }),
      h(
        'div',
        { class: 'over', style: `left:${edge}%;width:${100 - edge}%` },
        100 - edge > 9 && [h('span', {}, 'Over'), h('small', {}, money(-kept))],
      ),
    );
  }

  const column = (flow) => {
    const list = inside(data.list, [flow], use);
    const value = sum(list);
    const items = flow === 'in' ? payers(list) : partsOf(list, [flow]);
    return h(
      'section',
      { 'data-flow': flow },
      h(
        'h2',
        {},
        h('button', { type: 'button', class: flow, onclick: () => go({ path: [flow] }) }, HEADS[flow]),
      ),
      h('p', { class: 'fig' }, complete || flow === 'spend' ? money(value) : 'Not known yet'),
      h('p', { class: 'quiet why' }, change(data, [flow], at)),
      items.length > 0 && rows(items, flow, value, { ...app, limit: 5 }),
    );
  };
  return [
    sentence,
    box,
    reading(box, came ? total / came : 1, came ? 'what came in' : 'all of it'),
    byMonth,
    h('div', { class: 'cols' }, column('in'), column('spend'), column('inv')),
    app.later,
  ];
}

/** One movement. Pressing it opens where you correct it. */
export function entry(e, open) {
  const shop = e.row?.shop || e.deposit?.shop || e.text || '';
  const bits = [
    shortDay(e.day, true),
    e.account ? bankName(e.account.split(':')[0]) : 'On your payslip',
    e.row?.paidBack > 0 && `${money(e.row.paidBack)} paid back`,
    e.refund && 'refund',
    shop && shop !== e.who && shop,
  ];
  return h(
    'li',
    {},
    h(
      open ? 'button' : 'div',
      {
        type: open && 'button',
        class: `rw entry ${open ? '' : 'plain'}`,
        'data-key': e.key,
        onclick: open && (() => open(e)),
      },
      h('strong', {}, e.who),
      h('b', {}, money(e.value)),
      h('em', {}, bits.filter(Boolean).join(' · ')),
    ),
  );
}
const LARGEST = 6;
const MOST = 60;

/** The inside of a part of what came in, was spent or was invested. */
export function insidePage(app) {
  const { data, at, go } = app;
  const { path } = at;
  const flow = path[0];
  const months = spanOf(at.month, at.unit);
  const use = counted(data, months);
  const list = inside(data.list, path, use);
  const value = sum(list);
  const items = path.length < 3 ? partsOf(list, path) : [];
  const each = [...list].sort((a, b) => b.value - a.value || b.day - a.day);
  const said = [change(data, path, at)];
  const first = items.find((x) => x.value > 0);
  if (items.length > 1 && value > 0 && first && first.value / value >= 0.25)
    said.push(`${first.name} is ${share(first.value, value)} of it.`);
  const one = each[0];
  if (path.length < 3 && each.length > 2 && value > 0 && one.value / value >= 0.25 && one.who !== first?.name)
    said.push(
      `One ${flow === 'spend' ? 'purchase' : 'movement'}, ${one.who} on ${shortDay(one.day)}, is ${share(one.value, value)}.`,
    );

  const whole = items.length
    ? items.filter((x) => x.value > 0)
    : each.filter((e) => e.value > 0).map((e) => ({ name: shortDay(e.day), value: e.value, key: e.key }));
  const total = sum(whole) || 1;
  const big = whole.filter((x) => x.value / total >= SMALL);
  const small = whole.filter((x) => x.value / total < SMALL);
  const parts = big.map((x, i) => ({
    ...x,
    key: x.path?.join('|') ?? x.key,
    color: color(flow),
    cls: shade(i),
    open: x.path && ((el) => go({ path: x.path }, el)),
  }));
  if (small.length)
    parts.push({
      name: `${small.length} smaller`,
      value: sum(small),
      key: 'small',
      color: color(flow),
      cls: 'k3',
    });
  const box = h('div', { class: 'measure one' }, lane(parts, total));
  const normal = usual(data, path, months);
  const parent = path.length > 1 ? sum(inside(data.list, path.slice(0, -1), use)) : 0;
  const shownEach = app.all || path.length < 3 ? each : each.slice(0, MOST);
  return [
    h(
      'div',
      { class: 'hero' },
      h(
        'div',
        {},
        h('h1', { class: flow }, path.length === 1 ? FLOWS[flow] : path.at(-1)),
        h('p', {}, said.join(' ')),
      ),
      h(
        'div',
        { class: 'now' },
        h('p', { class: 'big' }, money(value)),
        parent > 0 &&
          value > 0 &&
          h('p', { class: 'quiet' }, `${share(value, parent)} of ${path.length === 2 ? OF[flow] : path[1]}`),
      ),
    ),
    parts.length > 0 && [box, reading(box, 1, money(total))],
    app.note,
    h(
      'div',
      { class: 'two' },
      h(
        'section',
        {},
        h('h2', {}, TOLD[flow][path.length - 1]),
        items.length
          ? rows(items, flow, value, {
              ...app,
              limit: 10,
              about: (x) => {
                const u = at.unit === 'M' ? usual(data, x.path, months) : null;
                return u > 0 ? ` · usual ${brief(u)}` : '';
              },
            })
          : h(
              'ul',
              { class: 'rows' },
              shownEach.map((e) => entry(e, app.opens(e) && app.openEntry)),
            ),
        shownEach.length < each.length &&
          h(
            'button',
            { type: 'button', class: 'more', onclick: app.showAll },
            `Show ${each.length - shownEach.length} more`,
          ),
        !list.length && h('p', { class: 'quiet' }, 'Nothing in this period.'),
      ),
      h(
        'div',
        {},
        history(
          app.months.map((month) => ({
            month,
            value: sum(inside(data.list, path, [month])),
            open: !data.closed.includes(month),
          })),
          { chosen: months, choose: (month) => go({ month }), flow, usual: normal },
        ),
        path.length < 3 &&
          each.length > 0 &&
          h(
            'section',
            { class: 'largest' },
            h('h2', {}, flow === 'spend' ? 'The largest purchases' : 'The largest'),
            h(
              'ul',
              { class: 'rows' },
              each.slice(0, LARGEST).map((e) => entry(e, app.opens(e) && app.openEntry)),
            ),
          ),
      ),
    ),
  ];
}

/** Where what was kept is now. */
export function keptPage(app) {
  const { data, at, flows } = app;
  const months = counted(data, spanOf(at.month, at.unit));
  const x = explained(flows, months);
  const line = (label, value, about) =>
    h(
      'li',
      {},
      h(
        'div',
        { class: 'rw entry plain' },
        h('strong', {}, label),
        h('b', {}, money(value)),
        h('em', {}, about),
      ),
    );
  return [
    h(
      'div',
      { class: 'hero' },
      h(
        'div',
        {},
        h('h1', {}, 'Kept'),
        h('p', {}, 'What came in, less what you spent and invested, and where it is now.'),
      ),
      h('div', { class: 'now' }, h('p', { class: 'big' }, money(x.kept))),
    ),
    h(
      'ul',
      { class: 'rows sums' },
      line('Your accounts', x.cash, x.cash >= 0 ? 'They grew by this much.' : 'They went down by this much.'),
      line(
        'Your cards',
        x.cards,
        x.cards <= 0
          ? 'You owe this much more than before. You will pay it later.'
          : 'You owe this much less than before.',
      ),
      x.back !== 0 &&
        line(
          'Paid back to you',
          x.back,
          'It already lowered what you spent, and reached your accounts in another month, or not yet.',
        ),
      x.moving !== 0 &&
        line(
          'On its way',
          x.moving,
          'Card payments, pay and transfers to yourself that fall between two months or go where Saldo does not read.',
        ),
      x.rest !== 0 && line('Not explained', x.rest, 'Nothing on your statements says what this is.'),
      h(
        'li',
        {},
        h('div', { class: 'rw plain total' }, h('strong', {}, 'Kept'), h('em'), h('b', {}, money(x.kept))),
      ),
    ),
  ];
}
