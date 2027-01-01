"""From what a template read to statements, and the arithmetic that proves it."""
import re
from .model import Movement, Statement
from .text import clean, tidy

OWED = ('card', 'line', 'loan')
VALUED = ('investment', 'pension')  # their value changes by itself, so their templates prove them
KINDS = {'card_payment': 'payment'}
COMMON = set('banco bank banca de del la el the sa spa inc ltd ltda corp plc ag'.split())
ROUNDING = 2


def slug(name):
    words = re.findall(r'[a-z0-9]+', clean(name))
    return '-'.join([w for w in words if w not in COMMON] or words)[:40]


def _movement(m, currency):
    return Movement(day=m['date'], kind=KINDS.get(m['kind'], m['kind']), amount=m['amount'], shop=tidy(m['name']), category=m['category'], total=max(abs(m['amount']), m['whole']), currency=m.get('currency', currency), own=m.get('own', False))


def _gap(s, opening, closing, carried=None, charged=None):
    """What is left unexplained, in the sign of a movement. None when the document does not print enough to tell."""
    if s.type in VALUED or closing is None:
        return None
    rows = [r for r in s.rows if r.currency == s.currency]
    moved = sum(r.amount for r in rows)
    if s.type not in OWED:
        return None if opening is None else closing - opening - moved
    # Issuers count the previous bill, its payment, both or neither. Any of them that matches is proof.
    unpaid = sum(r.amount for r in rows if r.kind != 'payment')
    gaps = [-closing - moved, -closing - unpaid] + ([opening - closing - moved, opening - closing - unpaid] if opening is not None else [])
    gaps += [carried - closing - moved, carried - closing - unpaid] if carried is not None else []
    gaps += [-charged - moved, -charged - unpaid] if charged is not None else []
    return 0 if any(abs(g) <= ROUNDING for g in gaps) else gaps[2] if opening is not None else gaps[1]


def statements(doc, ref, received):
    """One for each account."""
    out, bank, name = [], slug(doc['institution']), tidy(doc['institution'])
    for i, a in enumerate(doc['accounts']):
        s = Statement(bank, a['type'], a['ending'], a['end'], a['start'], name=name, color=doc.get('color', ''), product=tidy(a['product']), currency=a['currency'],
                      rows=[_movement(m, a['currency']) for m in a['movements'] if m['amount']], also=a['other_endings'], received=received, holder=a.get('holder', ''), ref=f'{ref}#{i}' if i else ref)
        if s.type in OWED:
            s.limit, s.used, s.billed, s.due = a['limit'], a['used'], a['closing'], a['due']
            s.opening = a['opening']  # what the one before billed
        else:
            s.opening, s.closing = a['opening'], a['closing']
            s.added = a['put_in'] - a['taken_out'] if a['put_in'] is not None else None
        s.fx, s.gap = a['dollar_rate'], a.get('off', 0) if s.type in VALUED else _gap(s, a['opening'], a['closing'], a.get('carried'), a.get('charged'))
        seen = {}
        for r in s.rows:
            same = (r.day, r.amount, clean(r.shop)[:24])
            seen[same] = seen.get(same, 0) + 1
            r.key = f'{s.bank}:{s.type}:{s.last4}:{r.day}:{r.amount}:{same[2]}:{seen[same] - 1}'
        out.append(s)
    return out


def adds_up(made):
    """Figures that do not prove themselves are left out: none is better than a wrong one."""
    return all(s.gap is not None and abs(s.gap) <= ROUNDING for s in made)
