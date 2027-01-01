"""Tenpo: the prepaid account, in its two designs, and the credit card in pesos."""
import re
from .official import charges, first
from .table import MONEY, account, kind_of, money, numbers, phrases, table
from .text import clean, find_days, pesos


def checking(lines, day=None):
    """It prints no opening balance: only the closing one, and the totals of money out and in."""
    if not any('cartola mensual de movimientos' in clean(l) for l in lines[:6]):
        return None
    numbered = first(lines, r'tarjeta mastercard', lambda s: re.match(r'\s*[\dXx*]{8,}?(\d{4})(?!\d)', s))
    start, end = first(lines, r'\bdesde\b', find_days), first(lines, r'\bhasta\b', find_days)
    at = next((i for i, l in enumerate(lines[:-1]) if re.search(r'total cargos\s+total abonos', clean(l))), None)
    printed = [v for _, _, v in numbers(lines[at + 1])] if at is not None else []
    moved = table(lines[:at], end[0]) if end else None
    if not numbered or not start or moved is None or len(printed) < 3:
        return None
    went, came, closing = printed[:3]
    rows = []
    for when, amount, text in moved:
        name = phrases(text)[0][2] if text else ''  # the kind of movement comes after it
        rows.append((when, amount, name, 'interest' if 'ganancia diaria' in clean(name) else kind_of(name, amount), amount))
    right = went == -sum(r[1] for r in rows if r[1] < 0) and came == sum(r[1] for r in rows if r[1] > 0)
    # Without an opening balance nothing proves the movements, and Saldo says it misread them.
    return account('prepaid', numbered[1], start[0], end[0], closing + went - came if right else None, closing, rows)


def card(lines, day=None):
    if not any('estado de cuenta de tarjeta de credito' in clean(l) for l in lines[:10]):
        return None
    heading = next((i for i, l in enumerate(lines[:-1]) if re.search(r'nombre del titular.*tarjeta de credito', clean(l))), None)
    below = lines[heading + 1] if heading is not None else ''
    endings = re.findall(r'\d{4}[xX*]{4,}(\d{4})(?!\d)', below)[::-1]  # the physical card is printed last
    limits = first(lines, r'^\s*cupo total\b(?! avance)', lambda s: v if len(v := money(s)) >= 3 else None)
    period = first(lines, r'periodo facturado', lambda s: d if len(d := find_days(s)) >= 2 else None)
    billed = first(lines, r'monto total facturado(?: \(?o? ?a pagar\)?)?', lambda s: re.match(r'[^\d$-]*(?:\$\s*)?(' + MONEY + r')(?!\d)', s))
    if not endings or not limits or not period or not billed:
        return None
    before = first(lines, r'monto facturado .{0,8}a pagar.{0,3} ?.?periodo anterior.?', money)
    due = first(lines, r'pagar hasta', find_days)
    sections = [first(lines, rf'^\s*{n}\s*\.\s*{name}', money) for n, name in ((1, 'total operaciones'), (2, 'productos o servicios'), (3, 'cargos, comisiones'))]
    return account('card', endings[0], *period[:2], before[0] if before else None, pesos(billed[1]), charges(lines, period[1]), also=endings[1:], due=due[0] if due else None, limit=limits[0], used=limits[1],
                   charged=sum(s[-1] for s in sections if s) if sections[0] else None, holder=phrases(below)[0][2])
