"""Santander: the credit card in pesos, and the checking accounts in pesos and dollars."""
import re
from .table import MONEY, account, kind_of, money, numbers, phrases, table
from .text import cents, clean, find_days, pesos, to_day


def _first(lines, label, find):
    for line in lines:
        if (p := re.search(label, clean(line))) and (found := find(line[p.end():])):
            return found
    return None


def _holder(line):
    """The name printed beside the account: words in capitals, and nothing else."""
    return next((t for _, _, t in phrases(line) if re.fullmatch(r"[^\W\d_]{2,}(?: [^\W\d_']+){1,6}", t) and t.isupper() and not re.match(r'cta|cuenta', clean(t))), '')


def checking(lines, day=None):
    """Any checking account, in pesos or dollars. The design of October 2026 and the one before it, which names the plan where the new one says PESO."""
    dollars, where = False, next((i for i, l in enumerate(lines) if re.search(r'\bcta cte \S', clean(l))), None)
    if where is None:
        where = next((i for i, l in enumerate(lines[:12]) for _, _, t in phrases(l) if re.fullmatch(r'cuenta corriente \S{2,4}', clean(t))), None)
        dollars = True
    value = cents if dollars else pesos
    period = next((d for l in lines[:20] if len(d := find_days(l)) == 2), None)
    totals = next((lines[i + 1] for i, l in enumerate(lines[:-1]) if re.search(r'saldo inicial.*saldo final', clean(l))), '')
    summary = numbers(totals, value)
    if where is None or not period or len(summary) < 2 or bool(re.search(r',\d\d\b', totals)) != dollars:
        return None
    number = re.search(r'(?<!\d)\d-\d{3}-\d\d-\d{5}-\d(?!\d)', ' '.join(lines[where:where + 3]))
    # The fees are in the detail, and once more in a summary below it.
    below = next((i for i, l in enumerate(lines) if 'resumen de comisiones' in clean(l)), len(lines))
    moved = [] if any('cartola sin movimientos' in clean(l) for l in lines) else table(lines[:below], period[1], value)
    if not number or moved is None:
        return None
    rows = []
    for day, amount, text in moved:
        # The branch and, mostly, an operation number come first. Another number may come last.
        text = re.sub(r'\s{3,}\d+$', '', text)
        operation = re.match(r'(?:\S+(?: \S+)?\s{2,})?\d{8,}\s', text)
        text = text[operation.end():] if operation else re.split(r'\s{3,}', text, maxsplit=1)[-1]
        rows.append((day, amount, ' '.join(text.split()), kind_of(text, amount), amount))
    return account('checking', re.sub(r'\D', '', number[0])[-4:], *period, summary[0][2], summary[-1][2], rows, currency='USD' if dollars else 'CLP',
                   holder=_holder(lines[where]) or _holder(lines[where + 1]))


def _kind(text, amount):
    s = clean(text)
    if amount > 0:
        return 'card_payment' if re.search(r'\bpago|cancelado|\babono', s) else 'refund'
    return 'fee' if re.search(r'mantencion|comision|impuesto|seguro|\bprima\b|\bavance', s) else 'interest' if re.search(r'\binteres', s) else 'purchase'


def _charges(lines, end):
    rows, inside = [], False
    for line in lines:
        low = clean(line)
        if re.search(r'periodo actual|total operaciones', low):
            inside = True
        if re.search(r'informacion de pago|comprobante de pago', low):
            inside = False
        # The place, the date, the shop and the amounts, each with its $. On some pages nothing separates the date from the shop.
        m = re.match(r'^(.{0,45}?)(?<!\d)(\d\d)/(\d\d)/(\d{4})\s*([^\s$][^$]*)(\$.*)$', line)
        if not inside or not m or re.search(r'periodo|desde|hasta', clean(m[1])):
            continue
        day, name = to_day(m[4], m[3], m[2]), ' '.join(re.split(r'\s{3,}', m[5].strip())[0].split())
        # With instalments the last amount is what this month charges, and the first the whole purchase.
        values = money(re.sub(r'\b\d\d/\d\d\b', ' ', m[6]))
        if day is not None and values:
            rows.append((min(day, end), -values[-1], name, _kind(name, -values[-1]), values[0]))
    return rows


def card(lines, day=None):
    if not any(re.search(r'estado de cuenta\b.*tarjeta de credito', clean(l)) for l in lines[:40]):
        return None
    numbered = next((m for l in lines if (p := re.search(r'n\S? (?:de )?tarjeta de credito', clean(l))) and (m := re.search(r'(?:[Xx*\d]{4}\s+){3}(\d{4})(?!\d)\s*(.*)', l[p.end():]))), None)
    limits = _first(lines, r'^\s*cupo total\b(?! avance)', lambda s: v if len(v := money(s)) >= 3 else None)
    period = _first(lines, r'periodo facturado', lambda s: d if len(d := find_days(s)) >= 2 else None)
    billed = _first(lines, r'monto total facturado(?: \(?o? ?a pagar\)?)?', lambda s: re.match(r'[^\d$-]*(?:\$\s*)?(' + MONEY + r')(?!\d)', s))
    if not numbered or not limits or not period or not billed:
        return None
    before = _first(lines, r'monto facturado .{0,8}a pagar.{0,3} ?.?periodo anterior.?', money)
    due = _first(lines, r'pagar hasta', find_days)
    # What the statement itself adds up: what was carried over, and the total of each numbered section of charges.
    carried = _first(lines, r'saldo \w+ final periodo anterior', money)
    sections = [_first(lines, rf'^\s*{n}\s*\.\s*{name}', money) for n, name in ((1, 'total operaciones'), (2, 'productos o servicios'), (3, 'cargos, comisiones'))]
    product = numbered[2].strip()
    holder = _first(lines, r'nombre del titular', lambda s: s.strip())
    return account('card', numbered[1], *period[:2], before[0] if before else None, pesos(billed[1]), _charges(lines, period[1]),
                   product=product.title().replace('Worldmember', 'WorldMember') if product.isupper() else product, due=due[0] if due else None, limit=limits[0], used=limits[1],
                   carried=carried[0] if carried else None, charged=sum(s[-1] for s in sections if s) if sections[0] else None, holder=holder or '')
