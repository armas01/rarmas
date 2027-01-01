// The tray: one paper slip for each PDF found, by bank. It fills as your RUT opens them.
import { bankName } from './banks.js';
import { h } from './dom.js';

/** What a slip looks like. Each look has its own shape, so colour is never the only difference. */
export const lookOf = (p) =>
  p.state === 'opened'
    ? 'open'
    : p.state === 'locked' || p.state === 'rut'
      ? 'locked'
      : p.state
        ? 'odd'
        : 'new';

export function tally(papers) {
  const n = (test) => papers.filter(test).length;
  const payslips = n((p) => p.kind === 'payslip');
  const found = papers.length - payslips;
  return [
    ['new', n((p) => !p.state), 'still to open'],
    ['open', n((p) => p.state === 'opened' && p.how === 'rut'), 'opened with your RUT'],
    ['open', n((p) => p.state === 'opened' && p.how === 'password'), 'opened with a password you typed'],
    ['open', n((p) => p.state === 'opened' && p.how !== 'rut' && p.how !== 'password'), 'without a password'],
    ['locked', n((p) => lookOf(p) === 'locked'), 'still locked'],
    ['odd', n((p) => lookOf(p) === 'odd'), 'could not be read'],
  ]
    .filter(([, count]) => count)
    .reduce((out, line) => (out.lines.push(line), out), { found, payslips, lines: [] });
}

const groupOf = (p) => (p.kind === 'payslip' ? 'Payslips' : p.bank ? bankName(p.bank) : 'From Drive');
const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function createTray() {
  const head = h('p', { class: 'found' });
  const lines = h('ul', { class: 'tally' });
  const rows = h('div', { class: 'slips', 'aria-hidden': 'true' });
  const el = h(
    'section',
    { class: 'tray', 'aria-label': 'Statements found', hidden: true },
    head,
    rows,
    lines,
  );
  const slips = new Map();
  const groups = new Map();
  let before = '';

  function group(name) {
    if (!groups.has(name)) {
      const g = {
        row: h('div', { class: 'bank' }),
        slips: h('span', { class: 'pile' }),
        n: h('span', { class: 'n' }),
      };
      g.row.append(h('span', { class: 'name' }, name), g.slips, g.n);
      groups.set(name, g);
      rows.append(g.row);
    }
    return groups.get(name);
  }

  function show(papers, counts) {
    const now = JSON.stringify([papers, counts.emails, counts.scanned, counts.notices]);
    if (now === before) return;
    before = now;
    el.hidden = !counts.emails && !papers.length;
    const { found, payslips, lines: list } = tally(papers);
    head.replaceChildren(
      ...[
        h('strong', {}, many(found, 'statement')),
        ` in ${many(counts.scanned, 'email')} read`,
        payslips > 0 && `, and ${many(payslips, 'payslip')}`,
        counts.notices > 0 &&
          h('span', { class: 'quiet' }, `${many(counts.notices, 'notice')} of purchases and transfers`),
      ].filter(Boolean),
    );
    const gone = new Set(slips.keys());
    for (const p of papers) {
      gone.delete(p.ref);
      let slip = slips.get(p.ref);
      if (!slip) slips.set(p.ref, (slip = h('i', { class: 'slip' })));
      slip.dataset.look = lookOf(p);
      const pile = group(groupOf(p)).slips;
      if (slip.parentNode !== pile) pile.append(slip);
    }
    for (const ref of gone) {
      slips.get(ref).remove();
      slips.delete(ref);
    }
    for (const g of groups.values()) {
      const all = g.slips.childElementCount;
      g.row.hidden = !all;
      g.n.textContent = `${g.slips.querySelectorAll('[data-look=open]').length}/${all}`;
    }
    lines.replaceChildren(
      ...list.map(([look, n, text]) =>
        h('li', {}, h('i', { class: 'slip', 'data-look': look, 'aria-hidden': 'true' }), `${n} ${text}`),
      ),
    );
  }
  return { el, show };
}
