// "1,2,4 reimbursed" and "3: 50k from friends", turned into decisions. What is not understood changes nothing.
import { plain, shopKey } from './categories.js';
import { money as pesos, shortDay } from './dom.js';

const WORDS = [
  ['Fuel', /fuel|petrol|gas|bencina|combustible/],
  ['Gym and supplements', /gym|gimnasio|supplement|suplement/],
  ['Transport and parking', /transport|parking|taxi|uber|estacionamiento/],
  ['Health and dental', /health|dental|doctor|medic|salud/],
  ['Pharmacy and personal', /pharmac|farmacia/],
  ['Eating out and delivery', /eating|restaurants|delivery|comida/],
  ['Groceries', /grocer|supermarket|supermercado/],
  ['Travel', /travel|trips?\b|viaje/],
  ['Subscriptions', /subscription|suscripcion/],
  ['Motorcycle and car', /motorcycle|moto\b|\bcar\b|\bauto\b/],
  ['Outings and sport', /outing|sport|deporte/],
  ['Gifts', /gift|regalo/],
  ['Shopping', /^shopping|^compras$/],
];
const HELP = 'Write it like “1,2,4 reimbursed” or “3: 50k from friends”.';
const PAID = /reimburs|paid back|refund|reembols|devuel|devolv|pagad/;
const OWED = /\bowe[sd]?\b|\bwill (?:pay|be)|\bpending\b|\bme deben?\b|\bpendiente/;
const MINE = /\bmine\b|\bnot? (?:reimbursed|paid)|\bmi[ao]s?\b|no reembols/;
const listed = (ns) => (ns.length > 1 ? `${ns.slice(0, -1).join(', ')} and ${ns.at(-1)}` : String(ns[0]));

function numbers(text) {
  const out = [];
  for (const part of text.split(/\s*(?:,|&|\band\b|\by\b)\s*/).filter(Boolean)) {
    const [, a, b] = /^(\d+)(?:\s*(?:-|–|to)\s*(\d+))?$/.exec(part) ?? [];
    if (!a) return null;
    for (let n = +a; n <= +(b ?? a) && out.length < 100; n++) out.push(n);
  }
  return [...new Set(out)];
}
/** Pesos, or a share of `of`. Undefined when none is said, null when it makes no sense. */
function amountIn(text, of) {
  if (/\b(half|mitad)\b/.test(text)) return Math.round(of / 2);
  const m = /(\d[\d.,]*)\s*(k|mil|m|%)?(?![a-z])/.exec(text);
  if (!m) return undefined;
  if (m[2] === '%') return +m[1] <= 100 ? Math.round((of * +m[1]) / 100) : null;
  if (m[2] === 'k' || m[2] === 'mil') return Math.round(parseFloat(m[1].replace(',', '.')) * 1000);
  if (m[2] || !/^(\d+|\d{1,3}([.,]\d{3})+)$/.test(m[1])) return null;
  const n = +m[1].replace(/[.,]/g, '');
  return n < 100 ? null : n; // "1 2 4": numbers without commas, not an amount
}
const whoIn = (text) => /\b(?:from|by|de|por)\s+([^,;]{1,40})\s*$/i.exec(text)?.[1].trim() ?? '';

/** { set: [{ key, keys, amount, by }], owed: the same, mine: [row], rules, says } or { error }. */
export function readAnswer(text, rows) {
  const out = { set: [], mine: [], owed: [], rules: [], says: '' };
  const says = [];
  let restIsMine = false;
  const clauses = text
    .split(/[;\n]|\.\s|,\s*(?=(?:the\s+)?(?:rest|others|el resto|lo demas)\b)/i)
    .map((c) => c.trim().replace(/\.$/, ''))
    .filter(Boolean);
  if (!clauses.length) return { error: HELP };
  for (const clause of clauses) {
    const low = plain(clause);
    if (/^(the )?(rest|others|el resto|lo demas)\b/.test(low) && MINE.test(low)) {
      restIsMine = true;
      continue;
    }
    if (/\balways\b|\bsiempre\b/.test(low) && PAID.test(low) && !MINE.test(low)) {
      const what = low
        .split(/\b(?:is|are|es|son|siempre|always)\b/)[0]
        .replace(/^(?:the|el|la|los|las)\s+/, '')
        .trim();
      const category = WORDS.find(([, words]) => words.test(what))?.[0];
      const shop = shopKey(what);
      if (category) out.rules.push({ category, by: whoIn(clause) });
      else if (shop.length > 2 && rows.some((r) => shopKey(r.shop).includes(shop)))
        out.rules.push({ shop, by: whoIn(clause) });
      else return { error: `No category or shop here is called “${what}”.` };
      continue;
    }
    const [, list, rest] =
      /^((?:\d+\s*(?:-|–|to|,|&|and\b|y\b)?\s*)+?)(?=\s*[:]|\s+[^\d\s,&-]|\s+\d|\s*$)\s*:?\s*(.*)$/i.exec(
        clause,
      ) ?? [];
    const ns = list && numbers(list.trim());
    if (!ns?.length) return { error: HELP };
    const wrong = ns.find((n) => n < 1 || n > rows.length);
    if (wrong !== undefined) return { error: `There is no number ${wrong} in this list.` };
    const chosen = ns.map((n) => rows[n - 1]);
    const words = plain(rest);
    if (MINE.test(words)) {
      out.mine.push(...chosen);
      says.push(`${listed(ns)}: yours`);
      continue;
    }
    const total = chosen.reduce((n, r) => n + r.bought, 0);
    const by = whoIn(rest);
    const amount = amountIn(words, total);
    if (amount === null)
      return { error: /^\d/.test(words) ? 'Put commas between the numbers, such as “1,2,4”.' : HELP };
    if (
      amount === undefined &&
      words &&
      !PAID.test(words) &&
      !OWED.test(words) &&
      !by &&
      !/^(yes|si|full|all|todo)\b/.test(words)
    )
      return { error: HELP };
    if (amount > total)
      return {
        error: `${pesos(amount)} is more than ${ns.length > 1 ? 'those purchases' : `number ${ns[0]}`} cost: ${pesos(total)}.`,
      };
    const owes = OWED.test(words);
    let left = amount ?? total;
    chosen.forEach((r, i) => {
      const mine = i === chosen.length - 1 ? left : Math.round(((amount ?? total) * r.bought) / total);
      left -= mine;
      (owes ? out.owed : out.set).push({ key: r.key, keys: r.keys, amount: mine, by });
    });
    const from = by ? ` by ${by}` : '';
    if (owes) says.push(`${listed(ns)}: ${pesos(amount ?? total)} owed to you${from}`);
    else if (amount === undefined) says.push(`${listed(ns)}: paid back in full${from}, ${pesos(total)}`);
    else if (ns.length > 1) says.push(`${pesos(amount)} shared between ${listed(ns)} by what each cost`);
    else says.push(`${ns[0]}: ${pesos(amount)} of ${pesos(total)} paid back${from}`);
  }
  if (restIsMine) {
    const named = new Set([...out.set, ...out.owed, ...out.mine].map((x) => x.key));
    out.mine.push(...rows.filter((r) => !named.has(r.key)));
    says.push('the rest: yours');
  }
  out.says = says.join('. ');
  return out;
}

const without = (map, keys) => Object.fromEntries(Object.entries(map ?? {}).filter(([k]) => !keys.has(k)));
/** A new set of decisions with the answer in it. */
export function applyAnswer(money, rows, answer) {
  const keys = new Set([...answer.set, ...(answer.owed ?? []), ...answer.mine].flatMap((x) => x.keys));
  const next = {
    ...money,
    paidBack: without(money.paidBack, keys),
    backBy: without(money.backBy, keys),
    mine: without(money.mine, keys),
    owed: without(money.owed, keys),
  };
  for (const s of answer.set) {
    next.paidBack[s.key] = s.amount;
    if (s.by) next.backBy[s.key] = s.by;
  }
  for (const s of answer.owed ?? []) next.owed[s.key] = { amount: s.amount, by: s.by };
  for (const r of answer.mine) next.mine[r.key] = true;
  const same = (a, b) => a.category === b.category && a.shop === b.shop;
  if (answer.rules.length)
    next.rules = [
      ...(money.rules ?? []).filter((r) => !answer.rules.some((x) => same(x, r))),
      ...answer.rules,
    ];
  return next;
}

const SOON = 45; // days in which someone usually pays you back
/** Why a purchase may have been paid back. Only what the data shows. */
export function hintsFor(row, all, received) {
  const out = [];
  const paid = received.find((d) => d.amount === row.bought && d.day >= row.day && d.day <= row.day + SOON);
  if (paid) out.push(`${paid.shop || 'Someone'} sent you ${pesos(paid.amount)} on ${shortDay(paid.day)}`);
  const shop = shopKey(row.shop);
  const before = shop && all.find((r) => r.key !== row.key && r.paidBack > 0 && shopKey(r.shop) === shop);
  if (before) out.push(`This shop was paid back before${before.by ? `, by ${before.by}` : ''}`);
  const sameDay = shop ? all.filter((r) => r.day === row.day && shopKey(r.shop) === shop).length : 0;
  if (sameDay > 1) out.push(`${sameDay} from this shop that day`);
  return out.join('. ');
}
