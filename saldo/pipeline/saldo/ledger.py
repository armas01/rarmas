"""Everything known, from every run, to one book: accounts, movements, questions and things to review."""
from collections import Counter
from .match import SPENDING, Accounts, join_key, join_notices, join_rows, mark_invested, mark_own, shape

RENEWAL_DAYS = 7
ON_ITS_WAY = 4  # days money sent to Fintual can take to be invested
SAME_VALUE = 1000  # pesos of rounding between one statement's end and the next one's start


def _latest_copies(statements):
    kept = {}
    for s in sorted(statements, key=lambda s: (s.received, s.ref)):
        kept[(s.bank, s.type, s.last4, s.end, s.closing is None)] = s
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
                rows.append({**shape(r, account), 'ref': s.ref})
            elif r.day == before == s.end:
                if shared[(r.amount, r.shop)]:
                    shared[(r.amount, r.shop)] -= 1
                else:
                    rows.append({**shape(r, account), 'ref': s.ref})
        first = s.start if s.start is not None else min((r.day for r in s.rows), default=s.end)
        covered[account] = min(first, before) if before is not None else first
    return rows


def _name(products):
    """The latest name of a card, so that an upgrade shows. One that only says less, such as `Visa`, does not replace a fuller one."""
    if not products:
        return ''
    words = lambda p: set(p.lower().split())
    last = max(products, key=lambda x: (x[0], len(x[1])))[1]
    return max((x for x in products if words(last) <= words(x[1])), key=lambda x: (len(words(x[1])) > len(words(last)), x[0], len(x[1])))[1]


def _figures(key, statement, movements, limits, products):
    """As printed on the last statement. What came later waits for the next one: emails tell only part of it."""
    bank, type, last4 = key.split(':')
    a = {'key': key, 'bank': bank, 'type': type, 'last4': last4, 'product': _name(products), 'balance': None,
         'available': None, 'limit': None, 'used': None, 'billed': None, 'paid': 0, 'due': None, 'basis': 'none', 'as_of': None, 'currency': statement.currency if statement else 'CLP',
         'checked': statement.adds_up if statement else None,
         'put_in': None, 'gain': None, 'since': None}
    since = statement.end if statement else None
    newer = [m for m in limits if since is None or m.day > since]
    if newer:
        a['limit'] = max(newer, key=lambda m: (m.day, m.key)).amount
    if not statement:
        return a
    a['basis'], a['as_of'] = 'statement', since
    if type in ('card', 'line'):
        a['limit'] = a['limit'] if a['limit'] is not None else statement.limit
        a['used'] = statement.used
        a['available'] = a['limit'] - a['used']
        a['due'], a['billed'] = statement.due, statement.billed
        a['paid'] = sum(m['amount'] for m in movements if m['kind'] == 'payment' and m['day'] > since and m['currency'] == a['currency'])
    else:
        a['balance'] = statement.closing
    return a


def _worth(a, balance, put_in, gain, since, basis, as_of):
    a.update(balance=balance, put_in=put_in, gain=gain, since=since, basis=basis, as_of=as_of)


def _bice_funds(a, statements):
    """Value from the latest statement. Money put in counts from the first statement of an unbroken run."""
    if not statements:
        return
    run = [statements[0]]  # newest first
    for s in statements[1:]:
        if abs(s.closing - run[-1].opening) > SAME_VALUE:
            break
        run.append(s)
    last, first = run[0], run[-1]
    put_in = first.opening + sum(s.added for s in run)
    _worth(a, last.closing, put_in, last.closing - put_in, first.start, 'statement', last.end)
    a['checked'] = last.adds_up


def _typed(text):
    out = []
    for part in (text or '').split(';'):
        day, _, value = part.partition('=')
        if day.isdigit() and value.isdigit():
            out.append((int(day), int(value)))
    return sorted(out)


def _fintual(a, movements, typed, papers):
    """What it is worth, from its certificate or from you, whichever is newer. What went in, from its list of movements or else from your bank."""
    values, lists = [(s.end, s.closing) for s in papers if s.closing is not None], [s for s in papers if s.closing is None]
    sent = [(m['day'], -m['amount'], m['source'] == 'statement') for m in movements]
    known = sorted({**dict(values), **dict(typed)}.items())
    told = lists[0] if lists else None  # the newest
    flows = [(r.day, r.amount) for r in told.rows] + [(d, v) for d, v, _ in sent if d > told.end] if told else [(d, v) for d, v, _ in sent]
    way = 0
    if told:  # on your bank's statement, and not yet in the list
        since = told.end - ON_ITS_WAY
        way = max(0, sum(v for d, v, sure in sent if sure and since < d <= told.end) - sum(r.amount for r in told.rows if r.day > since))
    put_in = sum(v for _, v in flows) + way
    if not known:
        return _worth(a, None, put_in, None, min(d for d, _ in flows), 'none', None)
    day, value = known[-1]
    # Only what a bank statement shows leaving: until then that money still counts in the bank's balance.
    later = [(d, v) for d, v, sure in sent if sure and d > day]
    if told and told.end == day and way:
        later.append((day, way))
    if told and told.end >= day:
        first_day = told.start
        gain = value - sum(v for d, v in flows if d <= day)
    else:
        first_day, first = known[0]
        gain = value - first - sum(v for d, v in flows if first_day < d <= day) if len(known) > 1 else None
    _worth(a, value + sum(v for _, v in later), put_in, gain, first_day, 'estimated' if later else 'typed' if day in dict(typed) else 'emailed', max([day, *(d for d, _ in later)]))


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
    papers = [s for s in statements if s.bank == 'fintual' and s.adds_up]
    statements = [s for s in statements if s.bank != 'fintual']

    for s in statements:
        key = accounts.of_statement(s)
        keys.add(key)
        seen.setdefault(key, []).append(s.end)
        if s.product:
            products.setdefault(key, set()).add((s.end, s.product))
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
                products.setdefault(key, set()).add((m.day, m.product))
        if m.kind == 'limit':
            limits.setdefault(key, []).append(m)
        else:
            mails.append(shape(m, key))

    mails, joined = join_notices(mails)
    items, matched = join_rows(mails, _rows(statements, accounts.of_statement))
    items.sort(key=lambda m: (m['day'], m['account'], m['key']))
    closed = {}
    for s in statements:
        if s.type == 'checking' and s.currency == 'CLP':
            key = accounts.of_statement(s)
            closed[key] = max(s.end, closed.get(key, s.end))
    items += mark_invested(items, closed)
    items.sort(key=lambda m: (m['day'], m['account'], m['key']))
    review += mark_own(items)
    for m in items:
        m['spending'] = m['kind'] in SPENDING and not m['own']
        del m['via']

    newest = {}
    for s in statements:
        newest.setdefault(accounts.of_statement(s), s)
    book = [_figures(k, newest.get(k), [m for m in items if m['account'] == k], limits.get(k, []), sorted(products.get(k, ()))) for k in sorted(keys)]
    for a in book:
        if a['type'] == 'investment':
            mine = [s for s in statements if s.type == 'investment' and accounts.of_statement(s) == a['key']]
            _bice_funds(a, mine)
    sent, typed = [m for m in items if m['other'] == 'fintual' and m['currency'] == 'CLP'], _typed(links.get('value:fintual'))
    if sent or typed or papers:
        a = _figures('fintual:investment:', None, [], [], [(0, 'Fintual')])
        _fintual(a, sent, typed, papers)
        book.append(a)
    review += [{'why': 'sum', 'key': '', 'account': k} for k, s in sorted(newest.items()) if s.adds_up is False]
    moved = {join_key(*old): accounts.follow(join_key(*new)) for old, new in accounts.renamed.items()}
    moved.update({old: accounts.follow(old) for old, new in links.items() if new != 'different' and not old.startswith(('move:', 'value:'))})
    return {'moved': moved, 'accounts': book, 'movements': items, 'questions': _questions(book, seen, links), 'review': review, 'joined': joined + matched}
