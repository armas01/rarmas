"""The statements Saldo can read. Each template knows one printed format; anything else is "not supported yet".

To add one: write its function in a file of its own, `(lines, day) -> account` or None when the page is not its format, add it
here and in institutions.js, and add an invented example to tests/python/layouts.py.
"""
from . import bice, fintual, santander, tenpo
from .text import clean, find_days

# Names a transfer may print beside the person's.
BANKS = set('santander bice chile estado bci itau falabella tenpo scotiabank security mercado pago'.split())

# Who sends it, whose account it is, and how it is read.
TEMPLATES = [
    ('Santander', 'Santander', santander.card),
    ('Santander', 'Santander', santander.checking),
    ('Fintual', 'Fintual', fintual.value),
    ('Fintual', 'Fintual', fintual.movements),
    ('BICE', 'BICE Inversiones', bice.investments),
    ('BICE', 'BICE', bice.card),
    ('BICE', 'BICE', bice.checking),
    ('Tenpo', 'Tenpo', tenpo.card),
    ('Tenpo', 'Tenpo', tenpo.checking),
]


def find(lines, sender, day):
    """What the statement says, or None. `sender` is the institution, when it came by email or from its folder in Drive, and `day` when it arrived."""
    lines = [l for l in lines if l.strip()]
    words = clean(' '.join(lines))
    for name, owner, read in TEMPLATES:
        # One without a sender has to name its bank. A sender that is another bank is never this one.
        mine = clean(sender).startswith(clean(name)) if sender else clean(name) in words
        if mine and (made := read(lines, day)):
            return {'institution': owner, 'accounts': [made]}
    return None
