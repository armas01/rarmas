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


LOWER = str.maketrans('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')
MAX_TEXT = 2_000_000


def without_tags(s):
    """One pass, whatever the input: code that is never closed ends the text, as in a browser."""
    s = s[:MAX_TEXT]
    low, out, at = s.translate(LOWER), [], 0
    while (start := s.find('<', at)) >= 0:
        name = re.compile(r'<(style|script|head)(?![a-z0-9-])').match(low, start)
        if not (low.startswith('<!', start) or re.compile(r'</?[a-z]').match(low, start)):
            out.append(s[at:start + 1])  # a plain "less than"
            at = start + 1
            continue
        out.append(s[at:start] + ' ')
        if low.startswith('<!--', start):
            end, size = s.find('-->', start + 4), 3
        elif name:
            end = low.find('</' + name[1], start)
            end, size = (s.find('>', end), 1) if end >= 0 else (-1, 1)
        else:
            end, size = s.find('>', start), 1
        if end < 0:
            return ''.join(out)
        at = end + size
    return ''.join(out) + s[at:]


def flat(s):
    """HTML or plain text to one line of plain text."""
    s = without_tags(s)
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
    if not m or len(m[2]) > 16:
        return None
    value = int(re.sub(r'\D', '', m[2]))
    if m[3] and int(m[3].ljust(2, '0')) >= 50:
        value += 1
    return -value if m[1] else value


def cents(s):
    """An amount in a currency with cents, as cents: 1.250,75 is 125075."""
    m = re.fullmatch(r'\s*(-?)\s*(\d{1,3}(?:\.\d{3})+|\d{1,13}),(\d\d)\s*', s)
    if not m:
        return None
    value = int(m[2].replace('.', '')) * 100 + int(m[3])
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
    for m in re.finditer(r'(?<!\d)(\d{1,2}) (?:de )?([a-z]{3})[a-z]*\.? (?:del? )?(\d{4})', clean(s)):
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
