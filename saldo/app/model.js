export function plan({ cash, bills, reserve, days, transactions }) {
  const available = cash - bills - reserve;
  const pace = transactions.filter((t) => !t.excluded && t.age < 7).reduce((sum, t) => sum + t.amount, 0) / 7;
  return {
    available,
    daily: Math.max(0, Math.floor(available / days)),
    pace,
    end: Math.round(available - pace * days),
  };
}
export function reason(t, rows) {
  const duplicate = rows.some(
    (r) =>
      r.id < t.id &&
      r.age === t.age &&
      r.account === t.account &&
      r.amount === t.amount &&
      r.name.trim().toLowerCase() === t.name.trim().toLowerCase(),
  );
  if (duplicate) return 'Same merchant, account, day and amount';
  if (t.amount >= 100000) return 'Large charge · at least $100.000';
  return '';
}
export function future(start, monthly, rate, years) {
  let value = start;
  for (let i = 0; i < years * 12; i++) value = value * (1 + rate / 100) ** (1 / 12) + monthly;
  return Math.round(value);
}

// Use UTC calendar arithmetic on local date components to avoid DST shifts.
export function dueDates(day, days, today = new Date()) {
  const y = today.getFullYear(),
    m = today.getMonth();
  const origin = Date.UTC(y, m, today.getDate());
  const results = [];
  for (let i = 0; i <= Math.ceil(days / 28) + 1; i++) {
    const last = new Date(Date.UTC(y, m + i + 1, 0)).getUTCDate();
    const offset = (Date.UTC(y, m + i, Math.min(day, last)) - origin) / 86400000;
    if (offset >= 0 && offset < days) results.push(offset);
  }
  return results;
}

// Calendar days, independent of the number of hours in a local day.
export function dayNumber(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}
export function monthDay(anchor, day, shift = 0) {
  const d = new Date(anchor * 86400000);
  const y = d.getUTCFullYear(),
    m = d.getUTCMonth() + shift;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(day, last)) / 86400000;
}
export function nextDay(today, day) {
  const candidate = monthDay(today, day);
  return candidate < today ? monthDay(today, day, 1) : candidate;
}
export function cycle(card, today = dayNumber()) {
  const close = nextDay(today, card.close);
  return { close, due: nextDay(close + 1, card.due) };
}
export const debt = (card) => card.charges.reduce((n, c) => n + c.amount, 0);
export function charge(card, amount, today = dayNumber()) {
  if (amount <= 0 || amount > card.limit - debt(card)) throw Error('Invalid charge');
  const dates = cycle(card, today);
  const bucket = card.charges.find((c) => c.close === dates.close && c.due === dates.due);
  if (bucket) bucket.amount += amount;
  else card.charges.push({ ...dates, amount });
  return dates.due;
}
export function repay(bank, card, amount) {
  if (amount <= 0 || amount > bank.balance || amount > debt(card)) throw Error('Invalid payment');
  bank.balance -= amount;
  let left = amount;
  card.charges.sort((a, b) => a.due - b.due);
  for (const c of card.charges) {
    const paid = Math.min(c.amount, left);
    c.amount -= paid;
    left -= paid;
  }
  card.charges = card.charges.filter((c) => c.amount);
}
export function snapshot(s, recurring, transactions, today = new Date()) {
  const banks = s.accounts.filter((a) => a.kind === 'bank' && !a.archived);
  const cards = s.accounts.filter((a) => a.kind === 'card' && !a.archived);
  const cash = banks.reduce((n, b) => n + b.balance, 0);
  const used = cards.reduce((n, c) => n + debt(c), 0);
  const limit = cards.reduce((n, c) => n + c.limit, 0);
  const worth = cash + s.start + s.other - used;
  const gain = Math.round(s.start * ((1 + s.rate / 100) ** (1 / 12) - 1));
  const fixed = recurring.reduce((a, b) => a + b.amount, 0);
  const upcoming = recurring.reduce((a, b) => a + b.amount * dueDates(b.day, s.days, today).length, 0);
  const cutoff = dayNumber(today) + s.days;
  const payment = cards.flatMap((c) => c.charges).reduce((n, c) => n + (c.due < cutoff ? c.amount : 0), 0);
  const bills = upcoming + payment + s.bills;
  return {
    cash,
    credit: limit - used,
    used,
    limit,
    banks,
    cards,
    worth,
    gain,
    fixed,
    upcoming,
    payment,
    bills,
    ...plan({ ...s, cash, bills, transactions }),
  };
}
