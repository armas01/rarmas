"""What an email from a shop says was bought. One reader for every shop: names and amounts that end in the total of the purchase, and nothing that does not add up to it."""
import html
import re
import unicodedata
from .mail import _decode, _parts, parse_message
from .text import INVISIBLE, clean, without_tags

BLOCK = re.compile(r'<(?=/?(?:p|div|tr|td|th|li|ul|ol|h[1-6]|table|br|hr|section|article|header|footer)\b)', re.I)
PESOS = re.compile(r'(-\s*)?\$\s*(-\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+)(?![\d.,]*\d)')
DOLLARS = re.compile(r'(-\s*)?\$\s*(-\s*)?(\d{1,3}(?:,\d{3})*[.,]\d\d)(?!\d)')
TOTAL = re.compile(r'\btotal\b|\bpagaste\b|\bmonto\b|\bimporte\b|\bpagado\b|\bamount (?:paid|charged)\b|\bcobr|\bvalor pagado\b')
PART = re.compile(r'\bsub ?total\b|\bneto\b')
TAX = re.compile(r'\biva\b|\bimpuesto|\btax(?:es)?\b|\bvat\b')
ADDED = re.compile(r'\benvio\b|\bdespacho\b|\bdelivery\b|\bshipping\b|\bpropina\b|\btip\b|\bservicio\b|\btarifa\b|\bfee\b|\bcompensacion\b|\bbolsas?\b|\bdonacion\b')
TAKEN = re.compile(r'\bdescuento|\bdcto\b|\bcupon|\bdiscount|\bahorro|\bpromocion|\bcredito a favor\b')
HEADING = re.compile(r'^(?:(?:tu|your|el|detalle|resumen|summary|productos?|items?|articulos?|order|orden|pedido|compra|receipt|boleta|precio|price|cantidad|unidad(?:es)?|valor|de|del|of)\s*)+:?$')
COUNT = re.compile(r'(?:cantidad|cant|qty|quantity|unidades)\.?\s*:?\s*(\d{1,2})\b|^\s*(\d{1,2})\s*(?:x|×|un\b|unid)|(?:\bx|×)\s*(\d{1,2})\s*$')
MEASURE = re.compile(r'^\s*(\d+(?:[.,]\d+)?)\s*(?:lt?s?|litros?|kg|gr?|kwh|m3|un|km|min)\.?\s*$')
MOST = 400  # amounts looked at in one email
NAMED = 4  # lines over an amount that may name it


def _lines(raw):
    rich, plain = [], []
    for p in _parts(raw['payload']):
        data = (p.get('body') or {}).get('data')
        if data and not p.get('filename'):
            {'text/html': rich, 'text/plain': plain}.get(p.get('mimeType'), []).append(_decode(data))
    text = '\n'.join(rich or plain)
    text = without_tags(BLOCK.sub('\n<', text.replace('\r', ' ').replace('\n', ' ') if rich else text))
    text = unicodedata.normalize('NFC', html.unescape(text)).translate(INVISIBLE)
    text = re.sub(r'\(?\s*https?://\S+\s*\)?', ' ', text)
    return [line for line in (' '.join(x.split()).lstrip('|•·* ') for x in text.split('\n')) if line]


def _amounts(lines, currency):
    """[(the lines before it, the amount)]: layouts differ, but a name always comes before its price."""
    find, out, before = DOLLARS if currency == 'USD' else PESOS, [], []
    for line in lines:
        at = 0
        for m in find.finditer(line):
            if line[at:m.start()].strip():
                before.append(line[at:m.start()].strip())
            digits = re.sub(r'[.,]', '', m[3])
            value = int(digits) / 100 if currency == 'USD' else int(digits)
            out.append((before[-NAMED - 2:], -value if m[1] or m[2] else value))
            if len(out) >= MOST:
                return out
            before, at = [], m.end()
        if line[at:].strip():
            before.append(line[at:].strip())
    return out


def _kind(before):
    """What an amount is, by the words next to it. Long ones are names of things."""
    near = clean(before[-1]) if before else ''
    if len(near.split()) > 6:
        return 'item'
    return ('part' if PART.search(near) else 'taken' if TAKEN.search(near) else 'total' if TOTAL.search(near)
            else 'tax' if TAX.search(near) else 'added' if ADDED.search(near) else 'item')


def _name(before):
    """(name, the rest, how many): the lines over a price, back to the last sentence or heading."""
    times, kept = 1, []
    for line in reversed(before):
        low = clean(line)
        count = COUNT.search(low)
        if count:
            times = int(next(g for g in count.groups() if g))
            line = (line[:count.start()] + line[count.end():]).strip(' :-·')
            low = clean(line)
        if not re.search(r'[^\W\d_]{2}', line):
            continue
        if len(line) > 160 or HEADING.match(low) or re.search(r'[.:!?]$', line) or len(kept) == NAMED:
            break
        kept.append(line)
    kept.reverse()
    return (kept[0][:90] if kept else ''), ', '.join(kept[1:])[:120], times


def _same(a, b, currency):
    return abs(a - b) < (0.005 if currency == 'USD' else 1)


def _items(pairs, currency):
    """Each thing once: a price each and its total, or a price crossed out and the new one, are one thing."""
    out = []
    for before, value in pairs:
        last = out[-1] if out else None
        unit = MEASURE.match(clean(before[-1])) if len(before) == 1 else None
        if last and unit and abs(last['price'] * float(unit[1].replace(',', '.')) - value) <= max(2, value * 0.001):
            each = f"${last['price']:,}".replace(',', '.') if currency != 'USD' else f"${last['price']}"
            last.update(detail=f'{before[-1]}, {each} each', price=value, times=1)
            continue
        name, detail, times = _name(before)
        if last and not name:
            last.update(price=value, times=1 if times == 1 else times)
            continue
        out.append({'name': name, 'detail': detail, 'price': value, 'times': times})
    return out


def _adds_up(pairs, total, currency):
    """The longest list before the total that gives it, or None."""
    for start in range(len(pairs)):
        rows = pairs[start:]
        things = [(b, v) for b, v in rows if _kind(b) == 'item' and v > 0]
        if not things or _kind(rows[0][0]) != 'item':
            continue
        more = [(_kind(b), (_name(b)[0] or b[-1])[:60], v) for b, v in rows if _kind(b) in ('added', 'taken', 'tax') and v]
        more = [(k, n, -abs(v) if k == 'taken' else v) for k, n, v in more]
        found = _items(things, currency)
        if any(not i['name'] for i in found):
            continue
        for by_count in (False, True):
            items = [{**i, 'price': i['price'] * i['times'] if by_count else i['price']} for i in found]
            for taxed in (False, True):  # prices usually include it
                extra = [(n, v) for k, n, v in more if taxed or k != 'tax']
                if _same(sum(i['price'] for i in items) + sum(v for _, v in extra), total, currency):
                    return [{k: i[k] for k in ('name', 'detail', 'price')} for i in items], [{'name': n, 'price': v} for n, v in extra]
    return None


def read_receipt(raw, amount, currency='CLP'):
    """What a purchase of `amount` was, or None when this email is not its receipt."""
    m = parse_message(raw)
    if m is None or not m.genuine:
        return None
    pairs = _amounts(_lines(raw), currency)
    ends = [i for i, (before, value) in enumerate(pairs) if _same(value, amount, currency) and _kind(before) == 'total']
    if not ends:
        return None
    found = next((f for i in ends if (f := _adds_up(pairs[max(0, i - 60):i], amount, currency))), ([], []))
    return {'from': m.sender, 'domain': m.domain, 'subject': m.subject[:120], 'day': m.day, 'mail': m.id, 'items': found[0], 'more': found[1]}
