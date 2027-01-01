"""What each kind of bank email says about money. One small reader per kind, chosen by sender and subject."""
import re
from .banks import NAMES
from .model import Movement
from .text import AMOUNT, clean, find_day, pesos, tidy

BANK = {
    'santander': r'santander', 'chile': r'(?:banco )?de chile|edwards', 'bice': r'bice', 'tenpo': r'tenpo', 'falabella': r'falabella',
    'mercado': r'mercado ?pago', 'copec': r'copec', 'prex': r'prex', 'security': r'security', 'estado': r'estado',
    'bci': r'\bbci\b|credito e inversiones', 'itau': r'itau', 'scotia': r'scotia', 'fintual': r'fintual',
}
TYPES = (('card', r'tarjeta de credito'), ('checking', r'cuenta corriente'), ('sight', r'cuenta ?vista|cuenta ?rut'),
         ('savings', r'ahorro'), ('prepaid', r'prepago'))
ORIGIN = r'cuenta de origen|datos de origen|\borigen\b'
DESTINATION = r'cuenta de destino|datos de destinatario|datos de destino|datos del beneficiario|\bdestino\b'
REFUSED = r'rechazad|anulad|fallid|no pudimos|no se pudo|declinad'


class Reader:
    """An email with its text ready to search, without accents or capitals but with the same positions."""

    def __init__(self, m, rut):
        self.m, self.rut, self.text, self.low = m, rut, m.text, clean(m.text)
        self.subject = clean(m.subject)
        day = find_day(m.text)
        self.day = day if day is not None and m.day - 10 <= day <= m.day + 1 else m.day
        self.made = []

    def money(self, label):
        m = re.search(label + r'[^\d$]{0,12}?(us\s?\$|usd|\$)?\s*(' + AMOUNT + ')', self.low)
        if not m:
            return None, 'CLP'
        if m[1] and m[1] != '$':
            whole, _, cents = m[2].replace(',', '.').rpartition('.')
            value = int(re.sub(r'\D', '', whole) or 0) * 100 + int(cents.ljust(2, '0')) if whole and len(cents) <= 2 else int(re.sub(r'\D', '', m[2])) * 100
            return value, 'USD'
        return pesos(m[2]), 'CLP'

    def between(self, start, *stops):
        """The original words after `start`, up to the first of `stops`."""
        m = re.search(start, self.low)
        if not m:
            return ''
        ends = [e.start() for s in stops if (e := re.search(s, self.low[m.end():]))]
        return self.text[m.end():m.end() + (min(ends) if ends else 60)].strip(' :|')

    def side(self, which):
        """Bank, type, last digits, name and RUT of one side of a transfer."""
        m = re.search(which, self.low)
        if not m:
            return None
        other = re.search(DESTINATION if which == ORIGIN else r'(?!)', self.low[m.end():])
        cut = self.low[m.start():m.end() + (other.start() if other else 400)]
        cut = re.split(r'\b(?:mensaje|operacion|comentario|tipo de pago|monto|si no hiciste|fecha y hora)\b', cut)[0]
        text = self.text[m.start():m.start() + len(cut)]
        number = re.search(r'cuenta[^\d*]{0,60}(\d[\d-]{3,22}\d)', cut)
        named = re.search(r'(?:banco|entidad):?\s+(.{0,40})', cut)
        found = sorted((hit.start(), k) for k, p in BANK.items() if named and (hit := re.search(p, named[1])))
        name = re.search(r'nombre(?: y apellido)?:?\s+(.+?)\s+(?:banco|rut|entidad|email|tipo)\b', cut)
        rut = re.search(r'\brut:?\s+([\d.]+-[\dk])', cut)
        return {
            'bank': found[0][1] if found else None,
            'type': next((t for t, p in TYPES if re.search(p, cut)), ''),
            'last4': re.sub(r'\D', '', number[1])[-4:] if number else '',
            'name': text[name.start(1):name.end(1)] if name else '',
            'own': bool(rut) and bool(self.rut) and re.sub(r'[.-]', '', rut[1]).upper() == self.rut,
        }

    def add(self, bank, type, last4, kind, amount, **more):
        self.made.append(Movement(key=f'{self.m.id}:{len(self.made)}', bank=bank, type=type, last4=last4, day=self.day, kind=kind, amount=amount, **more))

    def card(self):
        m = re.search(r'[*x]{2,}\s*(\d{4})(?!\d)', self.low)
        return m[1] if m else ''


def _purchase(r, bank, type, last4, label, shop):
    value, currency = r.money(label)
    if value:
        r.add(bank, type, last4, 'purchase', -value, currency=currency, shop=tidy(shop), total=value if currency == 'CLP' else None)


def mercado_receipt(r):
    paid = re.search(r'pagaste.{0,40}?\d\s+(.{0,60})', r.low)
    how = paid[1] if paid else ''
    bank = next((k for k, p in BANK.items() if k != 'mercado' and re.search(p, how)), None)
    if bank and 'debito' in how:
        place = (bank, 'checking', '')
    elif bank or r.card():
        if not bank:
            return
        place = (bank, 'card', r.card())
    else:
        place = ('mercado', 'prepaid', '')
    shop = re.sub(r'^.*?aprobado en\s+', '', r.m.subject, flags=re.I)
    _purchase(r, *place, r'pagaste', shop)


def tenpo_purchase(r):
    _purchase(r, 'tenpo', 'card' if 'credito' in r.subject else 'prepaid', '', r'monto transaccion', r.between(r'comercio:?', r'cuotas', r'fecha'))


def chile_purchase(r):
    _purchase(r, 'chile', 'checking' if 'debito' in r.subject else 'card', '' if 'debito' in r.subject else r.card(), r'compra por',
              r.between(r'\*\d{4} en ', r' el \d', r'\. '))


def generic_purchase(r):
    _purchase(r, r.m.bank, 'card' if 'credito' in r.low else '', r.card(), r'compra (?:por|de)|monto', r.between(r'comercio:?| en ', r' el \d', r'\. ', r'fecha', r'monto'))


def sent(r):
    """Money that leaves an own account and, when the other side is yours too, reaches it."""
    a, b = r.side(ORIGIN), r.side(DESTINATION)
    value, currency = r.money(r'monto(?: transferido)?')
    if not a or not value or currency != 'CLP':
        return
    b = b or {'bank': None, 'type': '', 'last4': '', 'name': '', 'own': False}
    if b['bank'] == 'fintual' or 'fintual' in clean(b['name']):
        return r.add(r.m.bank, a['type'], a['last4'], 'invest', -value, shop='Fintual', other='fintual')
    to_card = b['type'] == 'card' or 'tarjeta de credito' in clean(b['name'])
    kind = 'payment' if to_card else 'transfer'
    r.add(r.m.bank, a['type'], a['last4'], kind, -value, shop=tidy(b['name']))
    same_bank = 'entre productos' in r.subject
    if to_card and (b['own'] or same_bank):
        r.add(b['bank'] or r.m.bank, 'card', '', kind, value)
    elif (b['own'] or same_bank) and (b['bank'] or same_bank):
        r.add(b['bank'] or r.m.bank, b['type'], b['last4'], kind, value)


def received(r):
    b, value = r.side(DESTINATION), r.money(r'monto')
    if not b or not b['bank'] or not value[0] or value[1] != 'CLP':
        return
    origin = r.side(ORIGIN)
    name = origin['name'] if origin and origin['name'] else r.between(r'cliente', r'\bha\b', r'\ble\b')
    r.add(b['bank'], b['type'], b['last4'], 'credit', value[0], shop=tidy(name))


def bice_notice(r):
    where = re.search(r'(abono|cargo de la transferencia) a la cuenta (\d{4,})', r.low)
    value, currency = r.money(r'monto\s*:')
    if not where or not value or currency != 'CLP' or 'realizado' not in r.low:
        return
    name = tidy(r.between(r'titular de la cuenta de (?:origen|abono)\s*:', r'banco de', r'cuenta abono'))
    if where[1] == 'abono':
        r.add('bice', '', where[2][-4:], 'credit', value, shop=name)
    else:
        r.add('bice', '', where[2][-4:], 'transfer', -value, shop=name)


def bice_deposit(r):
    value, currency = r.money(r'invertiste')
    if value and currency == 'CLP':
        r.add('bice', 'investment', '', 'invest', value, other='bice')


def fintual_value(r):
    """No email from Fintual had been seen when this was written. It takes one total in pesos, clearly named, or nothing."""
    label = r'(?:saldo (?:total|actual)|(?:valor|total)(?: total| actual)? (?:de|en) (?:tus? inversi\w+|fintual)|patrimonio(?: total)?)'
    found = {pesos(m[1]) for m in re.finditer(label + r'[^\d$.]{0,40}?(?<!us)(?<!us )\$\s*(\d{1,3}(?:\.\d{3})+)(?![\d,])', r.low)}
    if len(found) == 1:
        r.add('fintual', 'investment', '', 'value', found.pop())


def bice_withdrawal(r):
    value, currency = r.money(r'rescataste|monto(?: del)? rescate|rescate por')
    if value and currency == 'CLP':
        r.add('bice', 'investment', '', 'divest', -value, other='bice')


def mercado_sent(r):
    value, currency = r.money(r'transferencia de')
    if not value or currency != 'CLP':
        return
    b = r.side(DESTINATION)
    r.add('mercado', 'prepaid', '', 'transfer', -value, shop=tidy(b['name']) if b else '')
    if b and b['bank'] and b['last4']:
        r.add(b['bank'], b['type'], b['last4'], 'transfer', value, sure=False)


def _pay_card(r, label, account, product=''):
    value, currency = r.money(label)
    if not value:
        return
    if account and currency == 'CLP':
        r.add(r.m.bank, 'checking', re.sub(r'\D', '', account)[-4:], 'payment', -value)
    r.add(r.m.bank, 'card', r.card(), 'payment', value, currency=currency, product=product)


def _account(r):
    m = re.search(r'(?:n[º°o]\.? (?:de )?cuenta|cuenta corriente n[º°o]):?\s*(\d[\d-]{3,22}\d)', r.low)
    return m[1] if m else ''


def santander_card_payment(r):
    _pay_card(r, r'monto del pago', _account(r), tidy(r.between(r'\btarjeta:', r'n[º°o] de tarjeta')))


def bice_card_payment(r):
    _pay_card(r, r'monto', _account(r), tidy(r.between(r'tipo de tarjeta', r'numero de tarjeta')))


def chile_card_payment(r):
    _pay_card(r, r'(?<!\w)monto', _account(r))


def tenpo_card_payment(r):
    _pay_card(r, r'monto transaccion', '')


def tenpo_limit(r):
    value, _ = r.money(r'nuevo cupo:')
    if value:
        r.add('tenpo', 'card', '', 'limit', value)


# Sender, words in the subject, reader. The first match wins.
KINDS = (
    ('mercado', r'^pago aprobado en ', mercado_receipt),
    ('mercado', r'enviamos tu transferencia', mercado_sent),
    ('tenpo', r'^comprobante de compra', tenpo_purchase),
    ('tenpo', r'recibimos con exito el pago', tenpo_card_payment),
    ('tenpo', r'aumento de cupo exitoso', tenpo_limit),
    ('chile', r'^compra con tarjeta', chile_purchase),
    ('chile', r'^aviso de transferencia', received),
    ('chile', r'^pago de tarjeta de credito', chile_card_payment),
    ('santander', r'^comprobante transferencia|^transferencia entre productos', sent),
    ('santander', r'^pago deuda', santander_card_payment),
    ('bice', r'^confirmacion de aporte', bice_deposit),
    ('bice', r'^confirmacion de rescate', bice_withdrawal),
    ('bice', r'^recibiste una transferencia', received),
    ('bice', r'^hicimos la transferencia', sent),
    ('bice', r'^confirmacion del pago de tarjeta', bice_card_payment),
    ('bice', r'^aviso de transferencia', bice_notice),
    ('fintual', r'resumen|cartola|estado de cuenta|informe|saldo', fintual_value),
    ('security', r'^aviso de transferencia', received),
    *((b, r'^(?:aviso de compra|compra con tarjeta|comprobante de compra)', generic_purchase) for b in ('estado', 'bci', 'itau', 'scotia', 'security', 'falabella', 'santander')),
    *((b, r'^(?:recibiste una transferencia|aviso de transferencia)', received) for b in ('estado', 'bci', 'itau', 'scotia', 'falabella')),
)
MARKETING = ('comunicaciones.', 'comercial.', 'r.mercadopago', 'news.')


def read_alert(m, rut=''):
    """The movements an email reports. Empty when it is not about money, or not genuine."""
    if m is None or not m.genuine or m.bank not in NAMES or m.domain.startswith(MARKETING):
        return []
    r = Reader(m, rut)
    if re.search(REFUSED, r.subject):
        return []
    for i, (bank, subject, reader) in enumerate(KINDS):
        if bank == m.bank and re.search(subject, r.subject):
            if reader in (tenpo_purchase, chile_purchase, generic_purchase, mercado_receipt) and re.search(REFUSED, r.low[:600]):
                return []
            reader(r)
            for x in r.made:
                x.via = f'{bank}:{i}'
            return r.made
    return []
