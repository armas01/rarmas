"""Clean text, pesos and dates, in every way Chilean banks write them."""
import html
import re
import unicodedata
from datetime import date, timedelta

EPOCH = date(1970, 1, 1)
MONTHS = {m: i + 1 for i, m in enumerate('ene feb mar abr may jun jul ago sep oct nov dic'.split())}
INVISIBLE = dict.fromkeys([0x34F, 0xAD, 0xFEFF, *range(0x200B, 0x2010), *range(0x2060, 0x2065)])


def _fold(c):
    base = unicodedata.normalize('NFD', c)[0].lower()
    return base if len(base) == 1 else c


def clean(s):
    """Lower case without accents. Same length as the input, so positions match."""
    return ''.join(_fold(c) for c in s)


def flat(s):
    """HTML or plain text to one line of plain text."""
    s = re.sub(r'<(style|script|head)\b.*?</\1\s*>', ' ', s, flags=re.S | re.I)
    s = re.sub(r'<!--.*?-->|<[a-zA-Z/!][^>]*>', ' ', s, flags=re.S)
    s = unicodedata.normalize('NFC', html.unescape(s)).translate(INVISIBLE)
    return ' '.join(s.split())


def pesos(s):
    """Whole pesos, or None when it is not an amount in pesos."""
    if re.search(r'us\s?\$|usd|eur|\buf\b', s, re.I):
        return None
    s = re.sub(r'[\s$]|clp', '', s, flags=re.I)
    m = re.fullmatch(r'(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?', s)
    if not m:
        m = re.fullmatch(r'(-?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?', s)
    if not m:
        return None
    value = int(re.sub(r'\D', '', m[2]))
    if m[3] and int(m[3].ljust(2, '0')) >= 50:
        value += 1
    return -value if m[1] else value


AMOUNT = r'-?\s?\d(?:[\d.,]*\d)?'


def to_day(y, m, d):
    y = int(y)
    try:
        return (date(y + 2000 if y < 100 else y, int(m), int(d)) - EPOCH).days
    except ValueError:
        return None


def to_date(day):
    return EPOCH + timedelta(days=day)


def find_days(s):
    """Every full date in the text, in order."""
    found = []
    for m in re.finditer(r'(?<!\d)(?:(\d{4})-(\d\d)-(\d\d)|(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d\d))(?!\d)', s):
        day = to_day(m[1], m[2], m[3]) if m[1] else to_day(m[6], m[5], m[4])
        if day is not None:
            found.append((m.start(), day))
    for m in re.finditer(r'(?<!\d)(\d{1,2}) (?:de )?([a-z]{3})[a-z]*\.? (?:de )?(\d{4})', clean(s)):
        if m[2] in MONTHS and (day := to_day(m[3], MONTHS[m[2]], m[1])) is not None:
            found.append((m.start(), day))
    return [day for _, day in sorted(found)]


def find_day(s):
    days = find_days(s)
    return days[0] if days else None


def near_day(d, m, last):
    """A date printed without its year: the latest one that is not after `last`."""
    year = to_date(last).year
    for y in (year, year - 1):
        day = to_day(y, m, d)
        if day is not None and day <= last:
            return day
    return None


def tidy(s, size=60):
    """A description safe to keep: without RUTs or long numbers."""
    s = re.sub(r'\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]|\d[\d-]{5,}\d', '', s)
    return ' '.join(s.split())[:size].strip(' -*:,.')
