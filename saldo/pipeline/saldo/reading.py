"""From what Claude read in a document to statements, and the arithmetic that proves it. No institution is special here."""
import re
from .model import Movement, Statement
from .text import clean, iso_day, tidy

WITHOUT_CENTS = {'CLP', 'JPY', 'KRW', 'PYG', 'VND', 'ISK'}
OWED = ('card', 'line', 'loan')
TYPES = ('checking', 'sight', 'savings', 'prepaid', 'investment', *OWED)
KINDS = {'card_payment': 'payment'}
COMMON = set('banco bank banca de del la el the sa spa inc ltd ltda corp plc ag'.split())
ROUNDING = 2


def slug(name):
    words = re.findall(r'[a-z0-9]+', clean(name))
    return '-'.join([w for w in words if w not in COMMON] or words)[:40]


def _value(text, units):
    """A figure Claude wrote as text. None when the document does not print it."""
    text = str(text or '').strip().replace('$', '').replace(' ', '')
    if not re.fullmatch(r'-?\d{1,15}(?:\.\d+)?', text):
        return None
    return round(float(text) * units)


def _movement(m, end, currency, units):
    day = iso_day(m['date'])
    amount = round(m['amount'] * units)
    return Movement(day=min(day, end) if day is not None else end, kind=KINDS.get(m['kind'], m['kind']), amount=amount, shop=tidy(m['name'] or m['text']),
                    category=m['category'], total=max(abs(amount), round(abs(m['whole']) * units)), currency=currency)


def _gap(s, opening, closing):
    """What is left unexplained, in the sign of a movement. None when the document does not print enough to tell."""
    if s.type == 'investment' or closing is None:
        return None
    moved = sum(r.amount for r in s.rows)
    if s.type not in OWED:
        return None if opening is None else closing - opening - moved
    # Issuers count the previous bill, its payment, both or neither. Any of them that matches is proof.
    unpaid = sum(r.amount for r in s.rows if r.kind != 'payment')
    gaps = [-closing - moved, -closing - unpaid] + ([opening - closing - moved, opening - closing - unpaid] if opening is not None else [])
    return 0 if any(abs(g) <= ROUNDING for g in gaps) else gaps[2] if opening is not None else gaps[1]


def statements(doc, ref, received):
    """One for each account. A card's purchases in another currency go with the card."""
    out = []
    bank, name = slug(doc['institution']), tidy(doc['institution'])
    color = doc['color'] if re.fullmatch(r'#[0-9a-fA-F]{6}', doc['color'] or '') else ''
    for a in doc['accounts']:
        end, currency = iso_day(a['end']), (a['currency'] or 'CLP').upper()[:3]
        if end is None or a['type'] not in TYPES or not bank:
            continue
        units = 1 if currency in WITHOUT_CENTS else 100
        value = lambda field: _value(a[field], units)
        ending = re.sub(r'\D', '', a['ending'])[-4:]
        s = Statement(bank, a['type'], ending, end, iso_day(a['start']), name=name, color=color, product=tidy(a['product']), currency=currency,
                      rows=[_movement(m, end, currency, units) for m in a['movements'] if m['amount']],
                      also=[e for e in (re.sub(r'\D', '', x)[-4:] for x in a['other_endings']) if e and e != ending], received=received)
        opening, closing = value('opening'), value('closing')
        if s.type in OWED:
            s.limit, s.used, s.billed, s.due = value('limit'), value('used'), closing, iso_day(a['due'])
            s.used = s.used if s.used is not None else closing
        else:
            s.opening, s.closing = opening, closing
            put, taken = value('put_in'), value('taken_out')
            s.added = (put or 0) - abs(taken or 0) if put is not None or taken is not None else None
        rate = _value(a['dollar_rate'], 10)
        s.fx = rate if currency == 'CLP' else None
        s.gap = _gap(s, opening, closing) or 0
        home = next((h for h in out if s.type == 'card' == h.type and h.last4 == s.last4 and h.currency != currency), None)
        if not home:
            out.append(s)
        else:  # the local currency leads, whichever came first
            lead, other = (s, home) if home.currency == 'USD' else (home, s)
            _settle(other)
            lead.rows = lead.rows + other.rows
            out[out.index(home)] = lead
    for i, s in enumerate(out):
        _settle(s)
        s.ref = f'{ref}#{i}' if i else ref
        seen = {}
        for r in s.rows:
            same = (r.day, r.amount, clean(r.shop)[:24])
            seen[same] = seen.get(same, 0) + 1
            r.key = f'{s.bank}:{s.type}:{s.last4}:{r.day}:{r.amount}:{same[2]}:{seen[same] - 1}'
    return out


def _settle(s):
    if abs(s.gap) > ROUNDING and not any(r.kind == 'gap' for r in s.rows):
        s.rows = s.rows + [Movement(day=s.end, kind='gap', amount=s.gap, shop='Not itemised on the statement', category='Fees', total=abs(s.gap), currency=s.currency)]


def missed(made):
    """In words Claude can use to look again. Empty when every account adds up."""
    return '; '.join(f'{s.type} ending {s.last4 or "?"} in {s.currency} is off by {s.gap / (1 if s.currency in WITHOUT_CENTS else 100):g}' for s in made if abs(s.gap) > ROUNDING)


def payslip(doc):
    p = doc['payslip']
    net = _value(p['net'], 1)
    if not re.fullmatch(r'\d{4}-\d\d', p['month'] or '') or not net:
        return None
    return {'month': p['month'], 'net': net, 'espp': _value(p['saved_before_pay'], 1) or 0, 'wellbeing': _value(p['reimbursed_in_pay'], 1) or 0}
