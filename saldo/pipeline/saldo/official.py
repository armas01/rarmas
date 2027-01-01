"""What the credit cards that follow the official order have in common: limits, period, detail and payment."""
import re
from .table import card_kind, money
from .text import clean, to_day


def first(lines, label, find):
    for line in lines:
        if (p := re.search(label, clean(line))) and (found := find(line[p.end():])):
            return found
    return None


def charges(lines, end):
    rows, inside = [], False
    for line in lines:
        low = clean(line)
        if re.search(r'periodo actual|total operaciones', low):
            inside = True
        if re.search(r'informacion de pago|comprobante de pago', low):
            inside = False
        # The place, the date, the shop and the amounts, each with its $. On some pages nothing separates the date from the shop.
        m = re.match(r'^(.{0,45}?)(?<!\d)(\d\d)/(\d\d)/(\d{4})\s*([^\s$][^$]*)(\$.*)$', line)
        if not inside or not m or re.search(r'periodo|desde|hasta', clean(m[1])):
            continue
        day, name = to_day(m[4], m[3], m[2]), ' '.join(re.split(r'\s{3,}', m[5].strip())[0].split())
        # With instalments the last amount is what this month charges, and the first the whole purchase.
        values = money(re.sub(r'\b\d\d/\d\d\b', ' ', m[6]))
        if day is not None and values:
            rows.append((min(day, end), -values[-1], name, card_kind(name, -values[-1]), values[0]))
    return rows
