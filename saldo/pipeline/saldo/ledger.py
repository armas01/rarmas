"""Everything known, from every run, to one book: accounts, movements, questions and things to review."""
from collections import Counter
from .match import RECEIPT_DAYS, SPENDING, Accounts, join_key, join_notices, join_rows, mark_own, shape

RENEWAL_DAYS = 7


def _latest_copies(statements):
    kept = {}
    for s in sorted(statements, key=lambda s: (s.received, s.ref)):
        kept[(s.bank, s.type, s.last4, s.end)] = s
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
            if before is None or r.day < before:
                rows.append(shape(r, account))
            elif r.day == before == s.end:
                if shared[(r.amount, r.shop)]:
                    shared[(r.amount, r.shop)] -= 1
                else:
                    rows.append(shape(r, account))
        first = s.start if s.start is not None else min((r.day for r in s.rows), default=s.end)
        covered[account] = min(first, before) if before is not None else first
    return rows


def _figures(key, statement, movements, limits, products):
    bank, type, last4 = key.split(':')
    a = {'key': key, 'bank': bank, 'type': type, 'last4': last4, 'product': max(products, key=len, default=''), 'balance': None,
         'available': None, 'limit': None, 'used': None, 'billed': None, 'due': None, 'basis': 'none', 'as_of': None, 'currency': statement.currency if statement else 'CLP',
         'checked': statement.adds_up if statement else None}
    since = statement.end if statement else None
    newer = [m for m in limits if since is None or m.day > since]
    if newer:
        a['limit'] = max(newer, key=lambda m: (m.day, m.key)).amount
    if not statement:
        return a
    # A purchase from the last days that the statement does not list has not been posted yet.
    later = [m for m in movements if m['currency'] == a['currency'] and (
        m['day'] > since or (m['source'] == 'mail' and m['kind'] == 'purchase' and m['day'] > since - RECEIPT_DAYS))]
    change = sum(m['amount'] for m in later)
    a['basis'] = 'estimated' if later else 'statement'
    a['as_of'] = max([since, *(m['day'] for m in later)])
    if type in ('card', 'line'):
        a['limit'] = a['limit'] if a['limit'] is not None else statement.limit
        a['used'] = statement.used - change
        a['available'] = a['limit'] - a['used']
        a['due'] = statement.due
        if statement.billed is not None:
            a['billed'] = max(0, statement.billed - sum(m['amount'] for m in later if m['kind'] == 'payment'))
    else:
        a['balance'] = statement.closing + change
    return a


def _questions(accounts, seen, links):
    """A card that stops as another of the same bank starts was probably renewed."""
    cards = [a for a in accounts if a['type'] == 'card' and a['key'] in seen]
    out, taken = [], set()
    for new in sorted(cards, key=lambda a: (min(seen[a['key']]), a['key'])):
        def fits(old):
            words = [set(x['product'].lower().split()) for x in (old, new)]
            return (old['bank'] == new['bank'] and old['key'] != new['key'] and old['key'] not in taken and old['key'] not in links
                    and (not all(words) or bool(words[0] & words[1]))
                    and min(seen[old['key']]) < min(seen[new['key']]) and max(seen[old['key']]) <= min(seen[new['key']]) + RENEWAL_DAYS)
        olds = sorted(filter(fits, cards), key=lambda a: (max(seen[a['key']]), a['key']))
        if olds:
            taken.add(olds[-1]['key'])
            out.append({'old': olds[-1]['key'], 'new': new['key']})
    return out


def build(movements, statements, links=None):
    links = links or {}
    movements = sorted(movements, key=lambda m: (m.day, m.key))
    statements = _latest_copies(statements)
    accounts = Accounts(movements, statements, links)
    review, mails, limits, products, seen, keys = [], [], {}, {}, {}, set()

    for s in statements:
        key = accounts.of_statement(s)
        keys.add(key)
        seen.setdefault(key, []).append(s.end)
        if s.product:
            products.setdefault(key, set()).add(s.product)
    for m in movements:
        key = accounts.of(m)
        if key is None:
            continue
        if isinstance(key, list):
            review.append({'why': 'which', 'key': m.key, 'account': join_key(m.bank, m.type, ''), 'options': key, 'bank': m.bank, 'kind': m.kind,
                           'amount': m.amount, 'currency': m.currency, 'shop': m.shop, 'day': m.day})
            key = ''
        else:
            keys.add(key)
            seen.setdefault(key, []).append(m.day)
            if m.product:
                products.setdefault(key, set()).add(m.product)
        if m.kind == 'limit':
            limits.setdefault(key, []).append(m)
        else:
            mails.append(shape(m, key))

    mails, joined = join_notices(mails)
    items, matched = join_rows(mails, _rows(statements, accounts.of_statement))
    items.sort(key=lambda m: (m['day'], m['account'], m['key']))
    review += mark_own(items)
    for m in items:
        m['spending'] = m['kind'] in SPENDING and not m['own']
        del m['via']

    newest = {}
    for s in statements:
        newest.setdefault(accounts.of_statement(s), s)
    book = [_figures(k, newest.get(k), [m for m in items if m['account'] == k], limits.get(k, []), sorted(products.get(k, ()))) for k in sorted(keys)]
    review += [{'why': 'sum', 'key': '', 'account': k} for k, s in sorted(newest.items()) if s.adds_up is False]
    moved = {join_key(*old): accounts.follow(join_key(*new)) for old, new in accounts.renamed.items()}
    moved.update({old: accounts.follow(old) for old, new in links.items() if new != 'different' and not old.startswith('move:')})
    return {'moved': moved, 'accounts': book, 'movements': items, 'questions': _questions(book, seen, links), 'review': review, 'joined': joined + matched}
