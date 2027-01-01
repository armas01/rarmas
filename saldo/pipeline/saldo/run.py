"""One update, from the first email to the finished book. Which senders to open is given; templates.py knows which of their statements can be read."""
import json
import re
from .ledger import build
from .mail import parse_message
from .model import pack, unpack_statement
from .passwords import candidates
from .pdf import Locked, TooLong, Unreadable, unlock
from .payslip import read_payslip
from .reading import adds_up, statements
from .templates import find
from .text import clean, to_day

MADE = 10  # raise it when the book is worked out differently from the same facts. The page then works it out again, without reading email
VERSION = 10  # raise it when more can be read: the next update then starts over
# Words a statement has. Institutions also send contracts, quotes and market reports, which are left out without a word.
TITLE = r'cartola|\(cuatrimestre \w+ - \w+ \d{4}\)|estados? de (?:su |tu )?cuenta|certificado de (?:inversion|transaccion|saldo)|resumen de (?:cuenta|saldos|inversion|movimientos)|liquidacion de (?:sueldo|remuneracion)'
MONEY = r'saldo|balance|\bcupo|\babonos?\b|\bcargos?\b|patrimonio|rescate|aporte|valor cuota|deposit|haberes|liquido'
CONTRACT = r'\bcontrato (?:de|unico|para|marco)\b|condiciones (?:generales|particulares|de uso)|terminos y condiciones|hoja resumen|\bpropuesta\b|yearbook|acciones (?:chilenas|destacadas)|analisis de solvencia|tabla anual'
FIGURE = r'\d{1,3}(?:[.,]\d{3})+|\d+[.,]\d\d\b'
REPLY = re.compile(r'\s*(?:re|rv|fw|fwd|enc)\s*:', re.I)  # a conversation, not a statement being sent


def a_statement(text):
    words = ' '.join(clean(text).split())
    named = re.search(TITLE, words) or len(set(re.findall(MONEY, words))) >= 3
    return bool(named) and not re.search(CONTRACT, words[:500]) and len(re.findall(FIGURE, text)) >= 3


class Run:
    def __init__(self, previous, today, secrets, left_out='[]', institutions='[]'):
        book = json.loads(previous) or {}
        facts = book.get('facts', {})
        self.today, self.last, self.version = today, book.get('read'), book.get('version', VERSION)
        self.secrets, self.left_out = json.loads(secrets), [clean(x) for x in json.loads(left_out)]
        self.institutions = [(i['name'], i['domains']) for i in json.loads(institutions)]
        self.old = book if self.version != VERSION else None
        self.statements = {} if self.old else {s['ref']: unpack_statement(s) for s in facts.get('statements', [])}
        self.payslips = {} if self.old else facts.get('payslips', {})
        self.pending, self.others = facts.get('pending', {}), set() if self.old else set(facts.get('others', []))
        self.misread = {} if self.old else facts.get('misread', {})
        self.searched, self.files, self.pages = False, {}, {}

    def begin(self):
        """An update, and not only working the book out again."""
        self.searched = True
        if self.old:  # everything is read again, better
            self.old, self.version = None, VERSION

    def _read(self, ref):
        return ref in self.others or any(s.split('#')[0] == ref for s in self.statements) or any(ref in p['refs'] for p in self.payslips.values())

    def _ignored(self, *words):
        return any(x in clean(' '.join(words)) for x in self.left_out)

    def _skip(self, message, verdict='other'):
        """Nothing to read in it. It is remembered, so the next update does not download it again."""
        self.others.add(f"{message}:-")
        return json.dumps({'is': verdict, 'files': []})

    def _institution(self, domain):
        return next((name for name, domains in self.institutions if any(domain == d or domain.endswith('.' + d) for d in domains)), None)

    def message(self, raw):
        raw = json.loads(raw)
        m = parse_message(raw)
        if m is None or not m.files:
            return self._skip(raw.get('id', ''))
        sender = self._institution(m.domain)
        if not sender or REPLY.match(m.subject):
            return self._skip(m.id)
        if not m.genuine:
            return self._skip(m.id, 'forged')
        if self._ignored(m.domain, sender):
            return json.dumps({'is': 'other', 'files': []})
        fresh = [f for f in m.files if not self._read(f'{m.id}:{f.index}')]
        for f in fresh:
            self.know(f'{m.id}:{f.index}', sender, m.day)
        return json.dumps({'is': 'statement', 'from': sender, 'day': m.day, 'files': [{'index': f.index, 'attachment': f.attachment, 'size': f.size} for f in fresh]})

    def know(self, ref, sender, day):
        """A PDF from an email, from Drive, saved before or added by hand."""
        if not self._read(ref):
            self.files[ref] = {'from': sender, 'day': day}

    def file(self, ref, data, typed=None):
        """Takes the lock off and keeps the text, until `read`."""
        about = self.files.get(ref) or self.pending.get(ref)
        if not about or self._read(ref):
            return json.dumps({'state': 'known'})
        data = bytes(data.to_py()) if hasattr(data, 'to_py') else bytes(data)
        try:
            password, texts = unlock(data, [typed] if typed else candidates(self.secrets))
        except Locked:
            self.pending[ref] = about
            return json.dumps({'state': 'locked'})
        except (TooLong, Unreadable) as e:
            self.pending.pop(ref, None)
            if isinstance(e, TooLong):
                self.others.add(ref)
            return json.dumps({'state': 'other' if isinstance(e, TooLong) else 'unreadable'})
        self.pending.pop(ref, None)
        self.files[ref], self.pages[ref] = about, '\n=== page\n'.join(texts).replace('\t', ' ')
        return json.dumps({'state': 'opened', 'how': 'nothing' if password is None else 'password' if typed else 'yours'})

    def read(self, ref):
        """What an opened PDF says, when there is a template for it. Nothing is remembered of one without: the next update tries again."""
        text, about = self.pages.pop(ref), self.files[ref]
        slip = read_payslip(text.splitlines())
        if slip is not None:
            return json.dumps(self._payslip(ref, slip))
        doc = find(text.splitlines(), about['from'], about['day'])
        if not doc:
            if a_statement(text):
                return json.dumps({'state': 'unsupported'})
            self.others.add(ref)
            return json.dumps({'state': 'other'})
        if self._ignored(doc['institution']):
            self.others.add(ref)
            return json.dumps({'state': 'other'})
        made = statements(doc, ref, about['day'])
        self.misread.pop(ref, None)
        if not adds_up(made):
            self.misread[ref] = {k: getattr(made[0], k) for k in ('bank', 'type', 'last4', 'start', 'end')}
            return json.dumps({'state': 'mismatch', 'name': made[0].name, 'type': made[0].type, 'day': made[0].end})
        self.statements.update({s.ref: s for s in made})
        return json.dumps({'state': 'read', 'kind': 'statement', 'name': made[0].name, 'type': made[0].type, 'last4': made[0].last4, 'day': made[0].end, 'dollars': 'estado de cuenta internacional' in clean(text)})

    def _payslip(self, ref, slip):
        if not slip:
            return {'state': 'mismatch', 'kind': 'payslip'}
        known = self.payslips.setdefault(f"{slip['month']}:{slip['net']}", {**slip, 'refs': []})
        known['refs'].append(ref)
        year, month = map(int, slip['month'].split('-'))
        return {'state': 'read', 'kind': 'payslip', 'day': to_day(year + month // 12, month % 12 + 1, 1) - 1}

    def finish(self):
        made = [self.statements[k] for k in sorted(self.statements)]
        return json.dumps({'version': self.version, 'made': MADE, 'read': self.today if self.searched else self.last, **build(made), 'waiting': sorted(self.pending),
                           'facts': {'statements': [pack(s) for s in made], 'pending': self.pending, 'misread': self.misread, 'payslips': self.payslips, 'others': sorted(self.others)}}, ensure_ascii=False, sort_keys=True)
