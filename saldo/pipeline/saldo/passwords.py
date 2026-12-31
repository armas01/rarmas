"""The password rule each email states. Never a guess."""
import re
from .text import clean, flat


def rule(text):
    s = clean(flat(text))
    for m in re.finditer(r'\brut\b', s):
        before = s[max(0, m.start() - 70):m.start()]
        after = re.split(r'[!?;]|\.(?=\s|$)', s[m.end():m.end() + 90])[0]
        no_digit = re.search(r'\b(?:sin|ni)\s+(?:el\s+|su\s+|tu\s+)?digito verificador', after)
        if no_digit and re.search(r'\b(?:4|cuatro) ultimos digitos|\bultimos (?:4|cuatro) digitos', before):
            return 'last4'
        if no_digit:
            return 'body'
        if re.search(r'\bsin puntos?\s*(?:ni|y|,)\s*(?:sin\s+)?guion', after):
            return 'full'
    return ''


def password(which, rut):
    body = rut[:-1]
    return {'body': body, 'full': rut, 'last4': body[-4:]}.get(which, '')


def valid_rut(rut):
    if not re.fullmatch(r'\d{7,8}[\dK]', rut):
        return False
    total = sum(int(d) * (2 + i % 6) for i, d in enumerate(reversed(rut[:-1])))
    return '0123456789K0'[11 - total % 11] == rut[-1]
