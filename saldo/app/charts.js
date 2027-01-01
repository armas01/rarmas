// The pictures on This month. Each one answers a question, says its figures in words, and works by keyboard.
import { h, money } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
function s(tag, props) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  return el;
}
/** $1,2M or $340k, for axes. */
export const brief = (n) =>
  Math.abs(n) >= 1e6
    ? `$${(n / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 })}M`
    : n
      ? `$${Math.round(n / 1000)}k`
      : '$0';
/** A round step that fits about three lines under `most`. */
export function gridStep(most) {
  const rough = most / 3;
  const ten = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  return [1, 2, 2.5, 5, 10].map((k) => k * ten).find((v) => v >= rough);
}
const scale = (most) => {
  const step = gridStep(most);
  const top = Math.ceil(most / step) * step;
  return { top, lines: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
};
const grid = ({ top, lines }) =>
  lines.map((v) =>
    h(
      'span',
      { class: 'gridline', style: `bottom:${(v / top) * 100}%`, 'aria-hidden': 'true' },
      h('span', {}, brief(v)),
    ),
  );

/** Where a month's pay went: spent, invested and what stayed in the accounts. They add up to the pay. */
export function splitOfPay({ pay, spend, saved, invested }, open) {
  if (!(pay > 0) || saved < 0) return null;
  const put = Math.min(Math.max(invested, 0), saved);
  const parts = [
    ['spent', 'Spent', spend],
    ['put', 'Invested', put],
    ['left', 'Left over', saved - put],
  ].filter(([, , v]) => v > 0);
  return h(
    'div',
    { class: 'split' },
    h(
      'div',
      { class: 'bars', 'aria-hidden': 'true' },
      parts.map(([k, , v]) => h('span', { class: k, style: `flex-grow:${v / pay}` })),
    ),
    h(
      'ul',
      {},
      parts.map(([k, name, v]) =>
        h(
          'li',
          { class: k },
          h(
            'button',
            { type: 'button', onclick: () => open(k) },
            h('span', {}, name),
            h('b', {}, money(v)),
            h('i', {}, share(v / pay)),
          ),
        ),
      ),
    ),
  );
}
const share = (x) => `${Math.round(x * 100)}%`;

/** rows: [{ month, label, full, pay, spend, closed }], oldest first. Pressing a month opens it. */
export function monthBars({ rows, current, choose }) {
  const axis = scale(Math.max(1, ...rows.filter((r) => r.closed).flatMap((r) => [r.pay, r.spend])));
  const say = (r) =>
    !r.closed
      ? `${r.full}: still open`
      : r.pay
        ? `${r.full}: pay ${money(r.pay)}, spent ${money(r.spend)}, ${r.spend > r.pay ? `${money(r.spend - r.pay)} over` : `kept ${share((r.pay - r.spend) / r.pay)}`}`
        : `${r.full}: spent ${money(r.spend)}, pay not found`;
  const shown = rows.find((r) => r.month === current);
  const note = h('p', { class: 'readout' }, shown ? say(shown) : '');
  const tell = (r) => () => (note.textContent = say(r));
  const back = () => (note.textContent = shown ? say(shown) : '');
  const height = (v) => `height:${Math.max(0, (v / axis.top) * 100)}%`;
  return h(
    'div',
    { class: 'months' },
    note,
    h(
      'div',
      { class: 'plot' },
      grid(axis),
      h(
        'div',
        { class: 'columns', onpointerleave: back },
        rows.map((r) =>
          h(
            'button',
            {
              type: 'button',
              class: r.closed ? '' : 'open',
              'data-month': r.month,
              'aria-label': say(r),
              'aria-current': r.month === current ? 'true' : false,
              onclick: () => choose(r.month),
              onpointerenter: tell(r),
              onfocus: tell(r),
              onblur: back,
            },
            h(
              'span',
              { class: 'stack' },
              r.closed && [
                h('span', { class: 'pay', style: height(r.pay) }),
                h('span', {
                  class: r.pay && r.spend > r.pay ? 'spend over' : 'spend',
                  style: height(Math.max(0, r.spend)),
                }),
              ],
            ),
            h('span', { class: 'tick' }, r.label),
          ),
        ),
      ),
    ),
    h(
      'p',
      { class: 'legend' },
      h('span', { class: 'pay' }, 'Pay'),
      h('span', { class: 'spend' }, 'Own spend'),
      h('span', { class: 'open' }, 'Still open'),
    ),
  );
}

/** rows: [{ name, value, usual }], the largest first. The mark on each bar is what that category usually takes. Pressing one opens it. */
export function againstUsual(rows, open) {
  const most = Math.max(1, ...rows.flatMap((r) => [r.value, r.usual ?? 0]));
  return h(
    'ul',
    { class: 'usual' },
    rows.map((r) =>
      h(
        'li',
        {},
        h(
          'button',
          { type: 'button', onclick: () => open(r) },
          h('span', {}, r.name),
          h('b', {}, money(r.value)),
          h(
            'span',
            { class: 'rail', 'aria-hidden': 'true' },
            h('span', { style: `width:${Math.max(0, (r.value / most) * 100)}%` }),
            r.usual !== null &&
              h('i', { style: `left:${Math.min(100, Math.max(0, (r.usual / most) * 100))}%` }),
          ),
          r.usual !== null && h('span', { class: 'quiet' }, `usually ${money(r.usual)}`),
        ),
      ),
    ),
  );
}

/** Spending as the month went by. `days` is { day: amount }; `usual` a running total for each day, or null. */
export function pace({ days, length, usual, name, open }) {
  let sum = 0;
  const line = Array.from({ length }, (_, i) => (sum += days[i + 1] ?? 0));
  const axis = scale(Math.max(1, ...line, ...(usual ?? [])));
  const [W, H] = [600, 200];
  const x = (i) => (length > 1 ? (i / (length - 1)) * W : 0);
  const y = (v) => H - (Math.max(0, v) / axis.top) * H;
  const path = (values) =>
    values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  if (usual) svg.append(s('path', { d: path(usual), class: 'was' }));
  svg.append(s('path', { d: path(line), class: 'is' }));
  const cursor = h('span', { class: 'cursor', hidden: true });
  const end = length - 1;
  const say = (i) => `By day ${i + 1}: ${money(line[i])}${usual ? `, usually ${money(usual[i])}` : ''}`;
  const note = h('p', { class: 'readout', role: 'status' }, say(end));
  let day = end + 1;
  const see = h('button', { type: 'button', class: 'see', onclick: () => open(day) }, `See day ${day}`);
  const at = (i) => {
    day = i + 1;
    see.textContent = `See day ${day}`;
    note.textContent = say(i);
    cursor.hidden = false;
    cursor.style.left = `${(x(i) / W) * 100}%`;
  };
  const range = h('input', {
    type: 'range',
    min: 1,
    max: length,
    value: length,
    'aria-label': `Day of ${name}`,
    oninput: (e) => at(e.target.value - 1),
  });
  const area = h('div', { class: 'area' }, svg, cursor);
  area.addEventListener('pointermove', (e) => {
    const box = area.getBoundingClientRect();
    const i = Math.min(end, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * end)));
    range.value = i + 1;
    at(i);
  });
  area.addEventListener('click', () => open(day));
  return h(
    'div',
    { class: 'pace' },
    note,
    h('div', { class: 'plot' }, grid(axis), area),
    range,
    see,
    h(
      'p',
      { class: 'legend' },
      h('span', { class: 'spend' }, name),
      usual && h('span', { class: 'was' }, 'Your usual month'),
    ),
  );
}
/** The running total of an average month, for a month of `length` days. Null until there is another month to compare. */
export function usualPace(months, length) {
  if (!months.length) return null;
  const totals = Array(length).fill(0);
  for (const m of months)
    for (const [day, v] of Object.entries(m.days))
      for (let i = Math.min(day, length) - 1; i < length; i++) totals[i] += v / months.length;
  return totals;
}

/** What you have less what you owe, as bars on one scale. */
export function worthBars(rows, open) {
  const most = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return h(
    'ul',
    { class: 'usual worthbars' },
    rows.map((r) =>
      h(
        'li',
        {},
        h(
          'button',
          { type: 'button', onclick: () => open(r) },
          h('span', {}, r.name),
          h('b', {}, money(r.value)),
          h(
            'span',
            { class: 'rail', 'aria-hidden': 'true' },
            h('span', {
              class: r.value < 0 ? 'owed' : '',
              style: `width:${(Math.abs(r.value) / most) * 100}%`,
            }),
          ),
        ),
      ),
    ),
  );
}
