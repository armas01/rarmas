"""Chooses how to read a statement. Returns None for a layout it does not know: no figures are better than wrong ones."""
import re
from .card import read_card
from .fintual import fintual
from .model import Statement
from .table import ROW, after, maker, numbers, phrases, read_table, total
from .text import cents, clean, find_day, find_days, near_day, pesos, to_date, to_day


def _number(lines, label):
    for line in lines:
        p = re.search(label, clean(line))
        if p and (m := re.match(r'[^\dXx*]*([\dXx*][\dXx*-]{3,}\d)', line[p.end():])):
            return re.sub(r'\D', '', m[1])[-4:]
    return ''


def _finish(s, rows, opening, closing):
    s.rows, s.closing, s.opening = rows, closing, opening
    # Without the opening balance there is nothing to check the movements against.
    s.adds_up = None if closing is None or opening is None else opening + total(rows) == closing
    return s if closing is not None else None


def _santander_number(lines):
    found = re.search(r'(?<!\d)\d-\d{3}-\d\d-\d{5}-\d(?!\d)', ' '.join(lines))
    return re.sub(r'\D', '', found[0])[-4:] if found else ''


def santander(lines, m):
    where = next((i for i, l in enumerate(lines) if re.search(r'\bcta cte\b', clean(l))), None)
    period = next((d for l in lines[:20] if len(d := re.findall(r'\d\d/\d\d/\d{4}', l)) == 2), None)
    foreign = next((i for i, l in enumerate(lines[:12]) for _, _, t in phrases(l) if re.fullmatch(r'cuenta corriente \S{2,4}', clean(t))), None)
    if where is None and foreign is not None and period:
        return santander_foreign(lines, foreign, *map(find_day, period))
    if where is None or not period:
        return None
    last4 = _santander_number(lines[where:where + 3])
    start, end = map(find_day, period)
    table = read_table(lines, end, maker('santander', 'checking', last4))
    summary = next((numbers(lines[i + 1]) for i, l in enumerate(lines[:-1]) if re.search(r'saldo inicial.*saldo final', clean(l))), None)
    if not table or not last4 or not summary or len(summary) < 2:
        return None
    return _finish(Statement('santander', 'checking', last4, end, start), table[0], summary[0][2], summary[-1][2])


def santander_foreign(lines, where, start, end):
    """The checking account in dollars: the same page, with cents."""
    last4 = _santander_number(lines[where:where + 3])
    summary = next((numbers(lines[i + 1], cents) for i, l in enumerate(lines[:-1]) if re.search(r'saldo inicial.*saldo final', clean(l))), None)
    if not last4 or not summary or len(summary) < 2:
        return None
    if any('cartola sin movimientos' in clean(l) for l in lines):
        rows = []
    else:
        table = read_table(lines, end, maker('santander', 'checking', last4, 'USD'), value=cents)
        if not table:
            return None
        rows = table[0]
    return _finish(Statement('santander', 'checking', last4, end, start, currency='USD'), rows, summary[0][2], summary[-1][2])


def chile(lines, m):
    last4 = _number(lines, r'n\S? de cuenta\s*:')
    start, end = after(lines, r'\bdesde\s*:'), after(lines, r'\bhasta\s*:')
    if not last4 or end is None:
        return None
    head = clean(' '.join(lines[:8]))
    if 'cuenta corriente' not in head and 'linea de credito' in head:
        def value(label):
            line = next((l for l in lines if re.search(label, clean(l))), '')
            return next((v for _, _, v in numbers(line.replace(':', ' : ').replace(' : ', '  ')) if v is not None), None)
        limit, used = value(r'monto aprobado'), value(r'monto utilizado')
        if limit is None or used is None:
            return None
        return Statement('chile', 'line', last4, end, start, limit=limit, used=used, adds_up=True)
    table = read_table(lines, end, maker('chile', 'checking', last4))
    return table and _finish(Statement('chile', 'checking', last4, end, start), *table)


def _amount(line, label):
    """The first figure after a label on the same line."""
    p = re.search(label, clean(line))
    found = [v for a, _, v in numbers(line) if p and a >= p.end()]
    return found[0] if found else None


def _deposit_interest(lines):
    """The older page says its gain leaves out term deposits and savings books. Their growth is in the table in pesos, which comes first."""
    total = 0
    for label in (r'^\s*depositos a plazo', r'^\s*libretas? de ahorro'):
        row = next((n for l in lines if re.search(label, clean(l)) and len(n := [v for _, _, v in numbers(l)]) >= 5), None)
        if row:
            before, bought, sold, _, after = row[:5]
            total += after - before - bought + abs(sold)
    return total


def bice_funds(lines):
    """BICE Inversiones: what it is worth, what it was worth a month ago, and what went in, out and was gained."""
    days = next((d for l in lines if re.search(r'periodo', clean(l)) and len(d := find_days(l)) >= 2), None)
    if not days:
        return None
    s = Statement('bice', 'investment', '', days[1], days[0], product='BICE Inversiones')
    rate = next((r for l in lines if (r := re.search(r'tipo de cambio cierre\D*(\d{1,2}\.?\d{3}|\d{3})(?:,(\d))?', clean(l)))), None)
    s.fx = int(rate[1].replace('.', '')) * 10 + int(rate[2] or 0) if rate else None
    for i, line in enumerate(lines[:-1]):
        if re.search(r'^\s*patrimonio\b.*patrimonio al.*\babonos de\b.*\brentado en\b', clean(line)):
            printed = [v for _, _, v in numbers(lines[i + 1])]
            if len(printed) < 5:
                return None
            s.closing, s.opening, put, taken, gained = printed[:5]
            s.added = put - abs(taken)
            break
    else:
        def first(label):
            return next((v for l in lines if (v := _amount(l, label)) is not None), None)
        s.opening, s.closing = first(r'valor inicial al [\d/-]+\s*(?:\(\w\))?'), first(r'valor final al [\d/-]+\s*(?:\(\w\))?')
        s.added, gained = first(r'^\s*abonos/\w+\s*(?:\(\w\))?'), first(r'^\s*ganancia/\w+\s*(?:\(\w\))?')
        if gained is not None:
            gained += _deposit_interest(lines)
    if None in (s.opening, s.closing, s.added, gained):
        return None
    s.adds_up = abs(s.opening + s.added + gained - s.closing) <= 5  # each figure is rounded
    return s


def bice(lines, m):
    if any(re.search(r'\binversiones\b', clean(l)) for l in lines[:25]) and any('patrimonio' in clean(l) for l in lines):
        return bice_funds(lines)
    return bice_checking(lines, m)


def bice_checking(lines, m):
    """No header text, no year and no account number: the first line gives the balance column."""
    first = next((l for l in lines if re.match(r'\s*\d\d/\d\d\s+saldo inicial', clean(l))), None)
    if not first or not numbers(first):
        return None
    edge = numbers(first)[-1][1]
    days = [re.match(r'\s*(\d\d)/(\d\d)', l).groups() for l in lines if re.match(r'\s*\d\d/\d\d\s', l)]
    last = near_day(*days[-1], m.day)
    if last is None:
        return None
    d = to_date(last)
    month_end = to_day(d.year + d.month // 12, d.month % 12 + 1, 1) - 1
    end = min(month_end, m.day)
    table = read_table(lines, end, maker('bice', 'checking', ''), (lines.index(first) - 1, edge - 37, edge - 19, edge), wrapped=True)
    rows, opening, _ = table
    closing = opening
    for line in lines:
        if re.match(r'\s*\d\d/\d\d\s', line):
            closing = next((v for a, b, v in numbers(line) if abs(b - edge) <= 6), closing)
    return _finish(Statement('bice', 'checking', '', end, near_day(*days[0], m.day)), rows, opening, closing)


def _beside_or_below(lines, label):
    """A figure printed after its label, or under it on the next line."""
    for i, line in enumerate(lines):
        p = re.search(label, clean(line))
        if not p:
            continue
        beside = re.match(r'\s*:?\s*(\$?\s*-?[\d.]+)', line[p.end():])
        if beside:
            return pesos(beside[1])
        below = numbers(lines[i + 1]) if i + 1 < len(lines) else []
        if below:
            return min(below, key=lambda n: abs(n[0] - p.start()))[2]
    return None


def _totals(lines, rows):
    """Checks the movements against the totals printed at the end. None when there are none."""
    for i, line in enumerate(lines[:-1]):
        if re.search(r'total cargos\s+total abonos', clean(line)):
            printed = [v for _, _, v in numbers(lines[i + 1])]
            if len(printed) >= 2:
                return printed[:2] == [-sum(r.amount for r in rows if r.amount < 0), sum(r.amount for r in rows if r.amount > 0)]
    return None


def prepaid(lines, m):
    """Tenpo, Prex and Copec Pay print almost the same page."""
    last4 = _number(lines, r'n\S? cuenta prex|tarjeta mastercard|numero de cuenta')
    start, end = after(lines, r'\bdesde\b'), after(lines, r'\bhasta\b')
    if not last4 or end is None:
        return None
    table = read_table(lines, end, maker(m.bank, 'prepaid', last4))
    if not table:
        return None
    opening = _beside_or_below(lines, r'saldo inicial')
    closing = _beside_or_below(lines, r'saldo (?:disponible|final)(?: \(\*\))?')
    s = _finish(Statement(m.bank, 'prepaid', last4, end, start), table[0], opening, closing)
    if s and opening is None:
        s.adds_up = _totals(lines, s.rows)
        if s.adds_up:
            s.opening = closing - total(s.rows)
    if s and s.adds_up is False and opening is not None:
        # The other way round: money in was printed in the last column.
        for r in s.rows:
            r.amount = -r.amount
        s = _finish(s, s.rows, opening, closing)
        if not s.adds_up:
            for r in s.rows:
                r.amount = -r.amount
        else:
            make = maker(m.bank, 'prepaid', last4)
            s.rows = [make(r.day, r.amount, r.shop) for r in s.rows]
    return s


def falabella(lines, m):
    """Banco Falabella's checking account. The office and a document number come before the description."""
    last4 = _number(lines, r'numero de cuenta')
    start, end = after(lines, r'\bdesde\b'), after(lines, r'\bhasta\b')
    summary = next((numbers(lines[i + 1]) for i, l in enumerate(lines[:-1]) if re.search(r'saldo inicial\s+saldo final', clean(l))), None)
    if not last4 or end is None or not summary or len(summary) < 2:
        return None
    make, rows = maker('falabella', 'checking', last4), []
    for line in lines:
        row = ROW.match(line)
        printed = numbers(line[row.end():]) if row and row[3] else []
        if len(printed) < 3:
            continue
        # Money out, money in and balance are always there, in this order, but not under their headings.
        first = row.end() + printed[-3][0]
        words = [t for _, _, t in phrases(line[row.end():first]) if re.search(r'[^\W\d]', t)]
        day = to_day(row[3], row[2], row[1])
        if day is not None:
            rows.append(make(day, printed[-2][2] - abs(printed[-3][2]), words[-1] if words else ''))
    return _finish(Statement('falabella', 'checking', last4, end, start), rows, summary[0][2], summary[1][2])


READERS = {'fintual': fintual, 'falabella': falabella, 'santander': santander, 'chile': chile, 'bice': bice, 'tenpo': prepaid, 'prex': prepaid, 'copec': prepaid}


def read_statement(lines, m):
    try:
        lines = [line for line in lines if line.strip()]
        head = clean(' '.join(lines[:60]))
        if re.search(r'cupo utilizado', head) and re.search(r'cupo disponible', head):
            s = read_card(lines, m) if m.bank in ('santander', 'chile', 'falabella', 'tenpo', 'bice') else None
        else:
            s = READERS[m.bank](lines, m) if m.bank in READERS else None
    except (ValueError, IndexError, TypeError, AttributeError):
        return None  # a layout close to a known one, but not the same
    if s:
        s.received = m.day
        for i, r in enumerate(s.rows):
            r.key = f'{s.bank}:{s.type}:{s.last4}:{r.day}:{r.amount}:{clean(r.shop)[:24]}:{sum(1 for x in s.rows[:i] if (x.day, x.amount, x.shop) == (r.day, r.amount, r.shop))}'
    return s
