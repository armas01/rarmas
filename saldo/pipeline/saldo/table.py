"""Account statements: a table with a column for money out, one for money in and, often, the balance."""
import re
from .model import Movement
from .text import clean, find_day, near_day, pesos, tidy, to_day

NUMBER = re.compile(r'\$?\s*-?\s*\$?\s*(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d\d)?')
ROW = re.compile(r'^\s{0,12}(\d\d)[/-](\d\d)(?:[/-](\d{4}|\d\d))?(?!\d)\s*')
REACH = 12


def phrases(line):
    """Pieces of a line separated by two or more spaces: (start, end, text)."""
    return [(m.start(), m.end(), m.group()) for m in re.finditer(r'\S+(?: \S+)*', line)]


def numbers(line, value=pesos):
    return [(a, b, value(t)) for a, b, t in phrases(line) if NUMBER.fullmatch(t) and value(t) is not None]


def place_of(text):
    """Where money was invested, when the description says so."""
    s = clean(text)
    if 'fintual' in s:
        return 'fintual'
    if re.search(r'\bfondos? mutuos?\b|\baporte\b.{0,20}\bfondo|\brescate\b', s):
        return 'bice'
    return ''


def kind_of(text, amount):
    s = clean(text)
    if place_of(text):
        return 'invest' if amount < 0 else 'divest'
    if re.search(r'pago.{0,12}(?:tarjeta|\btc\b)|(?:tarjeta|\btc\b).{0,12}pago', s):
        return 'payment'
    if re.search(r'transf|traspaso|\btef\b|\bgiro\b|cajero', s):
        return 'transfer'
    if re.search(r'\binteres|^ganancia\b', s):
        return 'interest'
    if re.search(r'comision|mantencion|impuesto|seguro|\bprima\b', s):
        return 'fee' if amount < 0 else 'refund'
    if re.search(r'devolucion|reversa|nota de credito', s) and amount > 0:
        return 'refund'
    return 'credit' if amount > 0 else 'purchase'


def columns(lines):
    """Where each column ends: money out, money in and balance. Uses the words every bank prints."""
    for i, line in enumerate(lines):
        cells = phrases(line)
        names = [clean(t) for _, _, t in cells]
        if not names or 'fecha' not in names[0]:
            continue
        ins = next((k for k, n in enumerate(names) if re.search(r'\babonos?\b|deposito', n)), None)
        if ins:
            balance = next((cells[k][1] for k in range(ins + 1, len(cells)) if re.match(r'saldo', names[k])), None)
            return i, cells[ins - 1][1], cells[ins][1], balance
        # The last two columns, whichever is which: the totals will tell.
        if len(cells) >= 5:
            return i, cells[-1][1], cells[-2][1], None
    return None


def read_table(lines, end, make, head=None, value=pesos, wrapped=False):
    """Rows, opening and closing balances as printed. `make(day, amount, text)` builds a movement."""
    head = head or columns(lines)
    if not head:
        return None
    at, out, into, balance = head
    ends = {'out': out, 'in': into, **({'balance': balance} if balance else {})}
    rows, opening, closing = [], None, None
    for i, line in enumerate(lines[at + 1:], at + 1):
        m = ROW.match(line)
        if not m:
            continue
        day = to_day(m[3], m[2], m[1]) if m[3] else near_day(m[1], m[2], end)
        if day is None:
            continue
        found = {}
        for a, b, amount in numbers(line, value):
            name = min(ends, key=lambda k: abs(ends[k] - b))
            if a > m.end() and abs(ends[name] - b) <= REACH:
                found[name] = amount
        first = min((a for a, b, v in numbers(line, value) if a > m.end() and any(abs(e - b) <= REACH for e in ends.values())), default=len(line))
        text = line[m.end():first].strip()
        label = clean(text)
        if re.match(r'saldo inicial', label):
            opening = found.get('balance', next(iter(found.values()), None))
        elif re.match(r'saldo final', label):
            closing = found.get('balance', next(iter(found.values()), None))
        elif 'out' in found or 'in' in found:
            if wrapped:  # the description continues on the lines below
                for below in lines[i + 1:i + 6]:
                    if ROW.match(below) or below.startswith('==='):
                        break
                    text += ' ' + below.strip()
            rows.append(make(day, found.get('in', 0) - found.get('out', 0), text))
    return rows, opening, closing


def total(rows):
    return sum(r.amount for r in rows)


def name_in(text):
    """Who is on the other side, in the long sentences BICE writes."""
    m = re.search(r'\bdesde banco \S+ a (.+?) rut\b|\btransferencia de (.+?) rut\b.*\bdesde\b(?!.* a )', clean(text))
    return text[m.start(m.lastindex):m.end(m.lastindex)] if m else text


def maker(bank, type, last4, currency='CLP'):
    def make(day, amount, text):
        # Santander prints the branch and a document number first, then everything else is the description.
        document = re.match(r'(?:\S+(?: \S+)?\s{2,})?\d{8,}\s', text)
        text = text[document.end():] if document else re.split(r'\s{3,}', text)[0]
        return Movement(key='', bank=bank, type=type, last4=last4, day=day, kind=kind_of(text, amount), amount=amount,
                        other=place_of(text), shop=tidy(name_in(text)), source='statement', total=abs(amount), currency=currency)
    return make


def after(lines, label, stop=None):
    """The first date printed after a label."""
    for line in lines:
        m = re.search(label, clean(line))
        if m and (day := find_day(line[m.end():])) is not None:
            return day
    return None
