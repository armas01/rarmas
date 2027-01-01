"""Fintual's two certificates, which it emails when you ask for them in its app. Neither is locked."""
import re
from .model import Movement, Statement
from .text import clean, find_days, pesos

FIGURE = r'\$?\d[\d.]*(?:,\d+)?'
KIND = r'\b(deposito|retiro|movimiento (?:desde|a) otra inversion)\b'


def _number(text):
    return float(text.replace('$', '').replace('.', '').replace(',', '.'))


def fintual(lines, m):
    head = clean(' '.join(lines[:8]))
    if 'certificado de inversion' in head:
        return _value(lines, head)
    if 'certificado de transacciones' in head:
        return _movements(lines, head)
    return None


def _value(lines, head):
    """What each fund is worth, with a total for each kind of saving. The second date is the day of the balances."""
    days = find_days(head)
    total, sums, right = 0, 0, True
    found = False
    for line in lines:
        printed = re.findall(r'\$\s?\d[\d.]*(?:,\d+)?', line)
        if printed and re.match(r'\s*total\b', clean(line)):
            value = pesos(printed[-1])
            right = right and abs(value - sums) <= 5  # each fund is rounded
            total, sums, found = total + value, 0, True
        elif len(printed) == 2:
            sums += pesos(printed[1])
    if not days or not found:
        return None
    end = days[1] if len(days) > 1 else days[0]
    return Statement('fintual', 'investment', '', end, end, product='Fintual', closing=total, adds_up=right and sums == 0)


def _movements(lines, head):
    """Every deposit and withdrawal. Moving money between your own goals is neither."""
    days = find_days(head)
    rows, right = [], True
    for line in lines:
        day = re.match(r'\s*(\d\d/\d\d/\d{4})\b', line)
        if not day:
            continue
        kind = re.search(KIND, clean(line))
        figures = re.findall(FIGURE, line[:kind.start()])[-6:] if kind else []
        if len(figures) < 6:
            right = False  # a movement of a kind not seen before
            continue
        units_in, units_out, price, _, put, taken = map(_number, figures)
        right = right and abs((units_in + units_out) * price - put - taken) <= max(2, price / 1000)
        if kind[1] in ('deposito', 'retiro'):
            value = round(put - taken)
            rows.append(Movement(key='', bank='fintual', type='investment', last4='', day=find_days(day[1])[0], kind='invest' if value > 0 else 'divest', amount=value,
                                 source='statement', total=abs(value), other='fintual'))
    if not days or not rows:
        return None
    return Statement('fintual', 'investment', '', days[0], min(r.day for r in rows), product='Fintual', rows=rows, adds_up=right)
