"""Credit card statements. All follow the same official order: limits, period, detail, payment."""
import re
from .model import Movement, Statement
from .table import kind_of
from .text import cents, clean, find_days, pesos, tidy, to_day

MONEY = r'-?\d{1,3}(?:\.\d{3})+|-?\d+'
SLACK = 1000


def _money(text):
    text = re.sub(r'\$\s*-\s*', '$-', re.sub(r'\d+,\d+\s?%', '', text))
    return [pesos(x) for x in re.findall(MONEY, text)]


def _endings(lines):
    for i, line in enumerate(lines):
        low = clean(line)
        if m := re.search(r'\d{6}\*{4,}(\d{4})(?!\d)', line):
            return [m[1]], ''
        if re.search(r'n\S? (?:de )?tarjeta de credito', low):
            masked = re.findall(r'\d{4}[xX*]{4,}(\d{4})(?!\d)', lines[i + 1]) if i + 1 < len(lines) else []
            if masked:
                return masked[::-1], ''  # the physical card is printed last
            rest = line[re.search(r'tarjeta de credito', low).end():]
            if m := re.search(r'(?:[Xx*\d]{4}\s+){3}(\d{4})(?!\d)', rest):
                product = rest[m.end():].strip()
                return [m[1]], product.title().replace('Worldmember', 'WorldMember') if product.isupper() else product
    return [], ''


def _kind(text, amount):
    s = clean(text)
    if amount > 0:
        if re.search(r'\bpago|cancelado|\babono', s):
            return 'payment'
        return 'refund'
    kind = kind_of(text, amount)
    return kind if kind in ('interest', 'fee') else 'fee' if re.search(r'\bmantencion|\bavance', s) else 'purchase'


def _rows(lines, bank, last4, end):
    rows, inside = [], False
    for line in lines:
        low = clean(line)
        if re.search(r'periodo actual|total operaciones', low):
            inside = True
        if re.search(r'informacion de pago|comprobante de pago', low):
            inside = False
        m = re.match(r'^(.{0,45}?)(?<!\d)(\d\d)/(\d\d)/(\d{4}|\d\d)\s+(\S.*)$', line)
        if not inside or not m or re.search(r'periodo|desde|hasta', clean(m[1])):
            continue
        day = to_day(m[4], m[3], m[2])
        rest = re.sub(r'^\d{6,}\s+', '', m[5])
        cells = re.split(r'\s{2,}', rest, maxsplit=1)
        if day is None or len(cells) < 2:
            continue
        values = _money(re.sub(r'\b\d\d/\d\d\b', ' ', cells[1]))
        if not values:
            continue
        month, whole = -values[-1], values[0]
        rows.append(Movement(key='', bank=bank, type='card', last4=last4, day=min(day, end), kind=_kind(cells[0], month), amount=month,
                             shop=tidy(cells[0]), source='statement', total=abs(whole)))
    return rows


DOLLARS = r'-?\s?(?:\d{1,3}(?:\.\d{3})+|\d+),\d\d(?!\d)'


def _abroad(lines, bank, last4, end):
    """The page in dollars: its movements, in cents, and whether they add up to the totals it prints."""
    rows, printed = [], 0
    for line in lines:
        low = clean(line)
        if re.search(r'comprobante de pago|pagar hasta\s+monto facturado', low):
            break  # the payment slip repeats the total
        values = [cents(v.replace(' ', '')) for v in re.findall(DOLLARS, line)]
        if values and re.match(r'\s*(?:\d\.\s*)?(?:total de |comisiones, )', low):
            printed += values[-1]
            continue
        m = re.match(r'^(?:[\dSI/\s]{0,80}\s)?(\d\d)/(\d\d)/(\d{4}|\d\d)\s+(\S.*)$', line)
        cells = re.split(r'\s{2,}', m[4], maxsplit=1) if m else []
        day = to_day(m[3], m[2], m[1]) if m else None
        if day is None or len(cells) < 2 or not values or not re.search(r'[A-Za-z]', re.sub(r'US\$?', '', cells[0])):
            continue
        amount = -values[-1]
        rows.append(Movement(key='', bank=bank, type='card', last4=last4, day=min(day, end), kind=_kind(cells[0], amount), amount=amount,
                             currency='USD', shop=tidy(cells[0]), source='statement', total=abs(amount)))
    return rows, -sum(r.amount for r in rows) == printed


def read_card(lines, m):
    # Purchases abroad are in dollars, on their own pages.
    abroad = next((i for i, line in enumerate(lines) if re.search(r'estado de cuenta internacional', clean(line))), len(lines))
    lines, foreign = lines[:abroad], lines[abroad:]
    endings, product = _endings(lines)
    limit = used = free = start = end = due = billed = previous = None
    for line in lines:
        low = clean(line)
        if limit is None and re.match(r'\s*cupo total\b(?! avance)', low):
            values = _money(line[re.search(r'cupo total', low).end():])
            if len(values) >= 3:
                limit, used, free = values[:3]
        if end is None and (p := re.search(r'periodo facturado', low)):
            days = find_days(line[p.end():])
            if len(days) >= 2:
                start, end = days[:2]
        if due is None and (p := re.search(r'pagar hasta', low)):
            due = next(iter(find_days(line[p.end():])), None)
        if billed is None and (p := re.search(r'monto total facturado(?: \(?o? ?a pagar\)?)?', low)):
            v = re.match(r'[^\d$-]*(?:\$\s*)?(' + MONEY + r')(?!\d)', line[p.end():])
            billed = pesos(v[1]) if v else None
        if previous is None and (p := re.search(r'monto facturado .{0,8}a pagar.{0,3} ?.?periodo anterior.?(?: \(a\))?', low)):
            previous = next(iter(_money(line[p.end():])), None)
    if not endings or limit is None or end is None:
        return None
    named = re.search(r'informacion (.+?) vencimiento', clean(m.subject))
    if named:
        product = m.subject[named.start(1):named.end(1)]
    rows = _rows(lines, m.bank, endings[0], end)
    adds_up = None
    if abs(limit - used - free) > SLACK:
        adds_up = False
    elif billed is not None:
        charged = -sum(r.amount for r in rows)
        without_payments = -sum(r.amount for r in rows if r.kind != 'payment')
        if billed in (charged, without_payments, (previous or 0) + charged):
            adds_up = True
    in_dollars, right = _abroad(foreign, m.bank, endings[0], end) if foreign else ([], None)
    return Statement(bank=m.bank, type='card', last4=endings[0], also=endings[1:], product=product, start=start, end=end, due=due,
                     limit=limit, used=used, billed=billed, rows=rows + in_dollars, adds_up=adds_up, abroad=right)
