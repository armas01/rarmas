"""One update, from the first email to the finished book. The page brings messages and files and shows each answer."""
import json
import re
from .alerts import MARKETING, read_alert
from .banks import DOMAINS, LEFT_OUT, WORDS
from .ledger import build
from .mail import parse_message
from .model import Message, pack, unpack_movement, unpack_statement
from .passwords import password, rule
from .payslip import read_payslip
from .pdf import Locked, Unreadable, read_lines
from .statements import read_statement
from .text import clean, to_date

MADE = 2  # raise it when the book is worked out differently from the same facts. The page then works it out again, without reading email
VERSION = 3  # raise it when reading improves: the next update then starts over
FIRST_DAYS, OVERLAP = 396, 7  # thirteen months, so that a month can be compared with the same one a year ago
SUBJECTS = 'cartola cartolas cuenta tarjeta tarjetas transferencia pago compra comprobante cupo aviso aporte rescate informacion información facturacion facturación'.split()
STATEMENT = r'cartola|estado de cuenta|cuenta corriente persona|tarjetas? (?:de )?credito nacional|informacion cmr|certificado de (?:inversion|transacciones)'
# Your bank already tells about the money these mention.
NOTICES = r'recibimos tu deposito|inverti(?:mos|remos) tu plata|generaron intereses'


class Run:
    def __init__(self, previous, today, rut):
        book = json.loads(previous) or {}
        facts = book.get('facts', {})
        self.today, self.rut, self.last, self.links = today, rut, book.get('read'), book.get('links', {})
        self.version = book.get('version', VERSION)
        self.knew_rut = bool(book.get('knew_rut', True))
        if rut and not self.knew_rut:
            self.last = None  # what was read without it may have missed your own transfers
        self.movements = {m['key']: unpack_movement(m) for m in facts.get('movements', []) if m['bank'] not in LEFT_OUT}
        self.statements = {s['ref']: unpack_statement(s) for s in facts.get('statements', []) if s['bank'] not in LEFT_OUT}
        self.pending = {k: about for k, about in facts.get('pending', {}).items() if about['bank'] not in LEFT_OUT}
        self.payslips = facts.get('payslips', {})
        self.searched = False
        self.files, self.alerts, self.read_with = {}, {}, rut

    def query(self):
        self.searched = True
        if self.version != VERSION:  # everything is read again, better. Until then, what an older version read stands.
            self.last, self.version = None, VERSION
            self.movements, self.statements, self.pending, self.payslips = {}, {}, {}, {}
        since = to_date(min(self.last, self.today) - OVERLAP if self.last else self.today - FIRST_DAYS)
        senders = ' '.join(f'from:{d}' for d, bank in DOMAINS.items() if bank not in LEFT_OUT or bank == 'mercado')
        return (f'after:{since:%Y/%m/%d} -in:spam -in:trash {{{senders}}} {{{" ".join("subject:" + s for s in SUBJECTS)} from:fintual.cl from:fintual.com}} '
                '-from:comunicaciones.santander.cl -from:comercial.bancochile.cl -from:r.mercadopago.cl')

    def read(self, m):
        try:
            return [x for x in read_alert(m, self.rut) if x.bank not in LEFT_OUT]
        except (ValueError, IndexError, TypeError, AttributeError):
            return []  # one odd email must not stop the others

    def message(self, raw):
        m = parse_message(json.loads(raw))
        if m is None or not m.bank or m.domain.startswith(MARKETING):
            return json.dumps({'is': 'other', 'files': []})
        if not m.genuine:
            return json.dumps({'is': 'forged', 'bank': m.bank, 'files': []})
        made = self.read(m)
        if made:
            self.alerts[m.id] = m
        for x in made:
            self.movements[x.key] = x
        which = rule(m.text)
        if m.files and m.bank not in LEFT_OUT and re.search(STATEMENT, clean(m.subject)):
            for f in m.files:
                self.files[f'{m.id}:{f.index}'] = {'bank': m.bank, 'domain': m.domain, 'subject': m.subject, 'day': m.day, 'rule': which}
            return json.dumps({'is': 'statement', 'bank': m.bank, 'day': m.day, 'files': [{'index': f.index, 'attachment': f.attachment, 'size': f.size} for f in m.files]})
        # Few of Fintual's emails have been seen, so one of another kind is pointed out.
        unseen = m.bank == 'fintual' and not re.search(NOTICES, clean(m.subject))
        return json.dumps({'is': 'alert' if made else 'new' if unseen else 'other', 'bank': m.bank, 'files': []})

    def know(self, ref, bank, day, by_hand=False):
        """A PDF saved in an earlier update, or added by hand. If it is locked, it is with one of the passwords banks make from the RUT."""
        if by_hand and (ref in self.statements or any(ref in p['refs'] for p in self.payslips.values())):
            self.files.pop(ref, None)
            return
        if by_hand and bank not in LEFT_OUT:
            self.files[ref] = {'bank': bank, 'domain': '', 'subject': '', 'day': day, 'rule': 'any', 'by_hand': True}
        elif ref not in self.files and ref not in self.pending and bank not in LEFT_OUT:
            self.files[ref] = {'bank': bank, 'domain': '', 'subject': '', 'day': day, 'rule': 'any'}

    def lines(self, data, about, typed):
        if typed or about['rule'] != 'any':
            return read_lines(data, typed or (password(about['rule'], self.rut) if self.rut else ''))
        for which in ('body', 'full', 'last4'):
            try:
                return read_lines(data, password(which, self.rut) if self.rut else '')
            except Locked:
                pass
        raise Locked('none of them')

    def file(self, id, index, data, typed=None):
        ref = f'{id}:{index}'
        about = self.files.get(ref) or self.pending.get(ref)
        if not about:
            return json.dumps({'state': 'skipped'})
        data = bytes(data.to_py()) if hasattr(data, 'to_py') else bytes(data)
        needs_rut = not typed and about['rule'] and not self.rut
        try:
            lines = self.lines(data, about, typed)
        except Locked:
            if ref in self.statements:  # opened before with a password typed in
                return json.dumps({'state': 'opened', 'bank': about['bank']})
            self.pending[ref] = about
            return json.dumps({'state': 'rut' if needs_rut else 'locked', 'bank': about['bank']})
        except Unreadable:
            self.pending.pop(ref, None)
            return json.dumps({'state': 'unreadable', 'bank': about['bank']})
        self.pending.pop(ref, None)
        opened = {'state': 'opened', 'with': 'password' if typed else 'rut' if b'/Encrypt' in data else 'nothing'}
        if about.get('by_hand') and (slip := read_payslip(lines)):
            known = self.payslips.setdefault(f"{slip['month']}:{slip['net']}", {**slip, 'refs': []})
            known['refs'] = sorted({*known['refs'], ref})
            return json.dumps({**opened, 'bank': '', 'type': 'payslip', 'month': slip['month']})
        if about.get('by_hand') and not about['bank']:
            text = clean(' '.join(lines))
            said = sorted((m.start(), bank) for bank, words in WORDS.items() if (m := re.search(words, text)))
            about['bank'] = said[0][1] if said else ''
            if not said:
                return json.dumps({'state': 'bank', 'bank': ''})
        s = read_statement(lines, Message(id, about['bank'], about['domain'], about['subject'], about['day'], '', True))
        if not s:
            return json.dumps({'state': 'unknown', 'bank': about['bank']})
        s.ref = ref
        self.statements[ref] = s
        return json.dumps({**opened, 'bank': s.bank, 'type': s.type, 'last4': s.last4, 'day': s.end, 'rows': len(s.rows)})

    def finish(self, links='{}'):
        self.links = {**self.links, **json.loads(links)}
        if self.rut != self.read_with:  # the RUT tells which transfers are between your own accounts
            for m in self.alerts.values():
                self.movements.update({x.key: x for x in self.read(m)})
            self.read_with = self.rut
        movements, statements = [self.movements[k] for k in sorted(self.movements)], [self.statements[k] for k in sorted(self.statements)]
        book = build(movements, statements, self.links)
        return json.dumps({'version': self.version, 'made': MADE, 'read': self.today if self.searched else self.last, 'links': self.links, 'knew_rut': (bool(self.rut) and (self.knew_rut or self.last is None)) if self.searched else self.knew_rut, **book, 'waiting': sorted(self.pending),
                           'facts': {'movements': [pack(m) for m in movements], 'statements': [pack(s) for s in statements], 'pending': self.pending, 'payslips': self.payslips}},
                          ensure_ascii=False, sort_keys=True)
