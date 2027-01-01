// A month, a quarter, a half or a year, as lists of months: '2026-11'.
export const UNITS = { M: 'Month', Q: 'Quarter', H: 'Half', Y: 'Year' };
const SIZE = { M: 1, Q: 3, H: 6, Y: 12 };
const NAMES = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2026, i, 1)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }),
);
const index = (month) => Number(month.slice(5)) - 1;
export const shift = (month, n) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), index(month) + n, 1)).toISOString().slice(0, 7);

/** The months of the period that holds this one. */
export function spanOf(month, unit) {
  const first = shift(month, -(index(month) % SIZE[unit]));
  return Array.from({ length: SIZE[unit] }, (_, i) => shift(first, i));
}
/** The last month of the period that many steps away. */
export const stepped = (month, unit, n) => spanOf(shift(spanOf(month, unit)[0], n * SIZE[unit]), unit).at(-1);
export const nameOfMonth = (month) => NAMES[index(month)];
export const shortMonth = (month) => NAMES[index(month)].slice(0, 3);
export function titleOf(month, unit) {
  const [year, n] = [month.slice(0, 4), index(month)];
  if (unit === 'M') return `${NAMES[n]} ${year}`;
  if (unit === 'Q') return `Q${Math.floor(n / 3) + 1} ${year}`;
  return unit === 'H' ? `H${n < 6 ? 1 : 2} ${year}` : `FY${year}`;
}
