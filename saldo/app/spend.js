// The pieces that show what report.js worked out, and where you correct it. Nothing here does sums of its own.
import { bankName } from './banks.js';
import { CATEGORIES, plain } from './categories.js';
import { dollars, h, money, shortDay } from './dom.js';

export const monthName = (month, style = 'long') =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-GB', {
    month: style,
    year: 'numeric',
    timeZone: 'UTC',
  });
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const nameOf = (r) => r.shop || `${bankName(r.account.split(':')[0])} · no name given`;

export function table(head, rows, foot, caption) {
  const row = (cells, tag, over = {}) =>
    h(
      'tr',
      over,
      cells.map((c, i) =>
        h(
          i ? tag : 'th',
          {
            ...(i ? {} : { scope: tag === 'th' ? 'col' : 'row' }),
            ...(i && tag === 'th' ? { scope: 'col' } : {}),
            'data-label': tag === 'td' ? head[i] : false,
          },
          c,
        ),
      ),
    );
  return h(
    'table',
    { class: 'sums' },
    h('caption', { class: 'sr' }, caption),
    h('thead', {}, row(head, 'th')),
    h(
      'tbody',
      {},
      rows.map((r) => row(r, 'td')),
    ),
    foot && h('tfoot', {}, row(foot, 'td')),
  );
}

/** Asked once: only you know which deposit is your pay. */
export function askPay(candidates, choose) {
  return h(
    'div',
    { class: 'ask' },
    h('p', {}, 'Which of these deposits is your pay? Without it, it is mixed with what others send you.'),
    h(
      'div',
      {},
      candidates
        .slice(0, 4)
        .map((c) =>
          h(
            'button',
            { type: 'button', onclick: () => choose([c.key]) },
            c.times > 1
              ? `${c.name} · ${c.times} deposits of about ${money(c.total / c.times)}`
              : `${c.name} · ${money(c.total)}`,
          ),
        ),
      h('button', { type: 'button', onclick: () => choose([]) }, 'None of these'),
    ),
  );
}

export const purchase = (r, open, rank) =>
  h(
    'li',
    {},
    h(
      'button',
      { type: 'button', class: 'purchase', 'data-key': r.key, onclick: (e) => open(r, e.currentTarget) },
      rank && h('span', { class: 'rank' }, String(rank)),
      h(
        'span',
        { class: 'about' },
        h('strong', {}, nameOf(r)),
        h(
          'span',
          { class: 'quiet' },
          [
            shortDay(r.day, true),
            r.category,
            r.dollars > 0 && dollars(r.dollars),
            r.paidBack > 0 && `${money(r.paidBack)} paid back`,
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      ),
      h('b', {}, money(r.own)),
    ),
  );
export const sumLine = (label, value, total) =>
  h('div', { class: `row line${total ? ' total' : ''}` }, h('span', {}, label), h('b', {}, money(value)));

const NAMELESS = /otros? bancos?|terceros/; // transfers whose name says nothing of who got them
/** What the shop's email says was bought, and a way to open it. */
function receiptView(r) {
  const amount = (n) => (r.dollars ? dollars(n) : money(n));
  const { items, more, subject, from, mail } = r.receipt;
  const line = (i, quiet) =>
    h(
      'li',
      { class: quiet ? 'quiet' : '' },
      h('span', {}, i.name, i.detail && h('small', { class: 'quiet' }, i.detail)),
      h('b', {}, amount(i.price)),
    );
  return h(
    'section',
    { class: 'receipt', 'aria-label': 'What you bought' },
    h('h3', {}, items.length ? 'What you bought' : 'Its receipt'),
    items.length > 0 &&
      h(
        'ul',
        {},
        items.map((i) => line(i)),
        more.map((i) => line(i, true)),
      ),
    h(
      'p',
      { class: 'quiet' },
      items.length ? `From ${from}’s email. ` : `${from}: “${subject}”. It does not list what you bought. `,
      h(
        'a',
        {
          href: `https://mail.google.com/mail/#all/${encodeURIComponent(mail)}`,
          target: '_blank',
          rel: 'noopener noreferrer',
        },
        'Open the email',
      ),
    ),
  );
}
/** What one purchase, or transfer, was. `save` receives { category, always, paidBack, notSpending, ownTo }. */
export function purchaseSheet(r, { save, close, sent }) {
  const back = h('input', {
    id: 'paidBack',
    inputmode: 'numeric',
    autocomplete: 'off',
    value: r.paidBack ? String(r.paidBack) : '',
    placeholder: '0',
    'aria-describedby': 'paidBackHelp',
  });
  const category = h(
    'select',
    { id: 'category' },
    CATEGORIES.map((c) => h('option', { selected: c === r.category }, c)),
  );
  const always = h('input', {
    type: 'checkbox',
    id: 'always',
    checked: !!r.shop && !(sent && NAMELESS.test(plain(r.shop))),
    disabled: !r.shop,
  });
  const by = h('input', {
    id: 'paidBy',
    autocomplete: 'off',
    maxlength: 40,
    value: r.by ?? '',
    placeholder: 'Friends, work…',
  });
  const error = h('p', { class: 'error', role: 'alert' });
  const submit = (e) => {
    e.preventDefault();
    if (sent) return;
    const digits = back.value.replace(/[\s$.]/g, '');
    if (digits && !/^\d{1,12}$/.test(digits))
      return (error.textContent = 'Enter a whole amount in pesos, such as 25.000.');
    if (Number(digits) > r.bought)
      return (error.textContent = `It cannot be more than the purchase: ${money(r.bought)}.`);
    save({
      category: category.value === r.category ? null : category.value,
      always: always.checked,
      paidBack:
        Number(digits || 0) === r.paidBack && by.value.trim() === (r.by ?? '') ? null : Number(digits || 0),
      by: by.value.trim(),
    });
  };
  return h(
    'dialog',
    { class: 'sheet', 'aria-labelledby': 'purchaseTitle' },
    h('h2', { id: 'purchaseTitle' }, nameOf(r)),
    h(
      'p',
      { class: 'quiet' },
      `${money(r.bought ?? r.own)} · ${shortDay(r.day, true)} · ${bankName(r.account.split(':')[0])}`,
    ),
    r.receipt && receiptView(r),
    h(
      'form',
      { onsubmit: submit, novalidate: true },
      !sent && [
        h('label', { for: 'category' }, 'What was it?'),
        category,
        r.shop && h('label', { class: 'check', for: 'always' }, always, 'Every purchase from this shop'),
        h('label', { for: 'paidBack' }, 'How much was paid back to you?'),
        back,
        h('p', { class: 'quiet', id: 'paidBackHelp' }, 'It is taken out of your own spend.'),
        h('label', { for: 'paidBy' }, 'Who paid you back?'),
        by,
      ],
      sent &&
        r.shop &&
        h(
          'label',
          { class: 'check', for: 'always' },
          always,
          `Every transfer called “${r.shop}”, before and after`,
        ),
      error,
      h(
        'div',
        { class: 'buttons' },
        !sent && h('button', { class: 'primary' }, 'Save'),
        sent &&
          h(
            'button',
            {
              type: 'button',
              class: 'primary',
              onclick: () => save({ ownTo: true, always: always.checked }),
            },
            'It went to my own account',
          ),
        h('button', { type: 'button', onclick: () => save({ notSpending: true }) }, 'This was not spending'),
        h('button', { type: 'button', onclick: close }, 'Cancel'),
      ),
    ),
  );
}

/** What one deposit was. `save` receives { as, always }. */
export function depositSheet(d, { name, kinds, now, save, close }) {
  const always = h('input', { type: 'checkbox', id: 'alwaysFrom', checked: true });
  return h(
    'dialog',
    { class: 'sheet', 'aria-labelledby': 'depositTitle' },
    h('h2', { id: 'depositTitle' }, name),
    h(
      'p',
      { class: 'quiet' },
      `${money(d.amount)} · ${shortDay(d.day, true)} · ${bankName(d.account.split(':')[0])}`,
    ),
    d.shop && d.shop !== name && h('p', { class: 'quiet' }, `On the statement: ${d.shop}`),
    h('p', {}, 'What was this money?'),
    h(
      'div',
      { class: 'choices' },
      kinds.map(([as, label]) =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(as === now),
            onclick: () => save({ as, always: always.checked }),
          },
          label,
        ),
      ),
    ),
    h('label', { class: 'check', for: 'alwaysFrom' }, always, `Every deposit from ${name}`),
    h(
      'p',
      { class: 'quiet' },
      'Money that pays you back lowers what you spent. You can also mark the purchase it paid, and it will lower that one.',
    ),
    h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: close }, 'Cancel')),
  );
}

const CELL = {
  found: ['●', 'Read'],
  empty: ['○', 'Read, no movements'],
  part: ['◐', 'Read in part'],
  missing: ['✕', 'Missing'],
  misread: ['!', 'Found, but Saldo misread it'],
  later: ['·', 'Not issued yet'],
  none: ['', 'Nothing expected'],
};
export function coverageGrid(c) {
  if (!c.rows.length) return null;
  const short = (m) =>
    new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  return h(
    'section',
    { class: 'coverage', id: 'coverage' },
    h('h2', {}, 'Statements read'),
    h(
      'p',
      { class: 'quiet' },
      c.missing
        ? `${plural(c.missing, 'statement')} missing. Download it where it comes from and add the PDF.`
        : c.misread
          ? 'No statement is missing.'
          : 'Every statement expected so far has been read.',
      c.misread > 0 &&
        ` ${plural(c.misread, 'statement')} ${c.misread === 1 ? 'was' : 'were'} found, but Saldo misread ${c.misread === 1 ? 'it' : 'them'} and left the figures out. There is nothing for you to add: it needs a better template.`,
    ),
    h(
      'div',
      { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Statements by account and month' },
      h(
        'table',
        {},
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            h('th', { scope: 'col' }, 'Account'),
            c.months.map((m) => h('th', { scope: 'col' }, short(m))),
          ),
        ),
        h(
          'tbody',
          {},
          c.rows.map((r) =>
            h(
              'tr',
              {},
              h('th', { scope: 'row' }, r.name, r.last4 && h('span', { class: 'quiet' }, ` ${r.last4}`)),
              r.cells.map((x, i) =>
                h(
                  'td',
                  { class: `is-${x}`, title: `${monthName(c.months[i])}: ${CELL[x][1]}` },
                  h('span', { 'aria-hidden': 'true' }, CELL[x][0]),
                  h('span', { class: 'sr' }, CELL[x][1]),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
    h(
      'p',
      { class: 'quiet key' },
      ['found', 'empty', 'part', 'missing', 'misread', 'later']
        .filter((k) => !['part', 'misread'].includes(k) || c.rows.some((r) => r.cells.includes(k)))
        .map((k) =>
          h('span', {}, h('b', { class: `is-${k}`, 'aria-hidden': 'true' }, CELL[k][0]), ` ${CELL[k][1]}`),
        ),
    ),
  );
}
