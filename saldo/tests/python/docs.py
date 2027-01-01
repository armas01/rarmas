"""answers.json, which is easy to write by hand, in the form templates give it."""
import re
from saldo.text import iso_day

WITHOUT_CENTS = {'CLP'}


def as_template(answer):
    accounts = []
    for a in answer['accounts']:
        currency = a['currency'] or 'CLP'
        units = 1 if currency in WITHOUT_CENTS else 100
        value = lambda k, by=units: round(float(a[k]) * by) if a[k] else None
        made = {**a, 'start': iso_day(a['start']), 'end': iso_day(a['end']), 'due': iso_day(a['due']), 'currency': currency, 'dollar_rate': value('dollar_rate', 10),
                **{k: value(k) for k in ('opening', 'closing', 'limit', 'used')}, 'put_in': value('put_in'), 'taken_out': abs(value('taken_out') or 0) if a['put_in'] else None,
                'movements': [{'date': min(iso_day(m['date']), iso_day(a['end'])), 'name': re.sub(r'\s+', ' ', m['name']), 'amount': round(m['amount'] * units), 'whole': round(abs(m['whole']) * units),
                               'kind': m['kind'], 'category': m['category'], 'currency': currency} for m in a['movements']]}
        home = next((x for x in accounts if x['type'] == 'card' == made['type'] and x['ending'] == made['ending']), None)
        if home:  # purchases in dollars go with their card
            lead, other = (made, home) if home['currency'] == 'USD' else (home, made)
            lead['movements'] += other['movements']
            accounts[accounts.index(home)] = lead
        else:
            accounts.append(made)
    return {'institution': answer['institution'], 'color': answer['color'], 'accounts': accounts}
