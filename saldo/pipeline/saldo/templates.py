"""The statements Saldo can read. Each template knows one printed format; anything else is "not supported yet".

To add one: write its function in a file of its own, `lines -> account` or None when the page is not its format, add it
here and in institutions.js, and add an invented example to tests/python/layouts.py.
"""
from . import santander
from .text import clean, find_days

TEMPLATES = [
    ('Santander', santander.card),
    ('Santander', santander.checking),
]


def find(lines, sender):
    """What the statement says, or None. `sender` is the institution, when it came by email or from its folder in Drive."""
    lines = [l for l in lines if l.strip()]
    words = clean(' '.join(lines))
    for name, read in TEMPLATES:
        if (clean(sender) == clean(name) or clean(name) in words) and (made := read(lines)):
            return {'institution': name, 'accounts': [made]}
    return None
