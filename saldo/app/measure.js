// The bars that measure money against money, how they move, and the plots of an account. Widths and heights are always amounts.
import { h, money } from './dom.js';
import { nameOfMonth, shortMonth, titleOf } from './periods.js';

const EASE = 'cubic-bezier(.2,.8,.2,1)';
export const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
export const color = (flow) => `var(--${flow})`;
/** $1,2M and $340k, where the whole amount does not fit. */
export function brief(n) {
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (!Math.round(a)) return '$0';
  if (a >= 1e6) return `${sign}$${(a / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 })}M`;
  return a >= 1000 ? `${sign}$${Math.round(a / 1000)}k` : `${sign}$${Math.round(a)}`;
}
export function share(n, total) {
  const p = total ? (n / total) * 100 : 0;
  return p < 1 ? '<1%' : `${Math.round(p)}%`;
}

const ROOM = 5.5; // % of the width under which a part has no room for words
const WIDE = 14; // and over which the whole amount fits
/** One bar cut into parts: { name, value, key, color, cls, cue, note, open }. */
export function lane(parts, total, from = 0) {
  let at = (from / total) * 100;
  return h(
    'div',
    { class: 'lane' },
    parts.map((p) => {
      const width = (p.value / total) * 100;
      const words = `${p.name}${p.note === undefined ? `, ${money(p.value)}` : ''}`;
      const el = h(
        p.open ? 'button' : 'div',
        {
          type: p.open && 'button',
          role: !p.open && 'img',
          class: `seg ${p.cls}`,
          'data-k': p.key,
          'aria-label': words,
          title: words,
          style: `--c:${p.color ?? 'var(--text)'};left:${at}%;width:${width}%${width > (p.room ?? ROOM) ? '' : ';padding:0'}`,
          onclick: p.open && ((e) => p.open(e.currentTarget)),
        },
        width > (p.room ?? ROOM) && [
          h('span', {}, p.name),
          h('small', {}, p.note ?? (width > WIDE ? money(p.value) : brief(p.value))),
        ],
        p.cue && h('i', { class: `cue ${p.cue}` }),
      );
      el.place = [at, width];
      at += width;
      return el;
    }),
  );
}
/** Reads aloud, under the bars, the part being pointed at. */
export function reading(box, whole, of) {
  const rest = matchMedia('(hover:hover)').matches
    ? 'Point at a part to read it. Click or double-click to go inside.'
    : 'Tap a part to go inside.';
  const line = h('p', { class: 'peek' }, rest);
  box.addEventListener('pointerover', (e) => {
    const part = e.target.closest?.('.seg');
    if (part) line.textContent = `${part.title}. ${share(part.place[1] * whole, 100)} of ${of}.`;
  });
  return line;
}

/** Where each part was, before the page is drawn again. */
export const places = (root) =>
  new Map([...root.querySelectorAll('.measure .seg')].map((e) => [e.dataset.k, e.place]));
/** A part grows into the whole, or the whole goes back into its part, or every part moves to its new size. */
export function move(root, before, { from, to, pressed }) {
  const box = root.querySelector('.measure');
  if (!box || still() || !before.size) return;
  const deeper = to.length > from.length;
  const up = to.length < from.length;
  const parent = deeper && (pressed ?? before.get(to.join('|')) ?? before.get(to[0]));
  const left = from.join('|');
  box.querySelectorAll('.seg').forEach((el, i) => {
    const [x, w] = el.place;
    let start = before.get(el.dataset.k);
    if (parent) start = [parent[0] + (parent[1] * x) / 100, (parent[1] * w) / 100];
    else if (up && (left === el.dataset.k || left.startsWith(`${el.dataset.k}|`))) start = [0, 100];
    if (start)
      el.animate(
        [
          { left: `${start[0]}%`, width: `${start[1]}%` },
          { left: `${x}%`, width: `${w}%` },
        ],
        { duration: deeper || up ? 380 : 340, easing: EASE },
      );
    else
      el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 260,
        delay: up ? 120 : 40 * Math.min(i, 8),
        fill: 'backwards',
      });
  });
}

/** What came in above the line, what was spent below it, and what was invested on a line of its own, at one scale. It is also how a month is chosen. */
export function strip(rows, { chosen, choose }) {
  const up = Math.max(1, ...rows.map((r) => r.in));
  const spent = Math.max(1, ...rows.map((r) => r.spend));
  const invested = Math.max(1, ...rows.map((r) => r.inv));
  const px = Math.min(62 / up, 52 / spent, 52 / invested);
  const bar = (value) => h('i', { style: `height:calc(${Math.max(0, value * px)}px*var(--z))` });
  const on = rows.map((r) => r.month).filter((m) => chosen.includes(m));
  return h(
    'section',
    { class: 'strip' },
    h(
      'div',
      { class: 'head' },
      h('h2', {}, 'Month by month'),
      h(
        'p',
        { class: 'key' },
        [
          ['in', 'Came in'],
          ['spend', 'Spent'],
          ['inv', 'Invested'],
        ].map(([k, name]) => h('span', { style: `--c:${color(k)}` }, h('i'), name)),
        rows.some((r) => r.open) && h('span', {}, 'Hatched: still open'),
      ),
    ),
    h(
      'div',
      { class: 'months', style: `--n:${rows.length}` },
      rows.map((r) => {
        const words = `came in ${money(r.in)}, spent ${money(r.spend)}, invested ${money(r.inv)}`;
        return h(
          'button',
          {
            type: 'button',
            class: [
              'mo',
              on.includes(r.month) && 'on',
              r.month === on[0] && 'first',
              r.month === on.at(-1) && 'last',
              r.open && 'open',
            ]
              .filter(Boolean)
              .join(' '),
            'data-month': r.month,
            'aria-label': `${titleOf(r.month, 'M')}: ${words}${r.open ? ', still open' : ''}`,
            title: `${titleOf(r.month, 'M')}: ${words}`,
            onclick: () => choose(r.month),
          },
          h('span', { class: 'u' }, bar(r.in)),
          h('span', { class: 'd' }, bar(r.spend)),
          h('span', { class: 'v' }, bar(r.inv)),
          h(
            'span',
            { class: 'n' },
            shortMonth(r.month),
            r.month.endsWith('-01') && h('span', { class: 'y' }, ` ${r.month.slice(2, 4)}`),
          ),
        );
      }),
    ),
  );
}
/** One thing through the months, against its usual. */
export function history(rows, { chosen, choose, flow, usual }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return h(
    'section',
    {},
    h('h2', {}, 'Month by month'),
    h(
      'div',
      { class: 'hist', style: `--n:${rows.length};--c:${color(flow)}` },
      rows.map((r) =>
        h(
          'button',
          {
            type: 'button',
            class: `${chosen.includes(r.month) ? 'on' : ''} ${r.open ? 'open' : ''}`,
            'data-month': r.month,
            'aria-label': `${titleOf(r.month, 'M')}: ${money(r.value)}${r.open ? ', still open' : ''}`,
            title: `${titleOf(r.month, 'M')}: ${money(r.value)}`,
            onclick: () => choose(r.month),
          },
          h('span', { class: 'b' }, h('i', { style: `height:${(Math.max(0, r.value) / top) * 100}%` })),
          h('span', {}, nameOfMonth(r.month)[0]),
        ),
      ),
      usual > 0 &&
        usual <= top &&
        h(
          'span',
          { class: 'usual', style: `bottom:${24 + (usual / top) * 144}px` },
          h('b', {}, `usual ${brief(usual)}`),
        ),
    ),
  );
}

/** A plot read by pointing at it or with the arrow keys. `draw(width, height)` gives { body, points: [{ x, … }] }; only numbers and dates go in `body`. */
export function plot(height, draw, say, label) {
  const box = h('div', { class: 'plot' });
  const line = h('p', { class: 'read', 'aria-live': 'polite' }, say(null));
  const paint = () => {
    const width = Math.max(280, box.clientWidth || 900);
    const { body, points } = draw(width, height);
    box.innerHTML = `<svg viewBox="0 0 ${width} ${height}" height="${height}" role="img" tabindex="0">${body}<line class="x" y1="0" y2="${height - 24}" visibility="hidden"/></svg>`;
    const svg = box.firstChild;
    svg.setAttribute('aria-label', label);
    const cross = svg.querySelector('.x');
    let at = -1;
    const show = (i) => {
      if (!points.length) return;
      at = Math.max(0, Math.min(points.length - 1, i));
      for (const k of ['x1', 'x2']) cross.setAttribute(k, points[at].x);
      cross.setAttribute('visibility', 'visible');
      line.textContent = say(points[at]);
    };
    svg.onpointermove = (e) => {
      const r = svg.getBoundingClientRect();
      const x = ((e.clientX - r.left) * width) / r.width;
      let best = 0;
      points.forEach((p, i) => Math.abs(p.x - x) < Math.abs(points[best].x - x) && (best = i));
      show(best);
    };
    svg.onkeydown = (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      show(e.key === 'ArrowRight' ? at + 1 : at < 0 ? points.length - 1 : at - 1);
    };
    const path = svg.querySelector('.line');
    if (!path || still()) return;
    const length = path.getTotalLength();
    path.animate(
      [
        { strokeDasharray: `${length}`, strokeDashoffset: length },
        { strokeDasharray: `${length}`, strokeDashoffset: 0 },
      ],
      { duration: 600, easing: EASE },
    );
  };
  setTimeout(paint); // once it is on the page and has a width
  return [box, line];
}
export function grid(width, low, high, y, words = brief) {
  const raw = (high - low) / 3 || 1;
  const ten = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * ten).find((k) => k >= raw);
  let out = '';
  for (let v = Math.ceil(low / step) * step; v <= high; v += step)
    out += `<line class="g" x1="0" x2="${width}" y1="${y(v)}" y2="${y(v)}"/><text x="0" y="${y(v) - 5}">${words(v)}</text>`;
  return out;
}
export function spark(values, flow) {
  const box = h('span', { class: 'spark', 'aria-hidden': 'true' });
  if (values.length < 2) return box;
  const low = Math.min(...values);
  const tall = Math.max(...values) - low || 1;
  const d = values
    .map((v, i) => `${(i / (values.length - 1)) * 200} ${33 - ((v - low) / tall) * 30}`)
    .join('L');
  box.innerHTML = `<svg viewBox="0 0 200 36" height="36" preserveAspectRatio="none"><path d="M${d}" fill="none" stroke="${color(flow)}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
  return box;
}
