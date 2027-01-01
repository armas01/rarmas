"""Helpers for templates: finding figures, columns and what kind of movement a line is."""
import re
from .text import clean, near_day, pesos, to_day

NUMBER = re.compile(r'\$?\s*-?\s*\$?\s*(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d\d)?')
ROW = re.compile(r'^\s{0,12}(\d\d)[/-](\d\d)(?:[/-](\d{4}|\d\d))?(?!\d)\s*')
MONEY = r'-?\d{1,3}(?:\.\d{3})+|-?\d+'


def phrases(line):
    """Pieces of a line separated by two or more spaces: (start, end, text)."""
    return [(m.start(), m.end(), m.group()) for m in re.finditer(r'\S+(?: \S+)*', line)]


def numbers(line, value=pesos):
    return [(a, b, value(t)) for a, b, t in phrases(line) if NUMBER.fullmatch(t) and value(t) is not None]


def money(text):
    """Every amount in a piece of text, without the percentages."""
    text = re.sub(r'\$\s*-\s*', '$-', re.sub(r'\d+,\d+\s?%', '', text))
    return [pesos(x) for x in re.findall(MONEY, text)]


CHARGED = r'comision|mantencion|impuesto|seguro|\bprima\b|\binteres'
CARD = r'(?:tarjeta|\btc\b|\bvisa\b|mastercard|\bcmr\b)'
DEBT = re.compile(rf'(?:pago|abono|cargo).{{0,30}}{CARD}|{CARD}.{{0,12}}pago|\ba (?:la )?tarjeta|(?:pago|abono|amortiza|traspaso|transf).{{0,24}}linea (?:de )?cred')


def pays_debt(s):
    """Money that goes to a card or a credit line, or comes from the line. What it bought is in the card's own statement."""
    return bool(DEBT.search(s)) and not re.search(CHARGED + r'|debito|\bcon tarjeta', s)


def kind_of(text, amount):
    s = clean(text)
    if re.search(r'fintual|\bdeposito a plazo|\bdap\b|\bfondos? mutuos?\b|\baporte\b.{0,20}\bfondo|\brescate\b', s):
        return 'invest' if amount < 0 else 'divest'
    if pays_debt(s):
        return 'card_payment'
    if re.search(r'transf|traspaso|\btef\b|\bgiro\b|cajero', s):
        return 'transfer'
    if re.search(r'\binteres', s):
        return 'interest'
    if re.search(r'comision|mantencion|impuesto|seguro|\bprima\b', s):
        return 'fee' if amount < 0 else 'refund'
    if re.search(r'devolucion|reversa|nota de credito', s) and amount > 0:
        return 'refund'
    return 'credit' if amount > 0 else 'purchase'


def card_kind(text, amount):
    """The same for a line of a credit card."""
    s = clean(text)
    if amount > 0:
        return 'card_payment' if re.search(r'\bpago|cancelado|\babono', s) else 'refund'
    return 'fee' if re.search(r'mantencion|comision|impuesto|seguro|\bprima\b|\bavance', s) else 'interest' if re.search(r'\binteres', s) else 'purchase'


def columns(lines):
    """The header line, and where the columns of money out, money in and balance start."""
    for i, line in enumerate(lines):
        cells = phrases(line)
        names = [clean(t) for _, _, t in cells]
        if not names or 'fecha' not in names[0]:
            continue
        ins = next((k for k, n in enumerate(names) if re.search(r'\babonos?\b|deposito', n)), None)
        if ins:
            balance = next((cells[k][0] for k in range(ins + 1, len(cells)) if re.match(r'saldo', names[k])), None)
            return i, {'out': cells[ins - 1][0], 'in': cells[ins][0], **({'balance': balance} if balance else {})}
    return None


def table(lines, end, value=pesos):
    """The movements of an account: [(day, amount, description)]. None without a header to go by."""
    head = columns(lines)
    if not head:
        return None
    at, starts = head
    rows = []
    for line in lines[at + 1:]:
        m = ROW.match(line)
        day = m and (to_day(m[3], m[2], m[1]) if m[3] else near_day(m[1], m[2], end))
        if day is None:
            continue
        found, first = {}, len(line)
        for a, b, amount in numbers(line, value):
            # Figures are not aligned with their heading, but they stay before the next one.
            name = next((k for k in reversed(starts) if (a + b) / 2 >= starts[k]), None)
            if name and a > m.end():
                found[name], first = amount, min(first, a)
        if 'out' in found or 'in' in found:
            rows.append((day, found.get('in', 0) - found.get('out', 0), line[m.end():first].strip()))
    return rows


def shop(text):
    """The shop, without the name of the company that took the payment for it."""
    return re.sub(r'^(?:merpago|mercadopago|mp|sumup|payu|dlo|flow|getnet|transbank|tuu)\s*\*\s*', '', text, flags=re.I).strip() or text


def account(type, ending, start, end, opening, closing, rows, product='', due=None, limit=None, used=None, also=(), currency='CLP', carried=None, charged=None, holder=''):
    """One account of a statement. `rows`: [(day, amount, description, kind, whole purchase)], and True at the end when it is a transfer to oneself."""
    return {'type': type, 'product': product, 'ending': ending, 'other_endings': list(also), 'currency': currency, 'start': start, 'end': end, 'due': due, 'opening': opening, 'closing': closing,
            'limit': limit, 'used': used, 'put_in': None, 'taken_out': None, 'holder': holder, 'carried': carried, 'charged': charged, 'dollar_rate': None,
            'movements': [{'date': day, 'name': shop(text), 'amount': amount, 'whole': abs(whole), 'kind': kind, 'category': '', 'own': any(own)} for day, amount, text, kind, whole, *own in rows]}
