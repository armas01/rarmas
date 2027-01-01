"""Fintual's two certificates, which it emails when you ask for them in its app. One has what it is worth; the other, every deposit and withdrawal."""
import re
from .table import account
from .text import clean, find_days, pesos

FIGURE = r'\$?\d[\d.]*(?:,\d+)?'
KIND = r'\b(deposito|retiro|movimiento (?:desde|a) otra inversion)\b'
ROUNDED = 5  # each fund is rounded


def _number(text):
    return float(text.replace('$', '').replace('.', '').replace(',', '.'))


def _investment(start, end, closing, rows, right):
    return {**account('investment', '', start, end, None, closing, rows, product='Fintual'), 'off': 0 if right else 1_000_000}


def value(lines, day=None):
    """What each fund is worth, with a total for each kind of saving. The second date is the day of the balances."""
    head = clean(' '.join(lines[:8]))
    days = find_days(head)
    if 'certificado de inversion' not in head or not days:
        return None
    total, funds, right, found = 0, 0, True, False
    for line in lines:
        printed = re.findall(r'\$\s?\d[\d.]*(?:,\d+)?', line)
        if printed and re.match(r'\s*total\b', clean(line)):
            amount = pesos(printed[-1])
            right = right and abs(amount - funds) <= ROUNDED
            total, funds, found = total + amount, 0, True
        elif len(printed) == 2:
            funds += pesos(printed[1])
    end = days[1] if len(days) > 1 else days[0]
    return _investment(end, end, total, [], right and funds == 0) if found else None


def movements(lines, day=None):
    """Every deposit and withdrawal. Moving money between your own goals is neither."""
    head = clean(' '.join(lines[:8]))
    days = find_days(head)
    if 'certificado de transacciones' not in head or not days:
        return None
    rows, right = [], True
    for line in lines:
        when = re.match(r'\s*(\d\d/\d\d/\d{4})\b', line)
        if not when:
            continue
        kind = re.search(KIND, clean(line))
        figures = re.findall(FIGURE, line[:kind.start()])[-6:] if kind else []
        if len(figures) < 6:
            right = False  # a movement of a kind not seen before
            continue
        units_in, units_out, price, _, put, taken = map(_number, figures)
        right = right and abs((units_in + units_out) * price - put - taken) <= max(2, price / 1000)
        if kind[1] in ('deposito', 'retiro'):
            amount = round(put - taken)
            rows.append((find_days(when[1])[0], amount, '', 'invest' if amount > 0 else 'divest', amount))
    return _investment(min(r[0] for r in rows), days[0], None, rows, right) if rows else None
