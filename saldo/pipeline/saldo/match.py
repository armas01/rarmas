"""Which account each movement belongs to, and which notices describe the same event. When in doubt, it asks."""
from collections import defaultdict
from .text import clean

RECEIPT_DAYS, TRANSFER_DAYS, OWN_DAYS = 3, 1, 3
SPENDING = ('purchase', 'fee', 'interest')


def join_key(bank, type, last4):
    return f'{bank}:{type or "account"}:{last4}'


class Accounts:
    """The accounts known to be yours, from statements and from emails that say so."""

    def __init__(self, movements, statements, links):
        self.links = links
        self.alias = {(s.bank, x): s.last4 for s in statements for x in s.also}
        known = {(s.bank, s.type, s.last4) for s in statements}
        typed = {(m.bank, m.type, self.alias.get((m.bank, m.last4), m.last4)) for m in movements if m.sure and m.last4 and m.type}
        known |= typed
        for m in movements:  # an account whose notices never say its type
            if m.sure and m.last4 and not m.type and not any(k[0] == m.bank and k[1] != 'card' and k[2] == m.last4 for k in known):
                known.add((m.bank, 'account', m.last4))
        # An account printed without its number is the only one of its kind, when there is only one.
        self.renamed = {}
        for bank, type, last4 in [k for k in known if not k[2]]:
            named = [k for k in known if k[:2] == (bank, type) and k[2]]
            if len(named) == 1:
                self.renamed[(bank, type, '')] = named[0]
                known.discard((bank, type, ''))
        self.known = known

    def follow(self, key):
        seen = set()
        while self.links.get(key, 'different') != 'different' and key not in seen:
            seen.add(key)
            key = self.links[key]
        return key

    def of_statement(self, s):
        return self.follow(join_key(*self.renamed.get((s.bank, s.type, s.last4), (s.bank, s.type, s.last4))))

    def of(self, m):
        """The account's key; a list when several fit; None when it is probably not yours."""
        told = self.links.get(f'move:{m.key}')
        if told:
            return self.follow(told)
        last4 = self.alias.get((m.bank, m.last4), m.last4)
        here = [k for k in self.known if k[0] == m.bank]
        if last4:
            fits = [k for k in here if k[2] == last4 and (k[1] == m.type or (m.type != 'card' and k[1] != 'card'))]
            exact = [k for k in fits if k[1] == m.type] or fits
            if exact:
                return self.follow(join_key(*sorted(exact)[0]))
            return self.follow(join_key(m.bank, m.type, last4)) if m.sure else None
        if not m.sure:
            return None
        fits = sorted({self.follow(join_key(*k)) for k in here if k[1] == m.type})
        return fits[0] if len(fits) == 1 else fits if fits else join_key(m.bank, m.type, '')


def shape(m, account):
    return {'key': m.key, 'keys': [m.key], 'account': account, 'bank': m.bank, 'day': m.day, 'kind': m.kind, 'amount': m.amount, 'currency': m.currency,
            'shop': m.shop, 'source': m.source, 'via': [m.via], 'total': m.total or abs(m.amount), 'own': False, 'other': m.other, 'ref': ''}


def absorb(kept, other):
    kept['keys'] += other['keys']
    kept['via'] += other['via']
    kept['shop'] = kept['shop'] or other['shop']
    if other['other'] and not kept['other']:
        kept['other'], kept['kind'] = other['other'], other['kind']
    if kept['kind'] == 'credit' and other['kind'] in ('transfer', 'payment'):
        kept['kind'] = other['kind']


def same_event(a, b):
    """One event seen from two emails: same direction and purpose, and no two different names."""
    incoming = {a['kind'], b['kind']} <= {'credit', 'transfer', 'payment'} and a['amount'] > 0
    names = [set(clean(x['shop']).split()) for x in (a, b)]
    return (a['kind'] == b['kind'] or incoming) and (not all(names) or bool(names[0] & names[1]))


def join_notices(items):
    """Two different kinds of email about one event. Two emails of the same kind are always two events."""
    out, joined, groups = [], 0, defaultdict(list)
    for m in items:
        group = groups[(m['account'], m['amount'], m['currency'])]
        twin = next((k for k in group if m['account'] and abs(k['day'] - m['day']) <= TRANSFER_DAYS and m['via'][0] not in k['via'] and same_event(k, m)), None)
        if twin:
            absorb(twin, m)
            joined += 1
        else:
            group.append(m)
            out.append(m)
    return out, joined


def pair(mails, rows):
    """As many pairs as possible within the allowed days and, among those, the closest. Both lists come sorted by day."""
    best = [[(0, 0)] * (len(rows) + 1) for _ in range(len(mails) + 1)]
    for i in range(len(mails) - 1, -1, -1):
        for j in range(len(rows) - 1, -1, -1):
            best[i][j] = max(best[i + 1][j], best[i][j + 1])
            gap = abs(mails[i]['day'] - rows[j]['day'])
            if gap <= RECEIPT_DAYS:
                n, near = best[i + 1][j + 1]
                best[i][j] = max(best[i][j], (n + 1, near - gap))
    out, i, j = [], 0, 0
    while i < len(mails) and j < len(rows):
        gap = abs(mails[i]['day'] - rows[j]['day'])
        n, near = best[i + 1][j + 1]
        if gap <= RECEIPT_DAYS and best[i][j] == (n + 1, near - gap):
            out.append((mails[i], rows[j]))
            i, j = i + 1, j + 1
        elif best[i][j] == best[i][j + 1]:
            j += 1
        else:
            i += 1
    return out


def join_rows(mails, rows):
    """A receipt and its line in the statement. The statement wins; the receipt gives the shop its real name."""
    groups = defaultdict(lambda: ([], []))
    for side, items in enumerate((mails, rows)):
        for m in sorted(items, key=lambda m: (m['day'], m['key'])):
            if m['account']:
                groups[(m['account'], m['currency'], m['total'], m['amount'] < 0)][side].append(m)
    used = set()
    for some_mails, some_rows in groups.values():
        for m, r in pair(some_mails, some_rows):
            used.add(m['key'])
            shop = m['shop'] or r['shop']
            absorb(r, m)
            r['shop'] = shop
    return [m for m in mails if m['key'] not in used] + rows, len(used)


def mark_invested(items, closed):
    """The payment for a fund, however the bank words it: same amount as a confirmed deposit, up to three days away.

    `closed` gives, for each checking account, the last day its statements cover. After it, a deposit nobody else
    mentions is taken out of the only account it can have come from, or that money would be counted twice.
    """
    extra, taken = [], set()
    for fund in [m for m in items if m['account'].endswith(':investment:') and m['kind'] == 'invest']:
        bank = fund['account'].split(':')[0]
        paid = sorted(((abs(m['day'] - fund['day']), m['key'], m) for m in items
                       if m['amount'] == -fund['amount'] and m['currency'] == fund['currency'] and not m['account'].endswith(':investment:')
                       and m['account'].startswith(bank + ':') and m['kind'] in ('purchase', 'transfer', 'invest') and m['key'] not in taken
                       and m['other'] != 'fintual' and abs(m['day'] - fund['day']) <= RECEIPT_DAYS), key=lambda x: x[:2])
        if paid:
            paid[0][2].update(kind='invest', other=fund['other'])
            taken.add(paid[0][1])
            continue
        mine = [k for k in closed if k.startswith(bank + ':')]
        if len(mine) == 1 and fund['day'] > closed[mine[0]]:
            key = fund['key'] + ':paid'
            extra.append({**fund, 'key': key, 'keys': [key], 'account': mine[0], 'amount': -fund['amount'], 'shop': 'Deposit in the fund', 'via': list(fund['via'])})
    return extra


def mark_own(items):
    """Money that left one of your accounts and reached another."""
    review, taken = [], set()
    movable = ('transfer', 'payment', 'credit', 'invest', 'divest')
    for m in items:
        if m['amount'] >= 0 or m['kind'] not in movable or not m['account']:
            continue
        near = sorted((abs(p['day'] - m['day']), p['key']) for p in items
                      if p['amount'] == -m['amount'] and p['kind'] in movable and p['account'] not in ('', m['account'])
                      and p['currency'] == m['currency'] and p['key'] not in taken and abs(p['day'] - m['day']) <= OWN_DAYS)
        if not near:
            continue
        best = [k for d, k in near if d == near[0][0]]
        partners = [p for p in items if p['key'] in best]
        if len({p['account'] for p in partners}) > 1:
            review.append({'why': 'partner', 'key': m['key'], 'account': m['account']})
            continue
        m['own'] = partners[0]['own'] = True
        taken.add(partners[0]['key'])
    return review
