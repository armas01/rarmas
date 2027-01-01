"""BICE: the checking account, and BICE Inversiones in its two designs."""
import re
from .table import ROW, account, kind_of, numbers
from .text import clean, find_days, near_day, to_date, to_day

OUT, IN = 37, 19  # how far before the balance the columns of money out and in end
FURTHEST = 60
ROUNDED = 5  # BICE Inversiones rounds each of its figures


def _who(text, amount):
    """Who is on the other side, in the long sentences BICE writes."""
    m = re.search(r'\btransferencia de (.+?) rut\b' if amount > 0 else r'\bdesde banco \S+ a (.+?) rut\b', clean(text))
    return text[m.start(1):m.end(1)] if m else text


def _to_oneself(text):
    """`Transferencia de ME Rut N desde Banco BICE a ME Rut N`. The same number twice."""
    found = [re.sub(r'\D', '', n) for n in re.findall(r'rut\s+(\d[\d.]*-?[\dk])', clean(text))]
    return len(found) > 1 and found[0] == found[1]


def checking(lines, day):
    """It prints no heading, no account number and no year. Its first line gives the place of the balance."""
    first = next((i for i, l in enumerate(lines) if re.match(r'\s*\d\d/\d\d\s+saldo inicial', clean(l)) and numbers(l)), None)
    if first is None:
        return None
    _, edge, opening = numbers(lines[first])[-1]
    rows, closing, last = [], opening, None
    for i, line in enumerate(lines[first:], first):
        m = ROW.match(line)
        when = m and near_day(m[1], m[2], day)
        if when is None:
            continue
        last = when
        found = {}
        for a, b, amount in numbers(line):
            # The columns move a little from one PDF to the next, so the nearest one is taken.
            name = min((('out', OUT), ('in', IN), ('balance', 0)), key=lambda k: abs(edge - b - k[1]))[0]
            if a > m.end() and edge - b <= FURTHEST:
                found[name] = (amount, a)
        closing = found['balance'][0] if 'balance' in found else closing
        if i == first or not ('out' in found or 'in' in found):
            continue
        text = line[m.end():min(a for _, a in found.values())].strip()
        for below in lines[i + 1:i + 7]:  # the description goes on below
            if ROW.match(below) or below.startswith('==='):
                break
            text += ' ' + below.strip()
        text = ' '.join(re.sub(r'^\d{6,}\s+', '', text).split())
        amount = found.get('in', (0,))[0] - found.get('out', (0,))[0]
        rows.append((when, amount, _who(text, amount), kind_of(text, amount), amount, _to_oneself(text)))
    if last is None:
        return None
    d = to_date(last)
    month_end = to_day(d.year + d.month // 12, d.month % 12 + 1, 1) - 1
    return account('checking', '', near_day(*ROW.match(lines[first]).groups()[:2], day), min(month_end, day), opening, closing, rows)


def _after(line, label):
    """The first figure after a label on the same line."""
    p = re.search(label, clean(line))
    return next((v for a, _, v in numbers(line) if p and a >= p.end()), None)


def _deposits(lines):
    """The older design says its gain leaves out term deposits and savings books. What they grew is in the table in pesos, which comes first."""
    total = 0
    for label in (r'^\s*depositos a plazo', r'^\s*libretas? de ahorro'):
        row = next((n for l in lines if re.search(label, clean(l)) and len(n := [v for _, _, v in numbers(l)]) >= 5), None)
        if row:
            before, bought, sold, _, now = row[:5]
            total += now - before - bought + abs(sold)
    return total


def investments(lines, day=None):
    """What it is worth, what it was worth a month before, and what went in, came out and was gained."""
    if not any('inversiones' in clean(l) for l in lines[:25]) or not any('patrimonio' in clean(l) for l in lines):
        return None
    period = next((d for l in lines if 'periodo' in clean(l) and len(d := find_days(l)) >= 2), None)
    if not period:
        return None
    rate = next((r for l in lines if (r := re.search(r'tipo de cambio cierre\D*(\d{1,2}\.?\d{3}|\d{3})(?:,(\d))?', clean(l)))), None)
    heading = next((i for i, l in enumerate(lines[:-1]) if re.search(r'^\s*patrimonio\b.*patrimonio al.*\babonos de\b.*\brentado en\b', clean(l))), None)
    if heading is not None:
        printed = [v for _, _, v in numbers(lines[heading + 1])]
        if len(printed) < 5:
            return None
        closing, opening, put, taken, gained = printed[:5]
    else:
        first = lambda label: next((v for l in lines if (v := _after(l, label)) is not None), None)
        opening, closing = first(r'valor inicial al [\d/-]+\s*(?:\(\w\))?'), first(r'valor final al [\d/-]+\s*(?:\(\w\))?')
        put, taken, gained = first(r'^\s*abonos/\w+\s*(?:\(\w\))?'), 0, first(r'^\s*ganancia/\w+\s*(?:\(\w\))?')
        if None in (opening, closing, put, gained):
            return None
        gained += _deposits(lines)
    off = opening + put - abs(taken) + gained - closing
    return {**account('investment', '', *period[:2], opening, closing, []), 'put_in': put, 'taken_out': abs(taken), 'off': 0 if abs(off) <= ROUNDED else off,
            'dollar_rate': int(rate[1].replace('.', '')) * 10 + int(rate[2] or 0) if rate else None}
