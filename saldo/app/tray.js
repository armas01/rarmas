// The tray: one paper slip for each PDF found, by who sent it. A slip stays in its place and fills: half when it opens, whole once it is read.
import { h } from './dom.js';
import { isOpen } from './run.js';

/** What a slip looks like. Each look has its own shape, so colour is never the only difference. */
export const lookOf = (p) =>
  ({ read: 'open', opened: 'half', unsupported: 'later', locked: 'locked', other: 'left' })[p.state] ??
  (p.state ? 'odd' : 'new');

export function tally(papers) {
  const n = (test) => papers.filter(test).length;
  const payslips = n((p) => p.kind === 'payslip' && p.state !== 'other');
  return {
    found: papers.length - payslips - n((p) => p.state === 'other'),
    payslips,
    sure: papers.every((p) => p.state),
    lines: [
      ['new', n((p) => !p.state), 'to open'],
      ['half', n(isOpen), 'opened'],
      ['open', n((p) => p.state === 'read'), 'read'],
      ['later', n((p) => p.state === 'unsupported'), 'not supported yet'],
      ['locked', n((p) => lookOf(p) === 'locked'), 'still locked'],
      ['odd', n((p) => lookOf(p) === 'odd'), 'could not be used'],
      ['left', n((p) => p.state === 'other'), 'not a statement, left out'],
    ].filter(([, count]) => count),
  };
}

const MANY = 16; // from here on slips are drawn as plain bars, so that they fit
const IN_VIEW = 5; // the same as in style.css
const groupOf = (p) => (p.kind === 'payslip' ? 'Payslips' : p.name || 'From Drive');
const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function createTray() {
  const head = h('p', { class: 'found' });
  const lines = h('ul', { class: 'tally' });
  const rows = h('ul', { class: 'slips', tabindex: '0', 'aria-label': 'By institution' });
  const more = h('p', { class: 'more', hidden: true });
  const el = h(
    'section',
    { class: 'tray', 'aria-label': 'Statements found', hidden: true },
    head,
    lines,
    rows,
    more,
  );
  const slips = new Map();
  const groups = new Map();
  let before = '';

  function group(name) {
    if (!groups.has(name)) {
      const g = {
        row: h('li', { class: 'bank' }),
        slips: h('span', { class: 'pile', 'aria-hidden': 'true' }),
        n: h('span', { class: 'n' }),
      };
      g.row.append(h('span', { class: 'name', title: name }, name), g.slips, g.n);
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
    const { found, payslips, sure, lines: list } = tally(papers);
    const from = new Set(papers.filter((p) => p.state !== 'other' && p.kind !== 'payslip').map(groupOf)).size;
    head.replaceChildren(
      ...[
        h('strong', {}, sure && found ? many(found, 'statement') : `${many(found, 'PDF')} found`),
        from > 0 && ` from ${many(from, 'institution')}`,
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
      g.slips.classList.toggle('many', all > MANY);
      g.slips.style.setProperty('--n', all);
      const has = (look) => g.slips.querySelectorAll(`[data-look=${look}]`).length;
      const wanted = all - has('left');
      const text = !wanted
        ? 'None'
        : has('later') && !has('open')
          ? 'Not yet'
          : `${has('open')} of ${wanted}`;
      if (g.n.textContent !== text) g.n.textContent = text;
    }
    const below = [...groups.values()].filter((g) => !g.row.hidden).length - IN_VIEW;
    more.hidden = below <= 0;
    more.textContent = `Scroll for ${below} more`;
    lines.replaceChildren(
      ...list.map(([look, n, text]) =>
        h('li', {}, h('i', { class: 'slip', 'data-look': look, 'aria-hidden': 'true' }), `${n} ${text}`),
      ),
    );
  }
  return { el, show };
}
