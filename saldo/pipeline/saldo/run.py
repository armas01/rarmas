"""One update, from the first email to the finished book. It looks for statements by what they are, whoever sends them. The page does the talking."""
import json
import re
from .ledger import build
from .mail import parse_message
from .model import pack, unpack_statement
from .passwords import candidates
from .pdf import Locked, Unreadable, unlock
from .reading import missed, payslip, statements
from .text import clean, to_date

MADE = 4  # raise it when the book is worked out differently from the same facts. The page then works it out again, without reading email
VERSION = 4  # raise it when more can be read: the next update then starts over
FIRST_DAYS, OVERLAP = 396, 7  # thirteen months, so that a month can be compared with the same one a year ago
# Gmail looks for any of these in the whole email, to leave out the PDFs that have nothing to do with money.
NAMES = ('cartola', 'cartolas', 'extracto', 'cuenta', 'tarjeta', 'tarjetas', 'mastercard', 'visa', 'credito', 'crédito', 'inversion', 'inversión', 'inversiones', 'fondos', 'certificado', 'vencimiento',
         'liquidacion', 'liquidación', 'remuneracion', 'remuneración', 'nómina', 'statement', 'account', 'payslip', 'portfolio', 'fatura', 'extrato')
# Words a statement or a payslip has. A PDF without at least two of them never leaves this device.
MONEY = r'saldo|balance|\bcupo|\babonos?\b|\bcargos?\b|cartola|extracto|estado de cuenta|statement|patrimonio|rescate|aporte|valor cuota|liquido|sueldo|haberes|remuneracion|net pay|deposit|withdraw|payment due|credit limit|fatura|extrato'


class Run:
    def __init__(self, previous, today, secrets, left_out='[]'):
        book = json.loads(previous) or {}
        facts = book.get('facts', {})
        self.today, self.last, self.version = today, book.get('read'), book.get('version', VERSION)
        self.secrets, self.left_out = json.loads(secrets), [clean(x) for x in json.loads(left_out)]
        self.old = book if self.version != VERSION else None
        self.statements = {} if self.old else {s['ref']: unpack_statement(s) for s in facts.get('statements', [])}
        self.payslips = {} if self.old else facts.get('payslips', {})
        self.pending, self.others = facts.get('pending', {}), set() if self.old else set(facts.get('others', []))
        self.searched, self.files, self.plain = False, {}, None

    def query(self):
        self.searched = True
        if self.old:  # everything is read again, better
            self.last, self.old, self.version = None, None, VERSION
        since = to_date(min(self.last, self.today) - OVERLAP if self.last else self.today - FIRST_DAYS)
        return f'after:{since:%Y/%m/%d} -in:spam -in:trash -in:sent has:attachment filename:pdf {{{" ".join(NAMES)}}}'

    def _read(self, ref):
        return ref in self.others or any(s.split('#')[0] == ref for s in self.statements) or any(ref in p['refs'] for p in self.payslips.values())

    def _ignored(self, *words):
        return any(x in clean(' '.join(words)) for x in self.left_out)

    def message(self, raw):
        m = parse_message(json.loads(raw))
        if m is None or not m.files:
            return json.dumps({'is': 'other', 'files': []})
        if not m.genuine:
            return json.dumps({'is': 'forged', 'files': []})
        if self._ignored(m.domain, m.sender):
            return json.dumps({'is': 'other', 'files': []})
        fresh = [f for f in m.files if not self._read(f'{m.id}:{f.index}')]
        for f in fresh:
            self.know(f'{m.id}:{f.index}', m.sender, m.day)
        return json.dumps({'is': 'statement', 'from': m.sender, 'day': m.day, 'files': [{'index': f.index, 'attachment': f.attachment, 'size': f.size} for f in fresh]})

    def know(self, ref, sender, day):
        """A PDF from an email, from Drive, saved before or added by hand."""
        if not self._read(ref):
            self.files[ref] = {'from': sender, 'day': day}

    def file(self, ref, data, typed=None):
        """Takes the lock off. The PDF without it is left in `plain`, for the page to have it read."""
        self.plain = None
        about = self.files.get(ref) or self.pending.get(ref)
        if not about or self._read(ref):
            return json.dumps({'state': 'known'})
        data = bytes(data.to_py()) if hasattr(data, 'to_py') else bytes(data)
        try:
            plain, password, text = unlock(data, [typed] if typed else candidates(self.secrets))
        except Locked:
            self.pending[ref] = about
            return json.dumps({'state': 'locked'})
        except Unreadable:
            self.pending.pop(ref, None)
            return json.dumps({'state': 'unreadable'})
        self.pending.pop(ref, None)
        self.files[ref] = about
        how = 'nothing' if password is None else 'password' if typed else 'yours'
        words = clean(text)
        if len(''.join(words.split())) > 200 and len(set(re.findall(MONEY, words))) < 2:
            self.others.add(ref)
            return json.dumps({'state': 'other', 'how': how})
        self.plain = plain
        return json.dumps({'state': 'opened', 'how': how})

    def told(self, ref, doc):
        """What Claude read in it. `missed` says what does not add up, for a second look."""
        doc, about = json.loads(doc), self.files.get(ref, {'from': '', 'day': self.today})
        self.statements = {k: s for k, s in self.statements.items() if k.split('#')[0] != ref}
        if doc['kind'] == 'payslip' and (slip := payslip(doc)):
            known = self.payslips.setdefault(f"{slip['month']}:{slip['net']}", {**slip, 'refs': []})
            known['refs'] = sorted({*known['refs'], ref})
            return json.dumps({'kind': 'payslip', 'name': doc['institution'], 'month': slip['month'], 'missed': ''})
        made = statements(doc, ref, about['day']) if doc['kind'] == 'statement' else []
        if not made or self._ignored(doc['institution']):
            self.others.add(ref)
            return json.dumps({'kind': 'other', 'name': doc['institution'], 'missed': ''})
        self.statements.update({s.ref: s for s in made})
        return json.dumps({'kind': 'statement', 'name': made[0].name, 'type': made[0].type, 'last4': made[0].last4, 'day': made[0].end, 'rows': sum(len(s.rows) for s in made), 'missed': missed(made)})

    def finish(self):
        made = [self.statements[k] for k in sorted(self.statements)]
        return json.dumps({'version': self.version, 'made': MADE, 'read': self.today if self.searched else self.last, **build(made), 'waiting': sorted(self.pending),
                           'facts': {'statements': [pack(s) for s in made], 'pending': self.pending, 'payslips': self.payslips, 'others': sorted(self.others)}}, ensure_ascii=False, sort_keys=True)
