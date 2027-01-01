// The tray: one paper slip for each PDF found, by who sent it. It fills as they open and Claude reads them.
import { h } from './dom.js';

/** What a slip looks like. Each look has its own shape, so colour is never the only difference. */
export const lookOf = (p) =>
  p.state === 'read'
    ? 'open'
    : p.state === 'opened'
      ? 'half'
      : p.state === 'locked'
        ? 'locked'
        : p.state
          ? 'odd'
          : 'new';

export function tally(papers) {
  const n = (test) => papers.filter(test).length;
  const payslips = n((p) => p.kind === 'payslip');
  const opened = (p) => p.state === 'opened' || p.state === 'read';
  return {
    found: papers.length - payslips,
    payslips,
    lines: [
      ['new', n((p) => !p.state), 'still to open'],
      ['locked', n((p) => lookOf(p) === 'locked'), 'still locked'],
      ['odd', n((p) => lookOf(p) === 'odd'), 'could not be read'],
      ['half', n((p) => opened(p) && p.how === 'yours'), 'opened with your ID or a saved password'],
      ['half', n((p) => opened(p) && p.how === 'password'), 'opened with a password you typed'],
      ['half', n((p) => opened(p) && p.how === 'nothing'), 'without a password'],
      ['open', n((p) => p.state === 'read'), 'read by Claude'],
    ].filter(([, count]) => count),
  };
}

const groupOf = (p) => (p.kind === 'payslip' ? 'Payslips' : p.name || 'From Drive');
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
    const now = JSON.stringify([papers, counts.emails, counts.scanned]);
    if (now === before) return;
    before = now;
    el.hidden = !counts.emails && !papers.length;
    const { found, payslips, lines: list } = tally(papers);
    head.replaceChildren(
      ...[
        h('strong', {}, many(found, 'statement')),
        ` in ${many(counts.scanned, 'email')} read`,
        payslips > 0 && `, and ${many(payslips, 'payslip')}`,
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
