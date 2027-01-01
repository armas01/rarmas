"""AFP UNO: the pension savings. A short statement every month, and a full one every four months."""
import re
from .table import account
from .text import clean, find_days, pesos, to_date, to_day

ROUNDED = 5


def _amounts(text):
    """The sum of the amounts that carry a $: a footnote's number beside them does not count."""
    found = re.findall(r'\$\s*(-?[\d.]+)', text)
    return sum(pesos(v) for v in found) if found else None


def _asked(lines, label):
    """The answer printed beside a question."""
    return next((v for l in lines if (p := re.search(label, clean(l))) and (v := _amounts(l[p.end():])) is not None), None)


def _pension(start, end, opening, closing, put, taken, off):
    return {**account('pension', '', start, end, opening, closing, []), 'put_in': put, 'taken_out': taken, 'off': off}


def month(lines, day=None):
    """What it is worth, proved by the units held and the price of each, and what went in."""
    if not any('tu estado de cuenta mensual' in clean(l) for l in lines[:6]):
        return None
    text = clean(' '.join(' '.join(l.split()) for l in lines))
    priced = re.search(r'valor cuota al (\d\d/\d\d/\d{4})(.*)', text)
    total = next((_amounts(lines[i + 1]) for i, l in enumerate(lines[:-1]) if re.search(r'^\s*total \S+ al \d+ de ', clean(l))), None)
    held = [m.groups() for l in lines if (m := re.fullmatch(r'\s*\$\s*([\d.]+)\s+([a-e])\s+([\d.]+),(\d\d)\s*', clean(l)))]
    put = _asked(lines, r'cuanto aporte\?')
    if not priced or total is None or not held or put is None:
        return None
    cents = lambda whole, rest: int(whole.replace('.', '')) * 100 + int(rest)
    prices = {fund: cents(a, b) for fund, a, b in re.findall(r'fondo ([a-e]) \$([\d.]+),(\d\d)', priced[2])}
    taken = 0
    for line in lines:
        question = re.search(r'¿([^?]+)\?', clean(line))
        amount = question and _amounts(line[question.end():])
        if not amount or 'cuanto aporte' in question[1]:
            continue
        if not re.search(r'\b(?:gire|retire|saque)\b', question[1]):
            return None  # money that moved and nobody knows how
        taken += abs(amount)
    right = total == sum(pesos(v) for v, *_ in held)
    for value, fund, whole, rest in held:
        price = prices.get(fund)
        # Units are printed with two decimals, so the value can be off by half of the last one.
        right = right and price is not None and abs(cents(whole, rest) * price / 10_000 - pesos(value)) <= price / 100 * 0.005 + ROUNDED
    end = find_days(priced[1])[0]
    d = to_date(end)
    return _pension(to_day(d.year, d.month, 1), end, None, total, put, taken, 0 if right else total or 1)


def four_months(lines, day=None):
    """Everything between two dates: contributions, commissions, other money in and out, and what it gained."""
    if not any('cuatrimestre' in clean(l) for l in lines[:12]):
        return None
    ends = [(find_days(l)[0], v) for l in lines if re.search(r'cuanto ahorro \S+ al \d', clean(l)) and (v := _amounts(l)) is not None]
    moved = [_asked(lines, label) for label in (r'cuanto aporte\?', r'comisiones a la [^?]*\?', r'otros ingresos\?', r'otros egresos\?')]
    gained = _asked(lines, r'ganancia \S+ perdida del cuatrimestre\?')
    if len(ends) < 2 or gained is None or None in moved:
        return None
    (before, opening), (end, closing) = ends[0], ends[-1]
    start = before + 1 if to_date(before).day > 15 else before
    off = opening + sum(moved) + gained - closing
    return _pension(start, end, opening, closing, sum(v for v in moved if v > 0), -sum(v for v in moved if v < 0), 0 if abs(off) <= ROUNDED else off)
