"""The book: accounts and movements, from statements and nothing else."""
from collections import Counter
from dataclasses import replace
import re
from .reading import OWED, VALUED
from .templates import BANKS
from .text import clean

OWN_DAYS = 3  # between the two sides of one transfer
SPENDING = ('purchase', 'fee', 'interest')
SAME_VALUE = 1000  # pesos of rounding between one statement's end and the next one's start
ON_ITS_WAY = 4  # days money sent to a fund can take to be invested


def one_name(names):
    """`Aurora` and `Aurora Chile` are one institution: the shorter name begins the longer one."""
    out = {}
    for name in sorted(names, key=lambda n: (len(n), n)):
        out[name] = next((out[k] for k in out if name.startswith(k + '-')), name)
    return out


def _latest_copies(statements):
    kept = {}
    for s in sorted(statements, key=lambda s: (s.received, s.ref)):
        kept[(s.bank, s.type, s.last4, s.end, s.currency, s.closing is None and s.type == 'investment', s.opening is not None and s.type == 'pension')] = s
    return sorted(kept.values(), key=lambda s: (-s.end, s.bank, s.type, s.last4))


def _rows(statements, place):
    """Each day is told by the newest statement that covers it."""
    rows, covered = [], {}
    for s in statements:  # newest first
        account = place(s)
        before = covered.get(account)
        # One statement may start on the day the last one closed: that day's movements are in one, the other or both.
        shared = Counter((r['amount'], r['shop']) for r in rows if r['account'] == account and r['day'] == before)
        for r in s.rows:
            instalment = r.total and r.total != abs(r.amount)  # printed every month with its first date
            if before is None or r.day < before or instalment or r.kind == 'gap':
                rows.append(_shape(r, account, s))
            elif r.day == before == s.end:
                if shared[(r.amount, r.shop)]:
                    shared[(r.amount, r.shop)] -= 1
                else:
                    rows.append(_shape(r, account, s))
        first = s.start if s.start is not None else min((r.day for r in s.rows), default=s.end)
        covered[account] = min(first, before) if before is not None else first
    return rows


def _shape(r, account, s):
    return {'key': r.key if not (r.total and r.total != abs(r.amount)) else f'{r.key}:{s.end}', 'keys': [r.key], 'account': account, 'bank': s.bank, 'day': r.day, 'kind': r.kind, 'amount': r.amount,
            'currency': r.currency, 'shop': r.shop, 'category': r.category, 'total': r.total or abs(r.amount), 'own': r.own, 'ref': s.ref}


def _mark_own(items):
    """Money that left one of your accounts and reached another."""
    taken = set()
    movable = ('transfer', 'payment', 'credit', 'invest', 'divest')
    for m in items:
        if m['amount'] >= 0 or m['kind'] not in movable:
            continue
        near = sorted(((abs(p['day'] - m['day']), p['kind'] != m['kind'], p['key'], p) for p in items
                      if p['amount'] == -m['amount'] and p['kind'] in movable and p['account'] != m['account']
                      and p['currency'] == m['currency'] and p['key'] not in taken and abs(p['day'] - m['day']) <= OWN_DAYS), key=lambda x: x[:3])
        if near:
            m['own'] = near[0][3]['own'] = True
            taken.add(near[0][2])


# Words of a transfer that are not part of a name.
AROUND = BANKS | set('transf transferencia traspaso abono cargo pago envio recibida enviada por para desde hacia del los cuenta cta cte corriente vista ahorro rut banco internet web app otro otros terceros'.split())


def _is_me(text, holders):
    """Every word of the name is one of yours, and there are at least two. Family shares a surname, not all the words."""
    words = [w for w in re.findall(r'[a-z]{3,}', clean(text)) if w not in AROUND]
    return len(words) > 1 and any(all(any(mine.startswith(w) for mine in name) for w in words) for name in holders)


def _mark_mine(items, statements):
    """Money to or from an account of yours that is not read here."""
    holders = {tuple(re.findall(r'[a-z]{2,}', clean(s.holder))) for s in statements if s.holder}
    for m in items:
        if m['kind'] in ('transfer', 'credit') and _is_me(m['shop'], holders):
            m['own'] = True


def _account(key, mine, products):
    bank, type, last4 = key.split(':')
    s = mine[0]  # the newest
    a = {'key': key, 'bank': bank, 'type': type, 'last4': last4, 'product': products, 'currency': s.currency, 'as_of': s.end, 'basis': 'statement',
         'balance': None, 'available': None, 'limit': None, 'used': None, 'billed': None, 'due': None, 'put_in': None, 'gain': None, 'since': None, 'until': None}
    if type in OWED:
        a.update(limit=s.limit, used=s.used, billed=s.billed, due=s.due, available=s.limit - s.used if s.limit is not None and s.used is not None else None)
    elif type not in VALUED:
        a['balance'] = s.closing
    return a


def _worth(a, mine, sent):
    """What an investment is worth, what went in and, when both ends are known, what it gained. `sent`: what your banks say you sent there."""
    values = [s for s in mine if s.closing is not None]
    lists = [s for s in mine if s.closing is None and s.rows]
    if not values:
        return a.update(basis='none')
    last = values[0]
    a.update(balance=last.closing, as_of=last.end)
    told = lists[0] if lists else None
    if told and told.end >= last.end:
        flows = [(r.day, r.amount) for r in told.rows if r.day <= last.end]
        # On your bank's statement, and not yet in the list.
        since = told.end - ON_ITS_WAY
        way = max(0, sum(v for d, v in sent if since < d <= told.end) - sum(r.amount for r in told.rows if r.day > since))
        put = sum(v for _, v in flows)
        return a.update(balance=last.closing + way, put_in=put + way, gain=last.closing - put, since=told.start if told.start is not None else min(d for d, _ in flows))
    run = [last]
    for s in values[1:]:
        if run[-1].opening is None or abs(s.closing - run[-1].opening) > SAME_VALUE:
            break
        run.append(s)
    run = [s for s in run if s.opening is not None and s.added is not None]
    if run:
        put = run[-1].opening + sum(s.added for s in run)
        a.update(put_in=put, gain=last.closing - put, since=run[-1].start)


def _pension(a, mine):
    """Worth what the newest statement says. What went in and was gained, only as the full ones print it: the monthly ones leave out part of what moves."""
    a.update(balance=mine[0].closing)
    run = []
    for s in (s for s in mine if s.opening is not None):
        if run and abs(s.closing - run[-1].opening) > SAME_VALUE:
            break
        run.append(s)
    if run:
        put = run[-1].opening + sum(s.added for s in run)
        a.update(put_in=put, gain=run[0].closing - put, since=run[-1].start, until=run[0].end)


def build(statements):
    names = one_name({s.bank for s in statements})
    statements = _latest_copies([replace(s, bank=names[s.bank]) for s in statements])
    alias = {(s.bank, x): s.last4 for s in statements for x in s.also}
    # An account printed without its number is the only one of its kind, when there is only one.
    numbered = {}
    for s in statements:
        if s.last4:
            numbered.setdefault((s.bank, s.type, s.currency), set()).add(s.last4)
    moved = {}

    def place(s):
        last4 = alias.get((s.bank, s.last4), s.last4)
        only = numbered.get((s.bank, s.type, s.currency), ())
        if not last4 and len(only) == 1:
            [last4] = only
        key = f'{s.bank}:{s.type}:{last4}'
        moved[f'{s.bank}:{s.type}:{s.last4}'] = key
        return key

    groups, banks = {}, {}
    for s in statements:
        groups.setdefault(place(s), []).append(s)
        banks.setdefault(s.bank, {'name': s.name, 'color': s.color})
        if len(s.name) < len(banks[s.bank]['name']):
            banks[s.bank]['name'] = s.name
    items = _rows([s for s in statements if s.type not in VALUED], place)
    items.sort(key=lambda m: (m['day'], m['account'], m['key']))
    _mark_own(items)
    _mark_mine(items, statements)
    for m in items:
        m['spending'] = m['kind'] in SPENDING and not m['own']
    accounts = []
    for key, mine in sorted(groups.items()):
        product = next((s.product for s in mine if s.product), '')
        a = _account(key, mine, product or (mine[0].name if mine[0].type in VALUED else ''))
        if a['type'] == 'investment':
            first = a['bank'].split('-')[0]
            _worth(a, mine, [(m['day'], -m['amount']) for m in items if m['kind'] in ('invest', 'divest') and first in m['shop'].lower()])
        elif a['type'] == 'pension':
            _pension(a, mine)
        accounts.append(a)
    return {'accounts': accounts, 'movements': items, 'moved': {k: v for k, v in moved.items() if k != v}, 'banks': banks}
