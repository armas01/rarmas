// The sentences Saldo writes, each by a fixed rule. A change is told only between complete months, and a cause only when it explains half of it.
import { money } from './dom.js';
import { partsOf, sum } from './flows.js';
import { nameOfMonth, spanOf, stepped, titleOf } from './periods.js';

const WORTH = 50_000; // pesos: a smaller change is noise
const SHARE = 0.1;
const PATH = ['flow', 'group', 'who'];
export const inside = (list, path, months) =>
  list.filter((e) => months.includes(e.month) && path.every((p, i) => e[PATH[i]] === p));

/** What a path takes in a usual month: the median of the complete months outside this period. Null with fewer than three. */
export function usual({ list, closed }, path, months) {
  const each = closed
    .filter((m) => !months.includes(m))
    .map((m) => sum(inside(list, path, [m])))
    .sort((a, b) => a - b);
  if (each.length < 3) return null;
  return (each[Math.floor((each.length - 1) / 2)] + each[Math.ceil((each.length - 1) / 2)]) / 2;
}

const WORDS = {
  'From people': 'what people sent you',
  Pay: 'your pay',
  'Sent to people': 'what you sent to people',
};
const inWords = (name) => WORDS[name] ?? name;

/** How a path changed since the period before, and why. `data`: { list, closed }. */
export function change(data, path, { month, unit }) {
  const months = spanOf(month, unit);
  const before = spanOf(stepped(month, unit, -1), unit);
  const now = months.filter((m) => data.closed.includes(m));
  const then = before.filter((m) => data.closed.includes(m));
  if (!now.length) return 'Still open, so it is not compared.';
  if (!then.length) return 'There is no earlier period to compare it with.';
  // Periods with a different number of complete months are compared month for month.
  const even = now.length === months.length && then.length === before.length;
  const per = (ms) => sum(inside(data.list, path, ms)) / (even ? 1 : ms.length);
  const [a, b] = [per(now), per(then)];
  const name = titleOf(before[0], unit);
  const by = Math.abs(a - b);
  if (by < WORTH || by < SHARE * Math.abs(b))
    return `About the same as ${name}${even ? '' : ', month for month'}.`;
  const said = `${money(by)}${even ? '' : ' a month'} ${a > b ? 'more' : 'less'} than ${name}${even ? '' : ' on average'}.`;
  if (path.length > 1) return said;
  const of = (ms) =>
    new Map(
      partsOf(
        data.list.filter((e) => ms.includes(e.month)),
        path,
      ).map((p) => [p.name, p.value / (even ? 1 : ms.length)]),
    );
  const [x, y] = [of(now), of(then)];
  const causes = [...new Set([...x.keys(), ...y.keys()])]
    .map((n) => [n, (x.get(n) ?? 0) - (y.get(n) ?? 0)])
    .filter(([, d]) => Math.sign(d) === Math.sign(a - b))
    .sort((p, q) => Math.abs(q[1]) - Math.abs(p[1]));
  const enough = (n) => causes.slice(0, n).reduce((t, [, d]) => t + Math.abs(d), 0) >= by / 2;
  if (causes.length && enough(1)) return `${said} Mostly ${inWords(causes[0][0])}.`;
  return causes.length > 1 && enough(2)
    ? `${said} Mostly ${inWords(causes[0][0])} and ${inWords(causes[1][0])}.`
    : said;
}

/** What is complete in a period, in words: [strong, rest]. */
export function completeness({ closed, known, gaps = {} }, { month, unit }) {
  const months = spanOf(month, unit);
  const have = months.filter((m) => closed.includes(m));
  const title = titleOf(month, unit);
  if (!have.length) return ['Still open.', `${title} has no complete month yet, so nothing here is final.`];
  const by = have.filter((m) => gaps[m]);
  const hand = by.length
    ? `${by.map(nameOfMonth).join(' and ')} ${by.length > 1 ? 'were' : 'was'} closed by you without every statement.`
    : '';
  if (have.length === months.length)
    return [
      hand,
      hand
        ? ''
        : unit === 'M'
          ? 'Complete: every statement is in.'
          : `All ${months.length} months are complete.`,
    ];
  const open = months.filter((m) => known.includes(m) && !closed.includes(m)).map(nameOfMonth);
  const list = open.length > 1 ? `${open.slice(0, -1).join(', ')} and ${open.at(-1)}` : open[0];
  return [
    `${have.length} of ${months.length} months.`,
    [
      open.length
        ? `${list} ${open.length > 1 ? 'are' : 'is'} still open and not counted.`
        : 'There are no statements for the rest.',
      hand,
    ]
      .filter(Boolean)
      .join(' '),
  ];
}
